import { type Frame } from '../protocol.ts';
import { visibleFrame } from '../visibility.ts';
import { batchID, checkpointID, startID } from './batch.ts';
import { Replica } from './timeline.ts';

export class Receiver {
  readonly replica = new Replica();
  constructor(private readonly server = true, private readonly local?: Uint8Array) {}
  decode(bytes: Uint8Array): Frame | undefined {
    const sim = this.replica;
    if (bytes[0] === startID) {
      sim.start(bytes);
      if (sim.base) {
        if (!this.server || !this.local) throw Error('Missing local checkpoint');
        sim.restore(this.local);
      }
    }
    else if (bytes[0] === batchID) sim.advance(bytes);
    else if (bytes[0] === checkpointID && !sim.relay) sim.restore(bytes);
    else throw Error('Unexpected stream');
    return visibleFrame(sim.game!, sim.clock, sim.slot);
  }
}
