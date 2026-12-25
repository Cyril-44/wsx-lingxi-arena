import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Battle } from '../../shared/battle';
import { HitMotion } from '../src/render/feedback';

test('重击首帧可见，短暂停顿不影响模拟，同一事件重复到达不会续震', () => {
  const b = new Battle(1, 1), motion = new HitMotion();
  const e = { x: 0, y: 0, d: 0.24, life: 0.24 };
  const start = motion.sample(b, 100, 'full', true, e);
  assert.ok(!start.hold && Math.abs(start.dx) <= 3 && Math.abs(start.dy) <= 3);
  b.step(1 / 60);
  const again = { ...e, life: e.life - b.time };
  assert.ok(motion.sample(b, 122, 'full', true, again).hold);
  assert.ok(!motion.sample(b, 143, 'full', true, again).hold);
  assert.equal(b.time, 1 / 60);
  assert.equal(Math.abs(motion.sample(b, 355, 'full', true, again).dx), 0);
  b.shake = 4;
  assert.deepEqual(motion.sample(b, 362, 'full', false, e), { hold: false, dx: 0, dy: 0 });
  motion.sample(b, 380, 'full', true, e);
  assert.ok(!motion.sample(b, 392, 'wire', true, e).hold);
});
