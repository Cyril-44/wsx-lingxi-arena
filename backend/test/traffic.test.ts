import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.ts';
import { openDatabase } from '../src/database.ts';
import { traffic } from '../src/traffic.ts';
import Fastify from 'fastify';
import WebSocket from 'ws';
import { once } from 'node:events';
test('网络统计鉴权、双向计量、预算与敏感信息隔离', async (t) => {
  const origin = 'http://localhost:5173',
    adminToken = 'x'.repeat(40);
  const app = createServer({ file: ':memory:', origins: [origin], adminToken });
  const url = (await app.listen({ host: '127.0.0.1', port: 0 })).replace('http', 'ws') + '/rooms';
  t.after(() => app.close());
  const route = '/admin/api/network',
    headers = { authorization: 'Bearer ' + adminToken };
  assert.equal((await app.inject(route)).statusCode, 401);
  const ws = new WebSocket(url, { origin });
  await once(ws, 'open');
  const msg = JSON.stringify({ type: 'directory', extra: 'PRIVATE' });
  ws.send(msg);
  const [data] = await once(ws, 'message');
  ws.close();
  const response = await app.inject({ method: 'POST', url: route, headers, payload: { mb: 900 } });
  const result = response.json();
  assert.equal(result.budget, 900);
  assert.equal(result.total.rx, 2);
  const dir = result.kinds.find((v: { name: string }) => v.name === 'WS 房间列表');
  assert.equal(dir.up, Buffer.byteLength(msg));
  assert.equal(dir.down, data.length);
  assert.ok(!response.body.includes('PRIVATE') && !response.body.includes(adminToken));
  assert.equal(
    (await app.inject({ method: 'POST', url: route, headers, payload: { mb: -1 } })).statusCode,
    400,
  );
});
test('小时聚合落库后不重复累加', async () => {
  const db = openDatabase(':memory:'),
    app = Fastify();
  const meter = traffic(app, db);
  try {
    app.get('/x', async () => 'abc');
    for (let i = 1; i <= 2; i++) {
      await app.inject('/x');
      assert.equal(meter.snapshot().today.down, i * 3);
      meter.flush();
      meter.flush();
      assert.equal(meter.snapshot().total.down, i * 3);
    }
  } finally {
    meter.stop();
    await app.close();
    db.raw.close();
  }
});
