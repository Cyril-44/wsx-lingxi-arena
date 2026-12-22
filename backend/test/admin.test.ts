import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from '../src/server';

const adminToken = 'test'.repeat(10);
const headers = { authorization: 'Bearer ' + adminToken };
const origin = 'https://game.test';
test('管理 API 独立验证密钥，角色和游戏来源不能代替授权', async (t) => {
  const app = createServer({ file: ':memory:', origins: [origin], adminToken });
  t.after(() => app.close());
  const page = await app.inject('/admin/');
  assert.equal(page.statusCode, 200);
  assert.ok(!page.body.includes(adminToken));
  for (const route of ['overview', 'players', 'origins', 'stats', 'incidents']) {
    const res = await app.inject({
      url: '/admin/api/' + route,
      headers: { origin, authorization: 'Bearer wrong' },
    });
    assert.equal(res.statusCode, 401);
    assert.equal(res.headers['access-control-allow-origin'], undefined);
  }
  const profile = (action: string) =>
    app.inject({
      method: 'POST',
      url: '/profile',
      headers: { origin },
      payload: { action, name: '管理测试', key: 'a'.repeat(64) },
    });
  assert.equal((await profile('register')).statusCode, 200);
  const users = await app.inject({ url: '/admin/api/players?q=测试', headers });
  assert.deepEqual(
    users.json().players.map(({ id, name, disabled }: { id: number; name: string; disabled: number }) => ({
      id,
      name,
      disabled,
    })),
    [{ id: 1, name: '管理测试', disabled: 0 }],
  );
  const change = (action: string) =>
    app.inject({ method: 'POST', url: '/admin/api/players', headers, payload: { id: 1, action } });
  assert.equal((await change('disable')).statusCode, 200);
  assert.equal((await profile('history')).statusCode, 401);
  await change('enable');
  assert.equal((await profile('history')).statusCode, 200);
  assert.match((await change('reset')).json().code, /^[0-9A-F]{32}$/);
});
test('来源变更即时生效，拒绝错误来源，可重启和恢复', async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), 'lx-admin-'));
  const open = () => createServer({ file: join(tmp, 'db.sqlite'), origins: [origin], adminToken });
  let app = open();
  t.after(async () => {
    await app.close();
    rmSync(tmp, { recursive: true, force: true });
  });
  const policy = (payload: object) =>
    app.inject({ method: 'PUT', headers, url: '/admin/api/origins', payload });
  const check = async (origin: string) =>
    (await app.inject({ method: 'OPTIONS', headers: { origin }, url: '/profile' })).statusCode;
  assert.equal((await policy({ origins: ['*'] })).statusCode, 400);
  assert.equal(await check(origin), 204);
  assert.equal((await policy({ origins: ['https://new.test/'] })).statusCode, 200);
  assert.equal(await check(origin), 403);
  assert.equal(await check('https://new.test'), 204);
  await app.close();
  app = open();
  assert.equal(await check('https://new.test'), 204);
  await policy({ reset: true });
  assert.equal(await check(origin), 204);
  assert.equal(await check('https://new.test'), 403);
});

test('禁赛阻止新入场但允许查历史，管理台可提前解除禁赛', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lx-ban-')),
    file = join(dir, 'test.sqlite');
  const app = createServer({ file, origins: [origin], adminToken });
  t.after(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const profile = (action: string) =>
    app.inject({
      method: 'POST',
      url: '/profile',
      headers: { origin },
      payload: { action, name: '测试玩家', key: 'a'.repeat(64) },
    });
  assert.equal((await profile('register')).statusCode, 200);
  const { openDatabase } = await import('../src/database');
  const db = openDatabase(file);
  db.run('UPDATE players SET banned_until=?', Date.now() + 900000);
  db.raw.close();
  assert.equal((await profile('admit')).statusCode, 403);
  assert.equal((await profile('history')).statusCode, 200);
  const unban = await app.inject({
    method: 'POST',
    url: '/admin/api/players',
    headers,
    payload: { id: 1, action: 'unban' },
  });
  assert.equal(unban.statusCode, 200);
  assert.equal((await profile('admit')).statusCode, 200);
});

test('仅管理台可见日活，账号验证成功后按账号去重', async (t) => {
  const app = createServer({ file: ':memory:', origins: [origin], adminToken });
  t.after(() => app.close());
  const overview = async () => (await app.inject({ url: '/admin/api/overview', headers })).json().today;
  const profile = (action: string, name: string) =>
    app.inject({
      method: 'POST',
      url: '/profile',
      headers: { origin },
      payload: { action, name, key: 'a'.repeat(64) },
    });
  assert.equal((await app.inject('/admin/api/overview')).statusCode, 401);
  assert.equal((await profile('history', '账号甲')).statusCode, 401);
  assert.equal(await overview(), 0);
  for (const [action, name] of [
    ['register', '账号甲'],
    ['history', '账号甲'],
    ['register', '账号乙'],
  ]) {
    const response = await profile(action, name);
    assert.equal(response.statusCode, 200);
    assert.doesNotMatch(response.body, /dailyActivity|last_active_day/);
  }
  assert.equal(await overview(), 2);
  const { days, month } = (await app.inject({ url: '/admin/api/stats', headers })).json().dailyActivity;
  assert.equal(days.length, 1);
  assert.equal(days[0].active, 2);
  assert.equal(days[0].date.slice(0, 7), month);
  assert.deepEqual(Object.keys(days[0]).sort(), ['active', 'date']);
});
