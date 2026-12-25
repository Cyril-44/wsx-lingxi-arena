import type { Database } from './database';
import { validDirect, type DirectScore } from '../../shared/direct-score';

export function saveDirect(db: Database, player: number, r?: DirectScore) {
  if (!validDirect(r)) return false;
  const uuid = (r.auto ? 'auto:' : 'rtc:') + r.uuid;
  if (r.auto && !db.one(
    'SELECT 1 FROM direct_seats WHERE uuid=? AND player=? AND slot=? AND mode=? AND arena=? AND power=?',
    uuid,player,r.slot,r.mode,r.arena,r.power,
  )) return false;
  db.raw.exec('BEGIN IMMEDIATE');
  try {
    const saved = db.run(
      `INSERT INTO matches(player,uuid,played,mode,arena,power,online,won,mvp,kills,deaths,assists,damage,rank,silver,siege,towers,verified)
       VALUES(?,?,?,?,?,?,1,?,?,?,?,?,?,?,?,?,?,0) ON CONFLICT(player,uuid) DO NOTHING`,
      player,uuid,r.played,r.mode,r.arena,r.power,+(r.rank===1),r.mvp,r.kills,r.deaths,r.assists,
      r.damage,r.rank,r.silver??0,r.siege??0,r.towers??0,
    );
    if (saved.changes) db.run('UPDATE game_members SET slot=? WHERE uuid=? AND player=?',r.slot,uuid,player);
    if (r.auto && saved.changes)
      db.run('UPDATE direct_seats SET outcome=? WHERE uuid=? AND player=?',JSON.stringify(r.ranks),uuid,player);
    db.raw.exec('COMMIT');
    return true;
  } catch (e) {
    db.raw.exec('ROLLBACK');
    throw e;
  }
}
