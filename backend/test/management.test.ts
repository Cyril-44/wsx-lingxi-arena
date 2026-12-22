import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server';
import { openDatabase } from '../src/database';
import { trackOnline } from '../src/online';

test('在线时长按账号累计，重复席位不会多算，缺失小时保留空值', (t) => {
  const db = openDatabase(':memory:');
  db.run("INSERT INTO players(name,salt,verifier,created) VALUES('玩家','','',0)");
  let active = true;
  const online = trackOnline(db, () => new Set(active ? [1] : []));
  t.after(() => {
    online.stop();
    db.raw.close();
  });
  const { since } = db.one<{ since: number }>('SELECT since FROM connected')!;
  online.sample(since + 60000);
  active = false;
  online.sample(since + 75000);
  assert.equal(db.one<{ online_ms: number }>('SELECT online_ms FROM players')!.online_ms, 75000);
  const stats = online.stats(24);
  assert.equal(stats.count, 0);
  assert.equal(stats.points[0].peak, null);
  assert.equal(Math.max(...stats.points.map((p) => p.peak ?? 0)), 1);
});

test('管理台在线统计、批量校验、强制改名和一次性重置', async (t) => {
  const adminToken = crypto.randomUUID(),
    origin = 'https://game.test';
  const app = createServer({
    file: ':memory:',
    origins: [origin],
    adminToken,
    adminId: '3',
    adminName: '管理员',
  });
  t.after(() => app.close());
  const headers = { authorization: 'Bearer ' + adminToken };
  const profile = (name: string, action: string, extra: object = {}) =>
    app.inject({
      url: '/profile',
      method: 'POST',
      headers: { origin },
      payload: { name, action, key: 'a'.repeat(64), login: true, ...extra },
    });
  const get = async (path: string) => (await app.inject({ url: '/admin/api/' + path, headers })).json();
  const change = (action: string, ids: number[], name?: string) =>
    app.inject({ method: 'POST', url: '/admin/api/players', headers, payload: { action, ids, name } });
  const first = (await profile('玩家甲', 'register')).json();
  assert.ok(first.session);
  await profile('玩家甲', 'history');
  await profile('玩家乙', 'register');
  await profile('管理员', 'register', { login: false });
  const stats = await get('stats?hours=168');
  assert.equal(stats.count, 2);
  assert.equal(stats.points.length, 168);
  assert.equal(stats.points.at(-1).peak, 2);
  const rows = (await get('players?sort=id&dir=desc&q=玩家')).players;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].name, '玩家乙');
  assert.ok(rows[0].login && rows[0].online);
  for (const ids of [
    [1, 42],
    [1, 3],
    [1, 1],
  ])
    assert.equal((await change('disable', ids)).statusCode, 400);
  assert.equal((await get('players?sort=state')).players[0].disabled, 0);
  assert.equal((await change('disable', [1, 2])).statusCode, 200);
  assert.equal((await get('stats')).count, 0);
  assert.equal((await profile('玩家甲', 'pulse', { token: first.session })).json().ok, false);
  await change('enable', [1, 2]);
  assert.equal((await change('rename', [1], '玩家乙')).statusCode, 400);
  const { code } = (await change('rename', [1], '新昵称')).json();
  assert.match(code, /^[0-9A-F]{32}$/);
  assert.equal((await profile('新昵称', 'history')).statusCode, 401);
  assert.equal((await profile('玩家甲', 'history')).statusCode, 401);
  const reset = () => profile('新昵称', 'reset', { code, key: 'b'.repeat(64) });
  assert.equal((await reset()).json().playerId, first.playerId);
  assert.equal((await reset()).statusCode, 401);
});
