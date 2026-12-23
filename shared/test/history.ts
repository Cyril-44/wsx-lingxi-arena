import { createGame, stepGame, type Inputs } from '../simulation/kernel.ts';
import { logicalState, canonical, checksum } from '../simulation/state.ts';
import { packInput, unpackInput, type Mode } from '../protocol.ts';
import { sample, setup } from './scenario.ts';

export function history(mode: Mode, steps: number, every = 180, inspect = 0) {
  let round = 0;
  function start() {
    const next = round++;
    return createGame(setup(mode, next % 2 === 1, next % 25), 2527 + next);
  }
  let game = start();
  let inputs: Inputs = {};
  const trace: number[] = [];
  for (let i = 1; i <= steps; i++) {
    if (game.rank || i % 2400 === 0) {
      game = start();
      inputs = {};
    }
    if (i % 4 === 1 || !inputs[0]) {
      for (const f of game.fighters)
        if (f.human) inputs[f.id] = unpackInput(packInput(sample('fire', Math.floor(i / 4), f.id)));
    }
    stepGame(game, 0, inputs);
    for (const input of Object.values(inputs)) {
      input.keys = [];
      input.casts = {};
    }
    if (i % every === 0 || i === steps || i === inspect) {
      const state = canonical(logicalState(game));
      if (i === inspect) return { trace, state };
      trace.push(checksum(state));
    }
  }
  return { trace, state: '' };
}
