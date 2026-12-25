import type { Database } from './db';
import { modeNames } from '../../../shared/modes';
import type { Mode } from '../../../shared/protocol';

export type ModeSummary = {
  mode: Mode;
  games: number;
  participants: number;
  timed: number;
  seconds: number;
};

export async function modeStats(db: Database, hours: number, now = Date.now()) {
  const start = (Math.floor(now / 3600000) - hours + 1) * 3600000;
  const rows = await db.many<ModeSummary>(
    `SELECT mode, count(*) games, sum(participants) participants,
      count(seconds) timed, coalesce(sum(seconds),0) seconds
    FROM mode_sessions WHERE ended BETWEEN ? AND ? GROUP BY mode`,
    start,
    now,
  );
  return (Object.keys(modeNames) as Mode[]).map(
    (mode) => rows.find((r) => r.mode === mode) ?? { mode, games: 0, participants: 0, timed: 0, seconds: 0 },
  );
}
