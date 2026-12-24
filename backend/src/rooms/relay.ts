import type { Command } from '../../../shared/protocol.ts';
import { power } from '../../../shared/validation/config.ts';
import type { Seat } from '../../../shared/room.ts';

type Report = Extract<Command, { type: 'summary' }>;
// Agreement is useful for non-ranked availability only. Never infer guilt or
// a player's ranking from a witness. Consent expires with the reporting seat.
export class Witnesses {
  private reports = new Map<Seat, Report>();
  private recovery = -Infinity;
  endAt = 0;
  private disputedEnd = 0;
  timedOut(now: number) {
    return !this.endAt && this.disputedEnd > 0 && now - this.disputedEnd > 30000;
  }
  private consensus(tick: number, seats: Seat[]) {
    const first = this.reports.get(seats[0]);
    if (!first || first.tick < tick - 240) return;
    if (
      seats.every((s) => {
        const other = this.reports.get(s);
        return (
          other?.tick === first.tick &&
          other.digest === first.digest &&
          other.end === first.end &&
          other.available.join(',') === first.available.join(',')
        );
      })
    )
      return first;
  }
  choices(tick: number, seats: Seat[]) {
    const report = this.consensus(tick, seats);
    return report && !report.end && !this.endAt ? report.available : [];
  }
  replacement(tick: number, seats: Seat[], p?: number) {
    const report = this.consensus(tick, seats);
    if (!report || report.end || this.endAt) return;
    const id = report.available.findIndex((role) => role !== null && (p === undefined || role === p));
    if (id >= 0) return { id, p: report.available[id]! };
  }
  reset() {
    this.reports.clear();
  }
  accept(report: Report, seat: Seat, online: Seat[], tick: number, count: number, now: number) {
    if (
      !Number.isSafeInteger(report.tick) ||
      report.tick < Math.max(4, tick - 240) ||
      report.tick > tick ||
      report.tick % 4 !== 0 ||
      report.tick <= (this.reports.get(seat)?.tick ?? 0) ||
      !Number.isInteger(report.digest) ||
      report.digest < 0 ||
      report.digest > 0xffffffff ||
      typeof report.end !== 'boolean' ||
      !Array.isArray(report.available) ||
      report.available.length !== count ||
      report.available.some((p) => p !== null && !power(p))
    )
      return;
    this.reports.set(seat, report);
    if (report.end && online.every((s) => this.reports.get(s)?.end) && !this.disputedEnd)
      this.disputedEnd = now;
    if (!report.end && online.every((s) => this.reports.get(s)?.end === false)) this.disputedEnd = 0;
    const common = this.consensus(tick, online);
    if (common?.end) return 'end';
    if (
      !common &&
      online.every((s) => this.reports.get(s)?.tick === report.tick) &&
      now - this.recovery > 10000
    ) {
      this.recovery = now;
      this.reset();
      return 'recover';
    }
  }
}
