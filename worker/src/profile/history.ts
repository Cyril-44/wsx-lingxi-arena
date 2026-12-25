import type { D1Database } from '@cloudflare/workers-types';
import { validDirect, type DirectScore } from '../../../shared/direct-score';
import type { Checkpoint, Chapter } from '../../../shared/training';
import type { HistoryPage } from '../../../shared/accounts';
import { crystals } from '../../../shared/festival';
import { mastery } from './career';
import { costume, progress } from './festival';
import { query, many } from './sql';

export async function saveDirect(db: D1Database, player: number, r?: DirectScore) {
  if (!validDirect(r)) return false;
  const uuid = (r.auto ? 'auto:' : 'rtc:') + r.uuid;
  if (
    r.auto &&
    !(await query(
      db,
      `SELECT 1 FROM direct_seats
    WHERE uuid=? AND player=? AND slot=? AND mode=? AND arena=? AND power=?`,
      uuid,
      player,
      r.slot,
      r.mode,
      r.arena,
      r.power,
    ).first())
  )
    return false;
  // Neither direct path may set verified=1. A retried report cannot change its seat or outcome.
  await db.batch([
    query(
      db,
      `INSERT INTO matches(player,uuid,played,mode,arena,power,online,won,mvp,kills,deaths,assists,damage,rank,silver,siege,towers,verified)
      VALUES(?,?,?,?,?,?,1,?,?,?,?,?,?,?,?,?,?,0) ON CONFLICT(player,uuid) DO NOTHING`,
      player,
      uuid,
      r.played,
      r.mode,
      r.arena,
      r.power,
      +(r.rank === 1),
      r.mvp,
      r.kills,
      r.deaths,
      r.assists,
      r.damage,
      r.rank,
      r.silver ?? 0,
      r.siege ?? 0,
      r.towers ?? 0,
    ),
    query(
      db,
      'UPDATE game_members SET slot=? WHERE uuid=? AND player=? AND slot IS NULL',
      r.slot,
      uuid,
      player,
    ),
    ...(r.auto
      ? [
          query(
            db,
            'UPDATE direct_seats SET outcome=? WHERE uuid=? AND player=? AND outcome IS NULL',
            JSON.stringify(r.ranks),
            uuid,
            player,
          ),
        ]
      : []),
  ]);
  return true;
}

export async function syncTraining(db: D1Database, id: number, updates: Checkpoint[]) {
  const batch = await db.batch<{ chapter: Chapter; step: number; skipped: number; played: number }>([
    ...updates.map(({ chapter, step, skipped, played }) =>
      query(
        db,
        `INSERT INTO training_progress(player,chapter,step,skipped,played)
      VALUES(?,?,?,?,?) ON CONFLICT(player,chapter) DO UPDATE SET
      step=max(step,excluded.step),skipped=max(skipped,excluded.skipped),played=max(played,excluded.played)
      WHERE step<excluded.step OR skipped<excluded.skipped OR played<excluded.played`,
        id,
        chapter,
        step,
        +skipped,
        +played,
      ),
    ),
    query(db, 'SELECT chapter,step,skipped,played FROM training_progress WHERE player=?', id),
  ]);
  return batch.at(-1)!.results.map((row) => ({ ...row, skipped: !!row.skipped, played: !!row.played }));
}

export async function history(db: D1Database, id: number, cursor: number) {
  const [stats, results, look, statsPage, breakdown, heroes] = await Promise.all([
    query(
      db,
      `SELECT count(*) games,coalesce(sum(won),0) wins,coalesce(sum(won AND mvp),0) mvp,
      coalesce(sum(NOT won AND (mvp OR silver)),0) silver FROM matches WHERE player=? AND verified=1`,
      id,
    ).first<Pick<HistoryPage, 'games' | 'wins' | 'mvp' | 'silver'>>(),
    many<HistoryPage['history'][number]>(
      db,
      `SELECT id,verified,(uuid LIKE 'rtc:%' OR uuid LIKE 'auto:%') AS direct,
      (SELECT CASE WHEN count(DISTINCT outcome)>1 THEN -1 WHEN count(outcome)=count(*) AND count(*)>0 THEN 1 ELSE 0 END
       FROM direct_seats WHERE uuid=matches.uuid) AS agreement,played,mode,arena,power,online,won,(won AND mvp) AS mvp,
       (NOT won AND (mvp OR silver)) AS silver,siege,towers,kills,deaths,assists,damage,rank
       FROM matches WHERE player=? AND (?=0 OR id<?) ORDER BY id DESC LIMIT 21`,
      id,
      cursor,
      cursor,
    ),
    costume(db, id),
    cursor ? undefined : progress(db, id),
    cursor
      ? undefined
      : many<NonNullable<HistoryPage['breakdown']>[number]>(
          db,
          `SELECT mode,power,count(*) games,sum(won) wins,
      sum(kills) kills,sum(deaths) deaths,sum(assists) assists,sum(damage) damage
      FROM matches WHERE player=? AND verified=1 GROUP BY mode,power`,
          id,
        ),
    cursor ? undefined : mastery(db, id),
  ]);
  return {
    ...stats!,
    look,
    crystals: statsPage ? crystals(statsPage) : undefined,
    breakdown,
    heroes,
    more: results.length > 20,
    history: results.slice(0, 20),
  };
}
