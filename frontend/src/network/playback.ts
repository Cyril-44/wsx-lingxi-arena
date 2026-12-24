import {batchSteps, digestSteps, checkpointSteps} from '../../../shared/lockstep/schedule';
import { historyID, readHistory } from '../../../shared/lockstep/history.ts';
import { Receiver } from '../../../shared/lockstep/receiver.ts';
import { startID, batchID } from '../../../shared/lockstep/batch.ts';
import { save } from '../../../shared/lockstep/checkpoint.ts';
import { digest } from '../../../shared/lockstep/timeline.ts';
import type { Frame, Command } from '../../../shared/protocol.ts';

// Reliable ordered channels. Do not skip a logical step when rendering stalls.
// Keep the simulation separate from the interpolated battle used by the view.
export class Playback {
  private queue: Uint8Array[] = [];
  private receiver: Receiver;
  private pending = false;
  private recovering = false;
  private lastRecovery = -Infinity;
  private bytes = 0;
  constructor(
    private server: boolean,
    private active: () => boolean,
    private emit: (frame: Frame) => void,
    private send: (command: Command) => void,
    private fail: () => void,
    private cache?: { local?: Uint8Array; put: (tick:number, data:Uint8Array)=>void },
  ) {
    this.receiver = new Receiver(server);
  }
  push(data: Uint8Array) {
    if (this.recovering && data[0] !== startID) return;
    if (data[0] === historyID) {
      if (!this.server || !this.receiver.replica.relay) return this.fail();
      try {
        for (const batch of readHistory(data)) {
          if (this.queue.length>=55000 || (this.bytes+=batch.length)>5*1024*1024) return this.fail();
          this.queue.push(batch);
        }
      } catch { return this.fail(); }
      if (!this.pending) this.pump();
      return;
    }
    if (data[0] === startID) {
      this.recovering = false;
      this.pending = false;
      this.receiver = new Receiver(this.server,this.cache?.local);
      this.queue = [];
      this.bytes = 0;
    }
    if (this.queue.length >= 55000 || (this.bytes += data.length) > 5 * 1024 * 1024) return this.fail();
    this.queue.push(data);
    if (!this.pending) this.pump();
  }
  private pump() {
    if (!this.active()) return;
    this.pending = true;
    const start = performance.now();
    try {
      for (let i = 0; i < 12 && this.queue.length; i++) {
        const data = this.queue.shift()!;
        this.bytes -= data.length;
        const sim = this.receiver.replica;
        if (data[0] === batchID && sim.tick + batchSteps < sim.target) sim.advance(data);
        else {
          const frame = this.receiver.decode(data);
          if (!frame) throw Error('Missing baseline');
          if (sim.tick >= sim.target) {
            this.recovering = false;
            const game = sim.game;
            if (game && sim.relay && (sim.tick === batchSteps || sim.tick % digestSteps === 0 || game.rank)) {
              this.send({
                type: 'summary',
                tick: sim.tick,
                digest: digest(game, sim.clock, sim.tick, sim.commands),
                available: game.fighters.map((f) => (f.dead || f.human ? null : f.p)),
                end: !!game.rank,
              });
            }
            if (this.cache && game && sim.relay && sim.tick && sim.tick % checkpointSteps===0 && !game.rank) {
              try {
                this.cache.put(sim.tick, save(game, sim.tick, sim.clock, sim.commands.control, sim.commands.held));
              } catch {
                // Optional local storage must never interrupt live playback.
              }
            }
            this.emit(frame);
          }
        }
        if (performance.now() - start > 5) break;
      }
    } catch {
      this.queue = [];
      this.bytes = 0;
      if (performance.now() - this.lastRecovery < 1500) return this.fail();
      this.lastRecovery = performance.now();
      this.recovering = true;
      this.receiver = new Receiver(this.server,this.cache?.local);
      this.send({ type: 'resync' });
    }
    const owner = this.receiver;
    if (this.queue.length) setTimeout(() => { if (owner === this.receiver) this.pump(); }, 0);
    else this.pending = false;
  }
}
