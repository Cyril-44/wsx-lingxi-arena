import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, stepGame } from '../simulation/kernel.ts';
import { checkpoint, restore, canonical, logicalState } from '../simulation/state.ts';
import { modes, setup, sample } from './scenario.ts';
import * as math from '../simulation/math.ts';

test('固定角度和距离运算覆盖象限、零轴和周期边界', () => {
  for (let i = -14400; i <= 14400; i++) {
    const a = (i * Math.PI) / 7200;
    assert.ok(Math.abs(Math.cos(a) - math.cos(a)) < 1e-12);
    assert.ok(Math.abs(Math.sin(a) - math.sin(a)) < 1e-12);
    assert.ok(Math.abs(math.atan2(i, 72 - i) - Math.atan2(i, 72 - i)) < 1e-12);
  }
});
for (const mode of modes)
  test(mode + ' 同种子、独立表现随机、恢复后逐段复算', () => {
    const config = setup(mode, false, 23);
    const a = createGame(config, 2527);
    let b = createGame(config, 2527);
    for (let i = 0; i < 480 && !a.rank; i++) {
      if (i === 67 || i === 183 || i === 390) {
        if (mode === 'spy') assert.throws(() => checkpoint(b));
        else b = restore(checkpoint(b));
      }
      a.rng.next('display');
      stepGame(a, 0, { 0: sample('fire', i, 0) });
      stepGame(b, 0, { 0: sample('fire', i, 0) });
      if (i % 60 === 0 || a.rank) {
        const x = canonical(logicalState(a)),
          y = canonical(logicalState(b));
        const j = x === y ? -1 : [...x].findIndex((_, n) => x[n] !== y[n]);
        assert.equal(j, -1, i + ' ' + x.slice(j - 60, j + 80) + ' vs ' + y.slice(j - 60, j + 80));
      }
    }
  });
