import assert from 'node:assert/strict';
import { openDatabase } from '../../backend/src/database';
import { rehearse } from '../scripts/rehearse';

export function testBackup(file: string) {
  const db = openDatabase(file);
  db.run("INSERT INTO players(name,salt,verifier,created) VALUES('测试迁移','salt','verifier',1)");
  db.run('INSERT INTO character_cards VALUES(0,?,?,?,1)', "a';", 'b', 'A'.repeat(135000));
  db.run("INSERT INTO mode_sessions VALUES('demo','solo',1,1,5)");
  db.run(
    "INSERT INTO matches(player,uuid,played,mode,arena,power,online,won,mvp,kills,deaths,assists,damage,rank,verified) VALUES(1,'demo',1,'solo',0,1,1,1,0,1,0,0,100,1,1)",
  );
  db.raw.close();
  const counts = rehearse(file);
  for (const table of ['matches', 'players', 'game_history', 'game_members', 'character_cards'])
    assert.equal(counts[table], 1);
}
