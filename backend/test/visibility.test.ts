import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Battle } from '../../shared/battle';
import { CAST } from '../../shared/powers';
import { FrameEncoder, FrameDecoder, type Mode } from '../../shared/protocol';
import { visibleFrame } from '../src/visibility';

function battle(mode: Mode) {
  const b = new Battle(0, 1, () => {}, CAST, {
    mode,
    size: 5,
    online: true,
    map: 1,
    seats: [{ p: 0 }, { p: 1 }, { p: 2 }],
  });
  b.brush = [];
  b.clouds = [];
  for (const f of b.fighters) Object.assign(f, { x: 700, y: 700 });
  Object.assign(b.fighters[1], { x: 2573.25, y: 2631.75 });
  return b;
}
test('队友共享同一标准画面，远离、阵亡后立即撤销，恢复时使用新位置', () => {
  const b = battle('tower'),
    ally = b.fighters[2],
    foe = b.fighters[1];
  const enc = new FrameEncoder(),
    dec = new FrameDecoder();
  function receive(tick: number) {
    const frame = visibleFrame(b, 0, 0);
    const actual = dec.decode(enc.encode(frame, tick))!;
    assert.deepEqual(actual, frame);
    return actual.people[1][0];
  }
  assert.equal(receive(1), null);
  Object.assign(ally, { x: foe.x - 670, y: foe.y - 470 });
  assert.equal(receive(2), foe.x);
  assert.deepEqual(visibleFrame(b, 0, 2), visibleFrame(b, 0, 0));
  ally.x--;
  assert.equal(receive(3), null);
  ally.x += 300;
  ally.dead = true;
  assert.equal(receive(4), null);
  enc.reset();
  assert.equal(receive(5), null);
  ally.dead = false;
  foe.x++;
  assert.equal(receive(6), foe.x);
});
test('个人模式不共享视野，隐身、烟雾、草丛和卧底停电沿用游戏规则', () => {
  for (const mode of ['solo', 'spy'] as const) {
    const b = battle(mode),
      me = b.me,
      foe = b.fighters[1];
    Object.assign(b.fighters[2], { x: foe.x - 1, y: foe.y });
    const hidden = () => visibleFrame(b, 0, 0).people[1][0] === null;
    assert.ok(hidden());
    Object.assign(me, { x: foe.x - 300, y: foe.y });
    assert.ok(!hidden());
    foe.invis = 3;
    assert.ok(hidden());
    me.scan = 5;
    assert.ok(!hidden());
    me.scan = foe.invis = 0;
    b.clouds = [{ x: me.x + 150, y: me.y, r: 90 }];
    assert.ok(hidden());
    b.clouds = [];
    b.brush = [{ x: foe.x, y: foe.y, r: 70 }];
    assert.ok(hidden());
    b.brush = [];
    if (b.caseFile) {
      b.caseFile.black = 100;
      assert.ok(hidden());
    }
  }
});
test('携带的物件、轨迹、技能特效和倒地信息不会泄露远处玩家位置', () => {
  for (const mode of ['solo', 'bomb', 'spy', 'freight'] as const) {
    const b = battle(mode),
      f = b.fighters[1];
    const point = { x: f.x, y: f.y };
    if (b.bomb) Object.assign(b.bomb, point, { owner: 1 });
    if (b.delivery) Object.assign(b.delivery, point, { owner: 1 });
    if (b.freight) Object.assign(b.freight.parcels[0], point, { owner: 1 });
    if (b.caseFile) b.caseFile.down[1] = { ...point, until: 10 };
    f.history = [point];
    b.fx.push({ x: 700, y: 700, to: point });
    b.grenades.push({ x: 720, y: 720, ox: f.x, oy: f.y, owner: 1 });
    b.shots.push({ ...point, vx: 1, vy: 1 });
    const raw = JSON.stringify(visibleFrame(b, 0, 0));
    assert.ok(!raw.includes('2573.25') && !raw.includes('2631.75'), mode);
    assert.equal(f.x, point.x);
  }
});
test('狼王不提供额外视野，猎物标记只随本队可见目标发送', () => {
  const b = battle('bomb'), f = b.me, foe = b.fighters[1];
  b.blocks = [];
  f.p = 24;
  Object.assign(foe, {x:900, y:700, invis:5, ghost:0});
  b.cast(f, 0, foe);
  b.cast(f, 1, foe);
  assert.equal(visibleFrame(b, 0, 2).hunts.length, 1);
  assert.equal(visibleFrame(b, 0, 1).hunts.length, 0);
  assert.equal(visibleFrame(b, 0, 2).people[1][0], foe.x);
  Object.assign(foe, {x:2400,y:2300});
  Object.assign(b.beasts[0], {x:2350,y:2300});
  const frame = visibleFrame(b, 0, 0);
  assert.equal(frame.people[1][0], null);
  assert.equal(frame.hunts.length, 0);
  assert.equal(frame.beasts.length, 1);
  assert.ok(!('aim' in frame.beasts[0]));
  Object.assign(b.beasts[0], {x:3200,y:3300});
  assert.equal(visibleFrame(b, 0, 1).beasts.length, 0);
});

test('裁剪弹体不产生终结特效，目标隐身移动后也不泄露旧命中位置', () => {
  const b = battle('solo'), enemy = b.fighters[1];
  b.blocks = [];
  b.shoot(enemy,0);
  assert.equal(visibleFrame(b,0,0).shots.length,0);
  assert.equal(visibleFrame(b,0,0).fx.length,0);
  Object.assign(enemy,{x:890,y:700});
  b.effect('impact',enemy,'#ffffff',6,.15);
  b.text(enemy,12);
  const before = visibleFrame(b,0,0);
  assert.equal(before.fx.length,2);
  assert.ok(before.fx.every(e=>!('subject' in e)));
  enemy.invis = 1;
  enemy.x += 15;
  assert.equal(visibleFrame(b,0,0).fx.length,0);
  assert.equal(visibleFrame(b,0,1).fx.length,2);
});
