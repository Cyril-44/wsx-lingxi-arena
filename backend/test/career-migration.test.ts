import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {gameHistory} from '../src/game-history';
import { openDatabase } from '../src/database';

test('从网络统计版升级保留账号、战绩和月预算，重复启动不重复计算单挑', t => {
  const dir = mkdtempSync(join(tmpdir(), 'arena-upgrade-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'arena.sqlite');
  const old = new DatabaseSync(file);
  const scripts = new URL('../migrations/', import.meta.url);
  try {
    old.exec('CREATE TABLE migrations(name TEXT PRIMARY KEY)');
    for (const name of readdirSync(scripts).sort()) {
      if (!name.endsWith('.sql') || (name >= '0013' && name !== '0013_network.sql')) continue;
      old.exec(readFileSync(new URL(name, scripts), 'utf8'));
      old.prepare('INSERT INTO migrations VALUES(?)').run(name);
    }
    old.exec(`UPDATE network_budget SET mb=920;
      INSERT INTO players(name,salt,verifier,created) VALUES ('甲甲','','',0),('乙乙','','',0);
      INSERT INTO matches(player,uuid,played,mode,arena,power,online,won,mvp,kills,deaths,assists,damage,rank,verified)
      VALUES (1,'pair',1,'duel',0,0,1,1,1,1,0,0,200,1,1),(2,'pair',1,'duel',0,1,1,0,0,0,1,0,99,2,1);`);
  } finally {
    old.close();
  }
  for (let i=0; i<2; i++) {
    const db = openDatabase(file);
    try {
      assert.equal(db.one<{mb:number}>('SELECT mb FROM network_budget')?.mb, 920);
      assert.equal(db.many('SELECT * FROM players').length, 2);
      assert.equal(db.many('SELECT * FROM matches').length, 2);
      assert.deepEqual(db.many<{result:number}>('SELECT result FROM duels').map(r=>r.result), [1]);
      const {games}=gameHistory(db,{});
      assert.equal(games.length,1);
      assert.equal(games[0].members.length,2);
      assert.equal(games[0].seconds,null);
      assert.equal(db.many('SELECT * FROM purchases').length, 0);
      assert.equal(db.many('PRAGMA foreign_key_check').length, 0);
      assert.equal(db.one<{integrity_check:string}>('PRAGMA integrity_check')?.integrity_check, 'ok');
    } finally {
      db.raw.close();
    }
  }
});
