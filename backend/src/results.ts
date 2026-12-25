import { recordRoster, type roomRecord } from './game-history';
import type { Battle, Fighter } from '../../shared/battle.ts';
import type { Score } from '../../shared/accounts.ts';
import type { Database } from './database.ts';
import { rate } from './career.ts';

import { earn, type Journey } from './festival.ts';
type Detail = { journey?: Journey; team: number; feat: boolean; rated: boolean; win: boolean };

// A replacement keeps the battlefield state. Personal counters start at takeover.
export function counters(f: Fighter) {
  return { kills: f.kills, deaths: f.deaths, assists: f.assists, damage: f.total, siege: f.siegeDamage, towers: f.towerTakes };
}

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
  if (!game.rank || !players.size) return;
  const played = Date.now();
  const a = players.get(0), b = players.get(1);
  const duel = game.mode === 'duel' && !casual && !inherited?.size && a && b && a !== b && game.winner !== null
    ? { a: Math.min(a,b), b: Math.max(a,b),
        result: game.winner === -1 ? 0 : players.get(game.winner) === Math.min(a,b) ? 1 : -1 } : undefined;
  const session = {
    duel,
    roster,
    uuid,
    mode: game.mode,
    played,
    participants: new Set(players.values()).size,
    seconds: Math.round(seconds),
  };
  if (casual || game.mode === 'spy' || (game.mode === 'duel' && game.winner === -1)) {
    writeScores(db, [], session);
    return;
  }
  const gold = game.bestPlayer()?.id,
    silver = game.bestPlayer(false, true)?.id;
  const rows: [number, Score][] = [];
  const details = new Map<number, Detail>();
  const rated = game.mode !== 'gift' && competitive && !inherited?.size && session.participants === game.fighters.length &&
    game.fighters.every(f => players.has(f.id));
  for (const [slot, id] of players) {
    const f = game.fighters[slot];
    const before = inherited?.get(slot);
    const rank = game.teamGame ? (game.winner === f.team ? 1 : 2) : f.rank;
    const journey = f.human && !before && seconds>=45 && (f.total>0 || f.delivered)
      ? {gifts:f.delivered??0, dodges:f.dodges??0, reversals:f.reversals??0} : undefined;
    details.set(id, { journey, team: f.team, feat: !!f.feat && !before, rated,
      win: f.human && (game.mode === 'solo' ? rank <= game.fighters.length / 2 : rank === 1) });
    rows.push([
      id,
      {
        uuid,
        played,
        mode: game.mode,
        arena: game.map,
        power: f.p,
        online: 1,
        rank,
        won: +(rank === 1),
        mvp: +(slot === gold),
        silver: +(slot === silver),
        kills: f.kills - (before?.kills ?? 0),
        deaths: f.deaths - (before?.deaths ?? 0),
        assists: f.assists - (before?.assists ?? 0),
        damage: Math.round(f.total - (before?.damage ?? 0)),
        siege: Math.round(f.siegeDamage - (before?.siege ?? 0)),
        towers: f.towerTakes - (before?.towers ?? 0),
      },
    ]);
  }
  writeScores(db, rows, session, details);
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
