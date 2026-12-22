import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openDatabase } from '../src/database';

test('训练进度按账号和章节隔离，删除账号时仅清理该账号的记录', (t) => {
  const { raw } = openDatabase(':memory:');
  t.after(() => raw.close());
  raw.exec("INSERT INTO players(name,salt,verifier,created) VALUES ('甲甲','','',0),('乙乙','','',0)");
  const insert = raw.prepare('INSERT INTO training_progress(player,chapter,step,skipped,played) VALUES (?,?,?,?,?)');
  for (const chapter of ['basics', 'solo', 'bomb', 'tower', 'spy', 'freight', 'duel']) {
    insert.run(1, chapter, 0, 0, 0);
  }
  insert.run(2, 'tower', 1, 1, 1);
  assert.throws(() => insert.run(1, 'basics', 2, 0, 1), /UNIQUE/);
  assert.throws(() => insert.run(3, 'solo', 0, 0, 0), /FOREIGN KEY/);
  assert.throws(() => insert.run(2, 'unknown', 0, 0, 0), /CHECK/);
  assert.throws(() => insert.run(2, 'solo', -1, 0, 0), /CHECK/);
  assert.throws(() => insert.run(2, 'solo', 0, 2, 0), /CHECK/);
  assert.throws(() => insert.run(2, 'solo', 0, 0, 2), /CHECK/);
  raw.exec('DELETE FROM players WHERE id=1');
  assert.deepEqual(raw.prepare('SELECT player FROM training_progress').all().map(row => row.player), [2]);
});

test('提前建表的进度在启动时自动登记迁移后保留', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lx-training-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'store.sqlite');
  const migration = '0007_training.sql';
  const before = openDatabase(file);
  try {
    before.raw.exec("INSERT INTO players(name,salt,verifier,created) VALUES ('甲甲','','',0)");
    assert.equal(before.one('SELECT * FROM training_progress'), undefined);
    before.run('DELETE FROM migrations WHERE name=?', migration);
    before.run("INSERT INTO training_progress VALUES (1,'basics',3,0,0)");
  } finally {
    before.raw.close();
  }
  const after = openDatabase(file);
  t.after(() => after.raw.close());
  assert.ok(after.one('SELECT 1 FROM migrations WHERE name=?', migration));
  assert.ok(after.one("SELECT 1 FROM training_progress WHERE player=1 AND chapter='basics' AND step=3 AND played=0"));
});
