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
  const now = midnight + 86_400_000;
  assert.deepEqual(dailyActivity(db, '', now).days, [
    { date: '2027-01-02', active: 0 },
    { date: '2027-01-01', active: 1 },
  ]);
  assert.deepEqual(dailyActivity(db, '2026-12', now).days, [{ date: '2026-12-31', active: 1 }]);
  const later = Date.parse('2029-01-02T00:00:00+08:00');
  assert.equal(dailyActivity(db, '2026-12', later).days[0].active, 1);
  assert.equal(dailyActivity(db, '2028-02', later).days.length, 29);
  assert.equal(dailyActivity(db, '2026-10', later).month, '2026-12');
  assert.equal(dailyActivity(db, '2030-01', later).month, '2029-01');
  assert.equal(dailyActivity(db, 'bad', later).month, '2029-01');
});
