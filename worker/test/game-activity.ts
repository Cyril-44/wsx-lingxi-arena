// Run against a fresh local Wrangler instance after preparing Worker assets.
import assert from 'node:assert/strict';
import { startLocal } from './local';

const origin = 'https://example.test';
const admin = crypto.randomUUID();
const server = await startLocal({ origin, admin, deferGame: true });
const player = { name: '状态测试', key: '3'.repeat(64) };
const directory = '/admin/api/players';
async function post(body: object) {
  const reply = await fetch(server.endpoint + '/profile', {
    method: 'POST', headers: { origin }, body: JSON.stringify(body),
  });
  assert.equal(reply.status, 200);
  return reply.json();
}
async function list(path = '', key = admin, status = 200) {
  const reply = await fetch(server.endpoint + directory + path, { headers: { authorization: 'Bearer ' + key } });
  assert.equal(reply.status, status);
  if (reply.ok) assert.equal(reply.headers.get('cache-control'), 'no-store');
  return reply.json();
}
async function expectStatus(activity: string | null, online = true) {
  assert.deepEqual(await list('/live'), online ? [{ id: 1, activity }] : []);
  const { players: [row] } = await list('?sort=online&dir=desc');
  assert.equal(row.online, Number(online));
  assert.equal(row.activity, activity);
  for (const key of ['hash', 'activity_power', 'activity_revision', 'alias']) assert(!(key in row));
}
try {
  const { session: token } = await post({ ...player, action: 'register', login: true });
  const heartbeat = { action: 'pulse', token };
  async function report(revision: number, game: unknown) {
    assert.deepEqual(await post({ ...heartbeat, activity: { revision, game } }), { ok: true });
  }
  await list('/live', token, 401);
  await list('/live', server.secret, 401);
  await expectStatus(null);
  const practice = { kind: 'practice', mode: 'solo', power: 0 };
  await report(1, practice);
  await expectStatus('练习 · 个人乱斗 · 夏一跳');
  const { session: other } = await post({ ...player, action: 'history', login: true });
  await expectStatus('练习 · 个人乱斗 · 夏一跳');
  await report(2, { kind: 'competitive', mode: 'duel', power: 23 });
  await expectStatus('竞技 · 单挑 · 乌冬');
  await report(3, { kind: 'casual', mode: 'spy', power: 21, team: 'secret' });
  await report(4, { ...practice, kind: '__proto__' });
  await report(4, { ...practice, mode: 'bad' });
  await report(4, { ...practice, power: 999 });
  await expectStatus('休闲 · 卧底');
  await report(4, { kind: 'custom', mode: 'bomb', spectator: true, power: 8 });
  await expectStatus('公开自建 · 爆破 · 旁观');
  await report(5, { kind: 'rtc', mode: 'tower', power: 6 });
  await expectStatus('RTC · 推塔 · 唐不甩');
  await report(6, null);
  await report(5, practice);
  await post(heartbeat);
  await expectStatus(null);
  await report(7, {kind:'private',mode:'tower',power:6});
  await expectStatus('私房 · 推塔 · 唐不甩');
  await post({ ...heartbeat, leave: true });
  assert.deepEqual(await post(heartbeat), { ok: false });
  await expectStatus(null);
  await post({ action: 'pulse', token: other, leave: true });
  await expectStatus(null, false);
  console.log('Wrangler login activity, admin visibility, ordering and logout OK');
} finally {
  await server.stop();
}
