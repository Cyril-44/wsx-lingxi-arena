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
