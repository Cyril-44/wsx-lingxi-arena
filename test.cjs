// node --test test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Battle, distance } = require('./battle.js');
const { POWERS, LEVELS } = require('./powers.js');
Object.assign(global, { POWERS, LEVELS, UPGRADES: require('./powers.js').UPGRADES });
function duel(p = 0, other = 0) {
  const b = new Battle(p, 1);
  b.fighters.length = 2;
  b.blocks = [];
  b.items = [];
  const [me, target] = b.fighters;
  Object.assign(me, { x: 1000, y: 1000 });
  Object.assign(target, { x: 1130, y: 1000, p: other, think: 100 });
  b.drop({ x: 1080, y: 1100 }, 'hp');
  return { b, me, target };
}
function advance(b, n = 30, input) {
  for (let i = 0; i < n; i++) b.step(1 / 60, input);
}
test('21 种能力的 63 个技能均可释放，扣除体力并进入冷却', () => {
  assert.equal(POWERS.length, 21);
  for (const [i, p] of POWERS.entries()) {
    assert.equal(p.skills.length, 3);
    for (const [j, s] of p.skills.entries()) {
      const { b, me, target } = duel(i, 1);
      advance(b, 12);
      assert.ok(b.cast(me, j, target), s[0]);
      assert.equal(me.energy, 100 - s[2]);
      assert.equal(me.cd[j], s[3]);
      assert.ok(!b.cast(me, j, target));
      advance(b, 40);
      for (const f of b.fighters) assert.ok([f.x, f.y, f.hp, f.energy].every(Number.isFinite));
    }
  }
});
test('镜花水月可以从各类对手借用三个技能', () => {
  for (let p = 0; p < POWERS.length; p++)
    for (let k = 0; k < 3; k++) {
      if (p === 7) continue;
      const { b, me, target } = duel(7, p);
      assert.ok(b.cast(me, k, target));
      advance(b);
      assert.equal(me.p, 7);
      assert.equal(me.energy <= 100, true);
    }
});
test('击碎补给箱、过载、觉醒、进化', () => {
  const b = new Battle(0, 2),
    me = b.me;
  const box = b.blocks.find((v) => v.type === 'box'),
    prev = b.items.length;
  b.smash(box, 200, me);
  assert.equal(box.hp, 0);
  assert.equal(b.items.length, prev + 1);
  me.energy = 0;
  b.cast(me, 0, box);
  assert.ok(me.over > 0);
  me.charge = 100;
  me.cd[2] = 9;
  b.awaken(me);
  assert.ok(me.awake);
  assert.equal(me.over, 0);
  assert.equal(me.cd[2], 0);
  me.total = 140;
  advance(b, 1);
  assert.ok(b.upgrade);
  b.evolve(me, 2);
  assert.ok(me.cooling < 1 && !b.upgrade);
});
test('火焰引燃藤蔓并形成火龙卷，引力改变弹道', () => {
  const { b, me, target } = duel();
  const vine = b.zone(target, me, 160, 2, 'thorn', 2),
    wind = b.zone(me, me, 148, 2, 'wind', 4);
  b.zone(me, me, 105, 2, 'fire', 6);
  b.tickZones(0.15);
  assert.ok(wind.lit);
  assert.ok(!b.fields.includes(vine));
  b.zone(me, { x: 1000, y: 1060 }, 100, 2, 'gravity', 2);
  b.shoot(me, 0);
  b.moveShots(0.016);
  assert.ok(b.shots[0].vy > 0);
});
test('吞噬积累能量，再反击', () => {
  const { b, me, target } = duel(6);
  b.cast(me, 0, target);
  b.shoot(target, Math.PI);
  advance(b, 10);
  assert.equal(me.stock, 1);
  b.cast(me, 1, target);
  assert.equal(me.stock, 0);
  assert.equal(b.shots.length, 4);
});
test('隐身躲避锁定，感官洞察可反制', () => {
  const { b, me, target } = duel(11, 15);
  b.cast(target, 1, me);
  assert.equal(b.targets(me).length, 0);
  b.cast(me, 1, target);
  assert.equal(b.targets(me)[0], target);
});
test('回溯恢复位置和生命', () => {
  const { b, me, target } = duel(16);
  advance(b, 180, { mx: 1 });
  me.hp = 40;
  assert.ok(me.x > 1500);
  b.cast(me, 0, target);
  assert.ok(me.x < 1030);
  assert.equal(me.hp, 180);
});
test('四档难度各跑完一局，七名 AI 能移动且有唯一名次', () => {
  for (let l = 0; l < 4; l++) {
    const b = new Battle(0, l);
    assert.equal(new Set(b.fighters.map((v) => v.p)).size, 8);
    const initial = b.fighters.slice(1).map((v) => ({ x: v.x, y: v.y }));
    advance(b, 130);
    assert.ok(initial.every((v, i) => distance(v, b.fighters[i + 1]) > 0));
    for (let i = 0; i < 6600 && !b.rank; i++) {
      if (b.upgrade) b.evolve(b.me, 0);
      b.step(1 / 30, { attack: true, keys: b.me.energy >= 22 && !b.me.cd[0] ? ['q'] : [] });
    }
    assert.ok(b.rank > 0 && b.rank <= 8);
  }
});
test('玩家胜利和失败都会结算', () => {
  let { b, me, target } = duel();
  b.hit(target, me, 1000);
  advance(b, 1);
  assert.equal(b.rank, 1);
  ({ b, me, target } = duel());
  b.hit(me, target, 1000);
  advance(b, 1);
  assert.equal(b.rank, 2);
});
const { CAST } = require('./powers.js');
test('角色模式固定八组搭配，四档难度各自覆盖八名选手', () => {
  for (const { p } of CAST) {
    for (let level = 0; level < 4; level++) {
      const match = new Battle(p, level, () => {}, CAST);
      assert.equal(match.me.p, p);
      assert.equal(new Set(match.fighters.map((f) => f.name)).size, 8);
      assert.ok(match.fighters.every((f) => f.p === f.profile.p && f.profile.ability === f.name));
      advance(match, 200, { attack: true });
      assert.ok(match.fighters.every((f) => Number.isFinite(f.x + f.y + f.hp)));
    }
  }
});
test('心灵引擎牵引补给、定住弹幕，千丝万缕拉人，魔高万丈强化攻防', () => {
  const mind = duel(18);
  mind.me.hp = 55;
  mind.b.cast(mind.me, 1, mind.target);
  advance(mind.b, 1);
  assert.equal(mind.me.hp, 91);
  mind.b.cast(mind.me, 2, mind.target);
  mind.b.shoot(mind.target, Math.PI);
  const x = mind.b.shots[0].x;
  mind.b.moveShots(0.04);
  assert.equal(mind.b.shots[0].x, x);
  const web = duel(19);
  web.b.cast(web.me, 0, web.target);
  advance(web.b, 7);
  assert.ok(distance(web.me, web.target) < 115);
  const rage = duel(20);
  rage.b.cast(rage.me, 2, rage.target);
  assert.ok(rage.me.fury > 0);
  rage.b.hit(rage.me, rage.target, 10);
  assert.ok(rage.me.hp > 175);
});
test('无自定名时按能力识别，有自定名时保留该选手的设置', () => {
  const cards = CAST.map((entry) => ({ ...entry }));
  assert.ok(cards.every((entry) => !entry.alias));
  const defaults = new Battle(0, 1, () => {}, cards);
  assert.equal(defaults.me.name, '翻天覆地');
  assert.equal(defaults.fighters.find((f) => f.p === 6).name, '吞噬天地');
  cards[0].alias = '自定名称';
  const custom = new Battle(0, 1, () => {}, cards);
  assert.equal(custom.me.name, '自定名称');
  assert.ok(custom.enemies(custom.me).every((f) => f.name === f.profile.ability));
});

test('离线包只包含游戏和必要的字体许可，项目文档留在 docs 目录', () => {
  const { buildHtml } = require('./pack.cjs');
  const html = buildHtml();
  assert.match(html, /id="font-license"/);
  assert.match(html, /data-action="help"/);
  assert.doesNotMatch(
    html,
    /原著对照|readingNotes|sourceList|data-action=["']source["']|读者讨论|持有者待核实/,
  );
  assert.doesNotMatch(html, /weread\.qq\.com|tieba\.baidu\.com|search\.dangdang\.com|\bdocs\/|\.md\b/i);
  for (const card of CAST) {
    assert.ok(!('note' in card || 'book' in card), card.ability);
  }
});

test('gh-pages 发布页与当前源码一致，可作为单文件运行', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { buildHtml } = require('./pack.cjs');
  const html = fs.readFileSync(path.join(__dirname, 'gh-pages', 'index.html'), 'utf8');
  assert.ok(html === buildHtml(), '发布页已过期，请运行 node pack.cjs');
  assert.doesNotMatch(html, /<script\b[^>]*\bsrc=|<link\b[^>]*rel=["']stylesheet|url\(display\.ttf\)/i);
  assert.match(html, /data:font\/ttf;base64,/);
});

function teamBattle(mode, size = 3) {
  return new Battle(0, 1, () => {}, CAST, {
    mode,
    size,
    seats: Array.from({ length: 2 * size }, () => ({ p: 0 })),
  });
}
test('两种队战各支持 3v3、5v5，友军不受伤害且不挡子弹', () => {
  for (const mode of ['bomb', 'tower'])
    for (const size of [3, 5]) {
      const b = teamBattle(mode, size);
      assert.equal(b.fighters.length, size * 2);
      assert.equal(b.enemies(b.me).length, size);
      assert.equal(b.hit(b.fighters[2], b.me, 100), false);
      const [f, e, mate] = b.fighters;
      Object.assign(f, { x: 860, y: 865 });
      Object.assign(mate, { x: 920, y: 865 });
      Object.assign(e, { x: 991, y: 865 });
      b.blocks = [];
      b.shoot(f, 0);
      for (let i = 0; i < 20; i++) b.moveShots(1 / 60);
      assert.ok(e.hp < e.max);
      assert.equal(mate.hp, mate.max);
      b.blast(f, mate, 128, 60, 60, f.color);
      assert.equal(mate.hp, mate.max);
    }
});
test('爆破能中断安放、拾取装置、拆除、换边及按胜场结算', () => {
  const b = teamBattle('bomb');
  const [a, d, p] = b.fighters;
  Object.assign(a, b.sites[0]);
  advance(b, 90, { interact: true });
  assert.ok(a.action > 1 && b.bomb.site === -1);
  advance(b, 1);
  assert.equal(a.action, 0);
  b.hit(a, d, 10000);
  advance(b, 1);
  assert.equal(b.bomb.owner, null);
  Object.assign(p, b.sites[0]);
  advance(b, 1);
  assert.equal(b.bomb.owner, p.id);
  for (let i = 0; i < 125; i++) b.step(1 / 60, {}, { 2: { interact: true } });
  assert.equal(b.bomb.site, 0);
  assert.equal(b.rank, null);
  Object.assign(d, b.sites[0]);
  for (let i = 0; i < 185; i++) b.step(1 / 60, {}, { 1: { interact: true } });
  assert.deepEqual(b.score, [0, 1]);
  advance(b, 200);
  assert.equal(b.attacking, 1);
  assert.equal(b.bomb.owner, 1);
  assert.ok(!b.me.dead);
  Object.assign(b.fighters[1], b.sites[1]);
  for (let i = 0; i < 125; i++) b.step(1 / 60, {}, { 1: { interact: true } });
  for (const f of b.fighters.filter((f) => f.team === 1)) b.hit(f, b.me, 10000);
  advance(b, 1);
  assert.equal(b.rank, null);
  b.timer = 0.01;
  advance(b, 1);
  assert.deepEqual(b.score, [0, 2]);
  assert.equal(b.rank, 2);
  assert.equal(b.reason, '引爆成功');
});
test('爆破超时守方得分，消灭守方攻方得分', () => {
  const b = teamBattle('bomb', 5);
  b.timer = 0.001;
  advance(b, 1);
  assert.equal(b.score[1], 1);
  advance(b, 200);
  for (const f of b.fighters.filter((f) => f.team === 0)) b.hit(f, b.fighters[1], 10000);
  advance(b, 2);
  assert.equal(b.winner, 1);
  assert.equal(b.reason, '守方全灭');
});
test('兵线交战、防御塔优先攻击小兵、英雄复活、逐塔解锁核心', () => {
  const b = teamBattle('tower', 5);
  const [outer, inner, core] = b.towers.slice(3);
  b.damageUnit(core, 100000, { team: 0, minion: true });
  assert.equal(core.hp, core.max);
  advance(b, 2);
  assert.equal(b.minions.length, 6);
  const minion = b.minions[0];
  minion.x = outer.x - 110;
  b.me.x = outer.x - 110;
  b.tickTower(0.02);
  assert.ok(minion.hp < minion.max);
  assert.equal(b.me.hp, b.me.max);
  b.hit(b.me, b.fighters[1], 9999);
  advance(b, 1);
  assert.ok(b.me.dead && !b.rank);
  advance(b, 365);
  assert.ok(!b.me.dead && b.me.hp > 0);
  for (const u of [outer, inner, core]) {
    assert.equal(b.front(1), u);
    b.damageUnit(u, 10000, { team: 0, minion: true });
  }
  assert.equal(b.rank, 1);
  assert.equal(b.reason, '摧毁核心');
});
test('松开技能使用当时的落点，移动鼠标不会改变已排队的释放位置', () => {
  const b = teamBattle('bomb');
  const f = b.me;
  const aim = { x: f.x + 800, y: f.y };
  b.step(1 / 60, { aim: { x: f.x, y: f.y + 100 }, keys: ['r'], casts: { r: aim } });
  assert.equal(b.fields[0].x, f.x + 435);
  assert.equal(b.fields[0].y, f.y);
  assert.equal(b.fields[0].r, 186);
  assert.ok(f.cd[2] > 0);
});
test('联机乱斗房主阵亡后对局继续，客端可以获胜', () => {
  const b = new Battle(0, 1, () => {}, null, { mode: 'solo', online: true, seats: [{ p: 0 }, { p: 6 }] });
  const guest = b.fighters[1];
  b.hit(b.me, guest, 10000);
  b.step(0.02, {}, { 1: { mx: 1, keys: ['q'] } });
  assert.equal(b.rank, null);
  assert.ok(guest.cd[0] > 0);
  for (const f of b.fighters.slice(2)) b.hit(f, guest, 10000);
  advance(b, 1);
  assert.equal(b.winner, 1);
  assert.equal(b.rank, 8);
  assert.equal(guest.rank, 1);
});
