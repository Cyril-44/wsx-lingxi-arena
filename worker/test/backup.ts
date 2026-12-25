import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { rehearse } from '../scripts/rehearse';

export function testBackup(file: string) {
  const db = new DatabaseSync(file);
  const dir = new URL('../migrations/', import.meta.url);
  db.exec('CREATE TABLE migrations(name TEXT PRIMARY KEY)');
  for (const name of readdirSync(dir).sort()) {
    if (!name.endsWith('.sql') || name >= '0017') continue;
    db.exec(readFileSync(new URL(name, dir), 'utf8'));
    db.prepare('INSERT INTO migrations VALUES(?)').run(name);
  }
  db.prepare("INSERT INTO players(name,salt,verifier,created) VALUES('测试迁移','salt','verifier',1)").run();
  db.prepare('INSERT INTO character_cards VALUES(0,?,?,?,1)').run("a';", 'b', 'A'.repeat(135000));
  db.prepare("INSERT INTO mode_sessions VALUES('demo','solo',1,1,5)").run();
  db.prepare(
    "INSERT INTO matches(player,uuid,played,mode,arena,power,online,won,mvp,kills,deaths,assists,damage,rank,verified) VALUES(1,'demo',1,'solo',0,1,1,1,0,1,0,0,100,1,1)",
  ).run();
  db.close();
  const counts = rehearse(file);
  for (const table of ['matches', 'players', 'game_history', 'game_members', 'character_cards'])
    assert.equal(counts[table], 1);
}
