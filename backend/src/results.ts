import { recordRoster, type roomRecord } from './game-history';
import type { Battle } from '../../shared/battle.ts';
import type { Score } from '../../shared/accounts.ts';
import type { Database } from './database.ts';
import { rate } from './career.ts';

import { earn } from './festival.ts';
import { calculate, type counters, type Detail } from './game/calculate';
export { counters } from './game/calculate';

export function settle(
  db: Database,
  game: Battle,
  players: ReadonlyMap<number, number>,
  uuid: string,
  seconds = game.time,
  casual = false,
  inherited?: ReadonlyMap<number, ReturnType<typeof counters>>,
  competitive = false,
  roster?: ReturnType<typeof roomRecord>,
) {
  const result = calculate(game, players, uuid, seconds, casual, inherited, competitive);
  if (result) writeScores(db, result.rows, {...result.session, roster}, result.details);
}

export function writeScores(
  db: Database,
  rows: [number, Score][],
  session?: { uuid: string; mode: string; played: number; participants: number; seconds: number;
    roster?:ReturnType<typeof roomRecord>; duel?: {a:number; b:number; result:number} },
  details?: ReadonlyMap<number, Detail>,
) {
  db.raw.exec('BEGIN IMMEDIATE');
  try {
    if (session?.duel) db.run('INSERT INTO duels(uuid,played,a,b,result) VALUES(?,?,?,?,?) ON CONFLICT(uuid) DO NOTHING',
      session.uuid, session.played, session.duel.a, session.duel.b, session.duel.result);
    if (session)
      db.run(
        'INSERT INTO mode_sessions(uuid,mode,ended,participants,seconds) VALUES(?,?,?,?,?) ON CONFLICT(uuid) DO NOTHING',
        session.uuid,
        session.mode,
        session.played,
        session.participants,
        session.seconds,
      );
    if (session?.roster) recordRoster(db,session.uuid,session.roster);
    const insert = db.raw
      .prepare(`INSERT INTO matches(player,uuid,played,mode,arena,power,online,won,mvp,kills,deaths,assists,damage,rank,silver,siege,towers,verified)
    VALUES(?,?,?,?,?,?,1,?,?,?,?,?,?,?,?,?,?,1) ON CONFLICT(player,uuid) DO NOTHING`);
    for (const [id, r] of rows) {
      const saved = insert.run(
        id,
        r.uuid,
        r.played,
        r.mode,
        r.arena,
        r.power,
        r.won,
        r.mvp,
        r.kills,
        r.deaths,
        r.assists,
        r.damage,
        r.rank,
        r.silver ?? 0,
        r.siege ?? 0,
        r.towers ?? 0,
      );
      const detail = details?.get(id);
      if (!saved.changes || !detail) continue;
      if (detail.journey) earn(db,id,r,detail.journey);
      const delta = detail.rated ? rate(db,id,r.played,detail.win) : 0;
      db.run('UPDATE matches SET team=?,feat=?,rated=?,delta=? WHERE id=?',
        detail.team,+detail.feat,+detail.rated,delta,saved.lastInsertRowid);
    }
    db.raw.exec('COMMIT');
  } catch (error) {
    db.raw.exec('ROLLBACK');
    throw error;
  }
}
