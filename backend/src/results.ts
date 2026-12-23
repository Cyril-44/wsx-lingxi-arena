import type { Battle, Fighter } from '../../shared/battle.ts';
import type { Score } from '../../shared/accounts.ts';
import type { Database } from './database.ts';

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
) {
  if (!game.rank || !players.size) return;
  const played = Date.now();
  const session = {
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
  for (const [slot, id] of players) {
    const f = game.fighters[slot];
    const before = inherited?.get(slot);
    const rank = game.teamGame ? (game.winner === f.team ? 1 : 2) : f.rank;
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
  writeScores(db, rows, session);
}

export function writeScores(
  db: Database,
  rows: [number, Score][],
  session?: { uuid: string; mode: string; played: number; participants: number; seconds: number },
) {
  db.raw.exec('BEGIN IMMEDIATE');
  try {
    if (session)
      db.run(
        'INSERT INTO mode_sessions(uuid,mode,ended,participants,seconds) VALUES(?,?,?,?,?) ON CONFLICT(uuid) DO NOTHING',
        session.uuid,
        session.mode,
        session.played,
        session.participants,
        session.seconds,
      );
    const insert = db.raw
      .prepare(`INSERT INTO matches(player,uuid,played,mode,arena,power,online,won,mvp,kills,deaths,assists,damage,rank,silver,siege,towers,verified)
    VALUES(?,?,?,?,?,?,1,?,?,?,?,?,?,?,?,?,?,1) ON CONFLICT(player,uuid) DO NOTHING`);
    for (const [id, r] of rows)
      insert.run(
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
    db.raw.exec('COMMIT');
  } catch (error) {
    db.raw.exec('ROLLBACK');
    throw error;
  }
}
