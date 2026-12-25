import type { D1Database } from '@cloudflare/workers-types';
import { digest, type Player } from './auth';
import { query } from './sql';

const ttl = 90000;
const today = (now: number) => Math.floor((now + 28800000) / 86400000);
export function recordActivity(db: D1Database, id: number, now: number) {
  return query(
    db,
    `UPDATE players SET last_active_day=? WHERE id=?
    AND (last_active_day IS NULL OR last_active_day<?)`,
    today(now),
    id,
    today(now),
  ).run();
}
function peak(db: D1Database, now: number) {
  return query(
    db,
    `INSERT INTO hourly_online(hour,peak) SELECT ?,count(DISTINCT player)
    FROM sessions WHERE seen>? ON CONFLICT(hour) DO UPDATE SET peak=excluded.peak WHERE peak<excluded.peak`,
    Math.floor(now / 3600000),
    now - ttl,
  );
}
export async function login(db: D1Database, p: Player, now: number) {
  const token = crypto.randomUUID();
  const [, added] = await db.batch([
    query(db, 'DELETE FROM sessions WHERE seen<=?', now - ttl),
    query(
      db,
      `INSERT INTO sessions(hash,player,seen) SELECT ?,id,? FROM players
      WHERE id=? AND verifier=? AND disabled=0`,
      await digest(token),
      now,
      p.id,
      p.verifier,
    ),
    query(
      db,
      'UPDATE players SET last_login=? WHERE id=? AND verifier=? AND disabled=0',
      now,
      p.id,
      p.verifier,
    ),
    peak(db, now),
  ]);
  return added.meta.changes ? token : undefined;
}
export async function pulse(db: D1Database, token: unknown, leave: boolean) {
  if (typeof token !== 'string' || token.length !== 36) return false;
  const hash = await digest(token),
    now = Date.now(),
    cutoff = now - ttl;
  // Advance only once per account when two tabs are active. On leave carry the
  // paid-through timestamp to the other active sessions in the same transaction.
  const [, seen] = await db.batch([
    query(
      db,
      `UPDATE players SET online_ms=online_ms+max(0,?-(SELECT max(seen) FROM sessions WHERE player=players.id)),
      last_active_day=max(coalesce(last_active_day,0),?)
      WHERE id=(SELECT player FROM sessions WHERE hash=? AND seen>?)`,
      now,
      today(now),
      hash,
      cutoff,
    ),
    query(db, 'UPDATE sessions SET seen=max(?,seen) WHERE hash=? AND seen>?', now, hash, cutoff),
    ...(leave
      ? [
          query(
            db,
            'UPDATE sessions SET seen=max(?,seen) WHERE player=(SELECT player FROM sessions WHERE hash=? AND seen>?) AND seen>?',
            now,
            hash,
            cutoff,
            cutoff,
          ),
          query(db, 'DELETE FROM sessions WHERE hash=?', hash),
        ]
      : [peak(db, now)]),
  ]);
  return !!seen.meta.changes;
}
