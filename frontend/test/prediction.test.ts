import { test } from 'node:test';
import assert from 'node:assert/strict';
import { predictWalk, type Motion } from '../src/prediction.ts';
import type { Point } from '../../shared/battle.ts';
test('客端走位先响应方向并受阻挡，停步不漂移，眩晕重置预测，快照坐标不变', () => {
  const me = { x: 100, y: 100, stun: 0, to: { x: 100, y: 100 } };
  const room: Motion = { server: { averagePing: 450 }, motionAt: 0 };
  const match = {
    me,
    walkSpeed: () => 200,
    free(p: Point) {
      p.x = Math.min(110, p.x);
    },
  };

  const move = { mx: 1, my: 0, sprint: false },
    stop = { mx: 0, my: 0, sprint: false };
  predictWalk(room, match, 0, 0, move);
  predictWalk(room, match, 0, 25, move);
  assert.equal(me.x, 105);
  predictWalk(room, match, 0, 60, stop);
  assert.equal(me.x, 110);
  room.motionAt = 100;
  me.to = { x: 100, y: 100 };
  predictWalk(room, match, 0, 100, stop);
  assert.equal(me.x, 110);
  assert.equal(me.to.x, 100);
  me.stun = 1;
  predictWalk(room, match, 0, 125, move);
  assert.equal(room.prediction, null);
});
