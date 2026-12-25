import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from '../src/server';
import { openDatabase } from '../src/database';
import { suggestionPage } from '../src/suggestions';

const adminToken = 'test'.repeat(10);
const headers = { authorization: 'Bearer ' + adminToken };
const origin = 'https://game.test';
test('管理 API 独立验证密钥，角色和游戏来源不能代替授权', async (t) => {
  const app = createServer({ file: ':memory:', origins: [origin], adminToken });
  t.after(() => app.close());
  const page = await app.inject('/admin/');
  assert.equal(page.statusCode, 200);
  assert.ok(!page.body.includes(adminToken));
  for (const route of ['overview', 'history', 'players', 'origins', 'stats', 'incidents', 'suggestions']) {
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
test('普通玩家可以提交建议，只有管理员能读取，主页和对局的来源分开显示', async (t) => {
  const app = createServer({ file: ':memory:', origins: [origin], adminToken });
  t.after(() => app.close());
  const url = '/admin/api/suggestions';
  const read = (suffix = '') => app.inject({ url: url + suffix, headers });
  assert.equal((await app.inject(url)).statusCode, 401);
  assert.deepEqual((await read()).json(), { suggestions: [], more: false });
  for (const value of ['0', '-1', '1.2', 'abc', '9007199254740992', '1&before=2'])
    assert.equal((await read('?before=' + value)).statusCode, 400);

  const account = { name: '普通玩家', key: 'a'.repeat(64) };
  const send = (action: string, extra: object = {}) =>
    app.inject({ method: 'POST', url: '/profile', headers: { origin }, payload: { ...account, action, ...extra } });
  const suggestion = { category: '其他', title: '  大厅  ', content: '  希望增加快捷键  ', mode: 'lobby', arena: -1 };
  assert.equal((await send('suggestion', { name: '未注册玩家', suggestion })).statusCode, 401);
  assert.equal((await send('register')).statusCode, 200);
  assert.equal((await send('suggestions')).statusCode, 403);
  for (const change of [{ arena: 0 }, { content: '     ' }])
    assert.equal((await send('suggestion', { suggestion: { ...suggestion, ...change } })).statusCode, 400);
  const first = (await send('suggestion', { suggestion, player: 100 })).json();
  const second = (await send('suggestion', { suggestion: { ...suggestion, mode: 'solo', arena: 0 } })).json();
  const { suggestions, more } = (await read()).json();
  assert.equal(more, false);
  assert.equal(suggestions.length, 2);
  assert.equal(suggestions[0].id, second.id);
  assert.match(suggestions[0].context, /个人乱斗.*迷宫市/);
  const older = (await read('?before=' + second.id)).json();
  assert.deepEqual(older.suggestions, [suggestions[1]]);
  assert.equal(suggestions[1].id, first.id);
  assert.equal(suggestions[1].name, account.name);
  assert.equal(suggestions[1].player, 1);
  assert.equal(suggestions[1].context, '主页面');
  assert.equal(suggestions[1].title, '大厅');
  assert.equal(suggestions[1].content, '希望增加快捷键');
  const disable = await app.inject({
    method: 'POST', url: '/admin/api/players', headers, payload: { id: 1, action: 'disable' },
  });
  assert.equal(disable.statusCode, 200);
  assert.equal((await send('suggestion', { suggestion })).statusCode, 401);
  assert.deepEqual((await read()).json().suggestions, suggestions);
});

test('加载更早的建议时，新提交不会让旧建议重复或遗漏', (t) => {
  const db = openDatabase(':memory:');
  t.after(() => db.raw.close());
  db.run("INSERT INTO players(name,salt,verifier,created) VALUES ('测试','','',0)");
  const insert = () => db.run(
    "INSERT INTO suggestions(player,category,title,content,mode,arena,created) VALUES (1,'其他','测试','这是一条建议','solo',0,0)",
  );
  for (let i = 0; i < 31; i++) insert();
  const first = suggestionPage(db);
  assert.equal(first.more, true);
  assert.equal(first.suggestions.length, 30);
  insert();
  const last = suggestionPage(db, first.suggestions.at(-1)!.id);
  assert.equal(last.more, false);
  assert.deepEqual(last.suggestions.map((item) => item.id), [1]);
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
