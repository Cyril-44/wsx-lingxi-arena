import { CAST } from '../../../shared/powers';
import { sessionTtl } from '../profile/auth';
import type { Database } from './db';

// Prefer a playing tab over idle tabs. Break ties by most recent pulse.
export const activePlayers = `WITH live AS (
  SELECT player AS id,activity,activity_power,
    row_number() OVER (PARTITION BY player ORDER BY activity IS NOT NULL DESC,seen DESC,hash) AS priority
  FROM sessions WHERE seen>?
), active AS (
  SELECT l.id,l.activity,l.activity_power,c.alias FROM live l
  LEFT JOIN character_cards c ON c.p=l.activity_power WHERE priority=1
)`;

export type LiveRow = { id: number; activity: string | null; activity_power: number | null; alias: string | null };
export function activityLabel(row: LiveRow) {
  if (!row.activity || row.activity_power === null) return row.activity;
  const hero = row.alias ?? CAST.find(c => c.p === row.activity_power)?.alias;
  return hero ? row.activity + ' · ' + hero : row.activity;
}

export async function livePlayers(db: Database) {
  const rows = await db.many<LiveRow>(activePlayers + ' SELECT * FROM active', Date.now() - sessionTtl);
  return rows.map(row => ({ id: row.id, activity: activityLabel(row) }));
}
