import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/database';
import { dailyActivity, recordActivity } from '../src/activity';

test('日活按北京时间跨年换日，区分未统计和零活跃', (t) => {
  const db = openDatabase(':memory:');
  t.after(() => db.raw.close());
  const midnight = Date.parse('2027-01-01T00:00:00+08:00');
  db.run("UPDATE daily_activity SET day=unixepoch('2026-12-31')/86400");
  db.run("INSERT INTO players(id,name,salt,verifier,created) VALUES(1,'玩家','s','v',0)");
  for (const now of [midnight - 1, midnight, midnight + 1]) recordActivity(db, 1, now);
  assert.deepEqual(dailyActivity(db, midnight + 86_400_000).slice(0, 4), [
    { date: '2027-01-02', active: 0 },
    { date: '2027-01-01', active: 1 },
    { date: '2026-12-31', active: 1 },
    { date: '2026-12-30', active: null },
  ]);
});
