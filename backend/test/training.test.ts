import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { openDatabase } from '../src/database';
import { profile } from '../src/accounts';
import type { Checkpoint } from '../../shared/training';

test('教程迁移兼容已有账号，可重跑，乱序写入与跨账号隔离', async () => {
  const db = openDatabase(':memory:');
  try {
    const a = { name: '甲甲', key: 'a'.repeat(64) },
      b = { name: '乙乙', key: 'b'.repeat(64) };
    for (const u of [a, b])
      assert.equal((await profile({ db }, { ...u, action: 'register' }, 'local')).status, 200);
    db.raw.exec('DROP TABLE training_progress');
    const sql = readFileSync(new URL('../migrations/0007_training.sql', import.meta.url), 'utf8');
    db.raw.exec(sql);
    const sync = (progress: Checkpoint[], user = a) =>
      profile({ db }, { ...user, action: 'training', progress, id: 2 }, 'local');
    const base: Checkpoint = { chapter: 'basics', step: 3, skipped: true, played: false };
    const solo: Checkpoint = { chapter: 'solo', step: 3, skipped: false, played: true };
    assert.equal((await sync([base, solo])).status, 200);
    db.raw.exec(sql);
    await sync([
      { ...base, step: 1, skipped: false },
      { ...solo, step: 0, played: false },
    ]);
    assert.deepEqual((await sync([])).value, { progress: [base, solo] });
    db.raw.exec(readFileSync(new URL('../migrations/0008_duel_training.sql', import.meta.url), 'utf8'));
    const duel: Checkpoint = { chapter: 'duel', step: 2, skipped: false, played: true };
    assert.deepEqual((await sync([duel])).value, { progress: [base, duel, solo] });
    assert.deepEqual((await sync([], b)).value, { progress: [] });
    assert.equal((await sync([base], { ...a, key: b.key })).status, 401);
    for (const row of [
      { ...base, step: 12 },
      { ...base, step: 1.5 },
      { ...base, played: true },
      { ...base, chapter: 'unknown' as const } as unknown as Checkpoint,
    ]) {
      assert.equal((await sync([row])).status, 400);
    }
    assert.equal((await sync([base, base])).status, 400);
    assert.equal(db.one<{ n: number }>('SELECT count(*) n FROM matches')!.n, 0);
  } finally {
    db.raw.close();
  }
});
