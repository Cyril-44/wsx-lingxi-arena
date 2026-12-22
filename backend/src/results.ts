import type { Battle } from '../../shared/battle.ts';
import type { Score } from '../../shared/accounts.ts';
import type { Database } from './database.ts';

export function settle(db: Database, game: Battle, players: ReadonlyMap<number, number>, uuid: string) {
  if (!game.rank || game.mode === 'spy' || (game.mode === 'duel' && game.winner === -1)) return;
  const gold = game.bestPlayer()?.id,
    silver = game.bestPlayer(false, true)?.id,
    played = Date.now();
  const rows: [number, Score][] = [];
  for (const [slot, id] of players) {
    const f = game.fighters[slot];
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
        kills: f.kills,
        deaths: f.deaths,
        assists: f.assists,
        damage: Math.round(f.total),
        siege: Math.round(f.siegeDamage),
        towers: f.towerTakes,
      },
    ]);
  }
  writeScores(db, rows);
}

export function writeScores(db: Database, rows: [number, Score][]) {
  db.raw.exec('BEGIN IMMEDIATE');
  try {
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
