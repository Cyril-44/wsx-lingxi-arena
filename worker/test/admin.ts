import { rules } from '../../shared/simulation/version';
import assert from 'node:assert/strict';
import { opening } from '../../shared/festival';
import type { Settlement } from '../../shared/cloud';

export async function testAdmin(endpoint: string, admin: string, secret: string) {
  async function call(path: string, body?: object, status = 200, key = admin) {
    const r = await fetch(endpoint + path, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: 'Bearer ' + key },
      body: JSON.stringify(body),
    });
    assert.equal(r.status, status, path);
    return r.json();
  }
  const api = '/admin/api/';
  await call(api + 'players', undefined, 401, secret);
  for (const path of [
    'overview',
    'players',
    'suggestions',
    'history',
    'incidents',
    'stats',
    'network',
    'origins',
  ])
    await call(api + path);
  assert.equal((await call(api + 'overview')).serverOnline, false);
  const now = Date.now();
  const beat = {
    rules,
    uptime: 5,
    rooms: [],
    directory: [],
    incidents: [
      {
        player: 2,
        reason: '测试异常',
        minute: Math.floor(now / 60000),
        hits: 1,
        level: 1,
        banUntil: now + 50000,
      },
    ],
    traffic: {
      recent: { up: 10, down: 5, rx: 2, tx: 1 },
      peak: 0,
      p95: 1,
      p99: 2,
      rtt: 5,
      buckets: [
        {
          hour: Math.floor(now / 3600000),
          kind: 'WS 输入',
          room: 'ABCDEFGH',
          mode: 'duel',
          up: 10,
          down: 5,
          rx: 2,
          tx: 1,
        },
      ],
    },
  };
  await call('/internal/heartbeat', { ...beat, rules: rules - 1 }, 400, secret);
  await call('/internal/heartbeat', beat, 200, secret);
  assert.equal((await call(api + 'network')).total.up, 10);
  const sample = await call(api + 'network?live=1');
  assert.equal(sample.recent.up, 10);
  assert.equal('total' in sample, false);
  assert.equal('accounts' in await call(api + 'live'), false);
  await call(api + 'live', undefined, 401, secret);
  assert.equal((await call(api + 'incidents')).incidents[0].hits, 1);
  assert.ok((await call(api + 'players?q=测试账号')).players[0].until > now);
  await call(api + 'players', { id: 2, action: 'unban' });
  assert.equal((await call(api + 'players?q=测试账号')).players[0].until, 0);
  await call(api + 'players', { ids: [1, 2], action: 'disable' }, 400);
  const grant = {
    name: '测试账号',
    request: crypto.randomUUID(),
    coins: 25,
    diamonds: 4,
    reason: '本地测试',
  };
  const path = api + 'players/2/wallet';
  await call(path, grant);
  await call(path, grant);
  assert.equal((await call(path)).coins, 25);
  await call(path, { ...grant, coins: 100 }, 409);
  const uuid = crypto.randomUUID(),
    played = Date.now();
  const result: Settlement = {
    uuid,
    played,
    seconds: 90,
    mode: 'duel',
    participants: 2,
    roster: {
      room: 'ABCDEFGH',
      capacity: 2,
      source: 'quick',
      arena: 0,
      reason: null,
      members: [1, 2].map((player) => ({ player, power: player, slot: player - 1, takeover: 0 })),
    },
    rows: [1, 2].map((id) => [
      id,
      {
        uuid,
        played,
        mode: 'duel',
        power: id,
        arena: 0,
        online: 1,
        rank: id,
        won: 2 - id,
        mvp: 2 - id,
        kills: 2 - id,
        deaths: id - 1,
        assists: 0,
        damage: 500,
      },
    ]),
    details: [1, 2].map((id) => [
      id,
      { team: id, journey: { gifts: 0, dodges: 1, reversals: 1 }, feat: true, rated: true, win: id === 1 },
    ]),
    duel: { a: 1, b: 2, result: 1 },
  };
  await call('/internal/settle', result, 403);
  await call('/internal/settle', { ...result, mode: 'spy' }, 400, secret);
  await Promise.all([1, 2].map(() => call('/internal/settle', result, 200, secret)));
  if (played >= opening) {
    const wallet = await call(path);
    assert.equal(wallet.coins, 45);
    assert.equal(wallet.diamonds, 9);
  }
  const { games } = await call(api + 'history?source=quick');
  assert.equal(games.length, 1);
  assert.deepEqual(
    games[0].members.map((m: { delta: number }) => m.delta),
    [25, 0],
  );
}
