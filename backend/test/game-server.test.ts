import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';
import WebSocket from 'ws';
import { createGameServer } from '../src/game/server';
import { Instance, validatePass } from '../src/game/instance';
import type { CloudPlayer, GameHeartbeat, GamePass, Launch, Settlement } from '../../shared/cloud';
import { plain } from '../../shared/festival';
import { batchID } from '../../shared/lockstep/batch';

const origin = 'http://localhost:5173';
const code = 'ABCDEFGH';
const profile = (id: number): CloudPlayer => ({
  id,
  name: '玩家' + id,
  mastery: [],
  points: 0,
  crystals: 0,
  look: plain(),
});
function launch(count: number): Launch {
  const members = Array.from({ length: count }, (_, slot) => ({
    slot,
    player: profile(slot + 1),
    ticket: crypto.randomUUID(),
  }));
  const seats = Array.from({ length: 8 }, (_, p) =>
    p < count ? { p, locked: true, name: members[p].player.name } : null,
  );
  return {
    quick: true,
    listed: false,
    matchId: crypto.randomUUID(),
    members,
    config: { mode: 'solo', size: 3, map: 0, level: 1, seats, online: true },
  };
}
async function listen(server: Server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address !== 'string');
  return 'http://127.0.0.1:' + address.port;
}
async function until(fn: () => unknown) {
  const start = performance.now();
  while (!(await fn())) {
    if (performance.now() - start > 5000) assert.fail('Timed out: ' + fn);
    await wait(10);
  }
}

test('家庭服只受理大厅预留的席位，全部到齐才启动，临时断开不能改写席位', () => {
  const plan = launch(8);
  const r = new Instance(code, plan);
  for (const { player, slot, ticket } of [...plan.members].reverse()) {
    const pass = { type: 'start', code, player, launch: plan } as const;
    assert(validatePass(pass));
    assert(!validatePass({ ...pass, player: { ...player, id: 200 } }));
    const link = { readyState: 1, bufferedAmount: 0, send() {}, close() {}, terminate() {} };
    assert.equal(r.enter(link, pass).ticket, ticket);
    assert.equal(r.started, slot === 0);
  }
  assert(r.rated);
  r.advance(performance.now() + 90);
  assert(r.tick > 0);
  const aborted = r.result()!;
  assert.equal(aborted.roster.source, 'aborted');
  assert.equal(aborted.rows.length, 0);
  assert.equal(aborted.roster.members.length, 8);
  assert(r.game);
  r.game.rank = 1;
  r.finished = performance.now();
  const result = r.result()!;
  assert.equal(result.uuid, plan.matchId);
  assert.equal(result.rows.length, 8);
  assert(result.details.every(([, d]) => d.rated));
});

test('家庭服仅开放游戏连接，真实 WebSocket 验票、重连、断开控制端继续对局、落盘重试', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lingxi-game-'));
  const outbox = join(dir, 'retry.sqlite');
  const passes = new Map<string, GamePass>();
  const beats: GameHeartbeat[] = [],
    deliveries: Settlement[] = [];
  let offline = false;
  const secret = crypto.randomUUID();
  const api = createServer(async (req, res) => {
    assert.equal(req.headers.authorization, 'Bearer ' + secret);
    assert.equal(req.method, 'POST');
    if (offline) return res.writeHead(503).end();
    let data = '';
    for await (const chunk of req) data += chunk;
    const body = JSON.parse(data);
    if (req.url === '/internal/heartbeat') {
      beats.push(body);
      res.end(JSON.stringify({ kick: [], origins: [origin] }));
    } else if (req.url === '/internal/redeem') {
      const pass = passes.get(body.ticket);
      passes.delete(body.ticket);
      if (!pass) return res.writeHead(403).end();
      res.end(JSON.stringify(pass));
    } else {
      assert.equal(req.url, '/internal/settle');
      deliveries.push(body);
      res.end('{"ok":true}');
    }
  });
  const url = await listen(api);
  let server = createGameServer({ url, secret, outbox });
  t.after(() => {
    server.close();
    api.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const game = await listen(server);
  await until(async () => (await fetch(game + '/healthz')).ok);
  assert.equal((await fetch(game + '/profile')).status, 404);
  assert.equal((await fetch(game + '/admin')).status, 404);
  const plan = launch(1);
  const { player, ticket: rosterTicket } = plan.members[0];
  async function connect(ticket: string) {
    const ws = new WebSocket(game.replace('http', 'ws') + '/rooms', { origin });
    const notices: string[] = [];
    let frames = 0;
    ws.on('message', (data, binary) => {
      if (!binary) notices.push(JSON.parse(data.toString()).type);
      else if (Buffer.isBuffer(data) && data[0] === batchID) frames++;
    });
    await once(ws, 'open');
    ws.send(JSON.stringify({ type: 'enter', ticket }));
    return { ws, notices, frames: () => frames };
  }
  const first = crypto.randomUUID();
  passes.set(first, { type: 'start', code, player, launch: plan });
  const a = await connect(first);
  await until(() => a.frames() > 0);
  assert(a.notices.includes('begin'));
  const replay = await connect(first);
  await until(() => replay.notices.includes('error'));
  const resume = crypto.randomUUID();
  passes.set(resume, { type: 'resume', ticket: rosterTicket, code, player });
  const b = await connect(resume);
  await until(() => b.frames() > 0 && a.ws.readyState === 3);
  await until(() => beats.at(-1)?.directory[0]?.code === code);
  assert(!JSON.stringify(beats).includes(rosterTicket));
  const spectatorTicket = crypto.randomUUID();
  passes.set(spectatorTicket, { type: 'join', player: profile(2), code });
  const spectator = await connect(spectatorTicket);
  await until(() => spectator.notices.includes('liveChoices'));
  spectator.ws.send('{"type":"watch"}');
  await until(() => spectator.frames() > 0);
  spectator.ws.send('{"type":"chat","text":"silent","secret":false}');
  spectator.ws.send('{"type":"takeover","slot":1}');
  const replacementTicket = crypto.randomUUID();
  passes.set(replacementTicket, { type: 'join', player: profile(3), code });
  const replacement = await connect(replacementTicket);
  await until(() => replacement.notices.includes('liveChoices'));
  replacement.ws.send('{"type":"takeover","slot":1}');
  await until(() => replacement.frames() > 0);
  assert(!b.notices.includes('chat'));
  replacement.ws.send('{"type":"leave"}');
  await once(replacement.ws, 'close');
  offline = true;
  const count = b.frames();
  await until(() => b.frames() > count + 1);
  b.ws.send('{"type":"leave"}');
  await once(b.ws, 'close');
  const stored = new DatabaseSync(outbox);
  await until(() => stored.prepare('SELECT uuid FROM outbox').get()?.uuid === plan.matchId);
  await new Promise((resolve) => server.close(resolve));
  stored.exec('UPDATE outbox SET retry=0');
  offline = false;
  server = createGameServer({ url, secret, outbox });
  await listen(server);
  await until(() => deliveries.length && !stored.prepare('SELECT uuid FROM outbox').get());
  stored.close();
  assert.equal(deliveries[0].roster.source, 'aborted');
  assert.equal(deliveries[0].uuid, plan.matchId);
  assert.deepEqual(
    deliveries[0].roster.members.map((m) => [m.player, m.takeover]),
    [
      [1, 0],
      [3, 1],
    ],
  );
});
