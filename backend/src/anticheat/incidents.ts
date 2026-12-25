import type { GameHeartbeat } from '../../../shared/cloud';
import { Levels } from './levels';

type Incident = GameHeartbeat['incidents'][number];

// Only confirmed protocol violations count toward the per-category suspension.
// A suspension remains enforceable here until the Worker acknowledges it.
export class Incidents {
  private readonly levels = new Levels();
  private readonly pending = new Map<string, Incident>();
  private readonly bans = new Map<number, number>();

  suspended(player: number) {
    return (this.bans.get(player) ?? 0) > Date.now();
  }

  report(player: number, reason: string, strike: boolean) {
    const minute = Math.floor(Date.now() / 60000);
    const key = [minute, player, reason].join('/');
    const event = this.pending.get(key) ?? { player, reason, minute, hits: 0, level: 0 };
    this.pending.set(key, event);
    event.hits++;
    event.level = strike ? this.levels.add(player, reason) : this.levels.read(player, reason);
    if (event.level < 3) return false;
    event.banUntil = Date.now() + 900000;
    this.bans.set(player, event.banUntil);
    this.levels.clear(player);
    return true;
  }

  drain() {
    this.levels.prune();
    const events = [...this.pending.values()];
    this.pending.clear();
    return events;
  }

  confirm(events: Incident[], accepted: boolean) {
    for (const event of events) {
      if (!event.banUntil || this.bans.get(event.player) !== event.banUntil) continue;
      if (accepted || !this.suspended(event.player)) this.bans.delete(event.player);
      // Do not re-add counters if only the response was lost.
      else this.pending.set('ban/' + event.player, { ...event, hits: 0 });
    }
  }
}
