import { FrameDecoder, type Frame } from '../protocol.ts';
import { visibleFrame } from '../visibility.ts';
import { batchID, checkpointID, startID } from './batch.ts';
import { Replica } from './timeline.ts';

export class Receiver {
  readonly replica = new Replica();
  private privateFrames = new FrameDecoder();
  constructor(private readonly server = true) {}
  decode(bytes: Uint8Array): Frame | undefined {
    const sim = this.replica;
    if (bytes[0] === startID) sim.start(bytes);
    else if (bytes[0] === batchID) sim.advance(bytes);
    else if (bytes[0] === checkpointID && this.server && !sim.relay) sim.restore(bytes);
    else if (!sim.game) return this.privateFrames.decode(bytes);
    else throw Error('Unexpected stream');
    return visibleFrame(sim.game!, sim.clock, sim.slot);
  }
}
