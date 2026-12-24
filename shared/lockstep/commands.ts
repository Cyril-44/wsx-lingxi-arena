import { heldInput, sameInput, stop } from '../input.ts';
import { canonicalInput } from './input-codec.ts';
import type { Inputs } from '../simulation/kernel.ts';

export const maxSeats = 10;
export type Change = { inputs: Inputs; control?: number };

export class Commands {
  held: Inputs = {};
  constructor(public control: number) {}
  record(samples: Inputs, control: number): Change {
    const inputs: Inputs = {};
    const change: Change = { inputs };
    if (control !== this.control) change.control = control;
    for (let i = 0; i < maxSeats; i++) {
      const current = samples[i] ?? stop;
      if (!current.keys.length && sameInput(current, this.held[i] ?? stop)) continue;
      const canonical = canonicalInput(current);
      if (!canonical.keys.length && sameInput(canonical, this.held[i] ?? stop)) continue;
      inputs[i] = canonical;
    }
    return change;
  }
  apply(change: Change) {
    if (change.control != null) this.control = change.control;
    const next = { ...this.held, ...change.inputs };
    for (const [id, input] of Object.entries(change.inputs)) this.held[+id] = heldInput(input);
    return next;
  }
}
