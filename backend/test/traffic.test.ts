import { hour, saveTraffic, trafficReport, type Bucket } from '../src/traffic-store.ts';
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


test('北京时间跨月，合并未落库用量后再取房间前 50', () => {
  const db = openDatabase(':memory:');
  try {
    const now = Date.parse('2026-03-31T16:15:00Z'),
      h = Math.floor(now / hour);
    const bucket = (room: string, up: number, time = h): Bucket => ({
      room,
      kind: 'WS 输入',
      hour: time,
      mode: 'solo',
      up,
      down: 0,
      rx: 1,
      tx: 0,
    });
    const rows = Array.from({ length: 51 }, (_, i) => bucket(String(i), i + 1));
    saveTraffic(db, [...rows, bucket('yesterday', 234, h - 1)]);
    const pending = bucket('0', 999);
    const result = trafficReport(db, now, [pending]);
    assert.equal(result.hours[22].up, 234);
    assert.equal(result.total.up, 1326 + 999);
    assert.deepEqual(result.today, result.total);
    assert.equal(result.rooms.length, 50);
    assert.equal(result.rooms[0].up, 1000);
    assert.equal(result.modes[0].rx, 52);
    saveTraffic(db, [pending]);
    assert.deepEqual(trafficReport(db, now, []), result);
  } finally {
    db.raw.close();
  }
});
