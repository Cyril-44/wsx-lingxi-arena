import { Commands } from '../../shared/lockstep/commands.ts';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import WebSocket from 'ws';
import { createServer } from '../src/server.ts';
import { rules } from '../../shared/simulation/kernel.ts';
import { numberedInput, packInput, unpackInput } from '../../shared/protocol.ts';
import { sample } from '../../shared/test/scenario.ts';
import { batchID, decodeBatch } from '../../shared/lockstep/batch.ts';
const origin = 'http://localhost:5173',
  adminToken = 'a'.repeat(48);
const app = createServer({ file: ':memory:', origins: [origin], adminToken });
const url = (await app.listen({ port: 0, host: '127.0.0.1' })).replace('http', 'ws') + '/rooms';
const peers: WebSocket[] = [],
  seq: number[] = [];
let tx = 0,
  rx = 0,
  up = 0,
  down = 0,
  active = false,
  started = 0;
const delay: number[] = [],
  last: number[] = [],
  latency: number[] = [];
const sent = new Map<number, number>();
const timeout = setTimeout(() => {
  throw Error('timeout');
}, 90000);
console.log(
  'players,seconds,upKbps,downKbps,upPps,downPps,MBh,batchGapP95ms,batchGapP99ms,cpuMsPerSecond,echoP50ms,echoP95ms',
);
try {
  for (let stage = 1; stage <= 4; stage++) {
    let code = '';
    for (let i = 0; i < 10; i++) {
      const id = peers.length;
      const account = { name: '测试' + id, key: 'c'.repeat(64) };
      const post = (action: string) =>
        app.inject({ method: 'POST', url: '/profile', headers: { origin }, payload: { ...account, action } });
      await post('register');
      const admission = (await post('admit')).json().admission;
      if (!admission) throw Error('admission');
      const ws = new WebSocket(url, { origin });
      peers.push(ws);
      seq.push(0);
      await once(ws, 'open');
      const commands = new Commands(1023);
      ws.on('message', (raw, binary) => {
        if (!binary) {
          const m = JSON.parse(raw.toString());
          if (m.type === 'error') throw Error(m.message);
          if (m.type === 'begin') started++;
        } else if (Buffer.isBuffer(raw) && raw[0] === batchID) {
          if (!id) {
            for (const change of decodeBatch(raw, 10, commands.held).steps) {
              commands.apply(change);
              const angle = change.inputs[0]?.heading;
              if (active && angle != null && sent.has(angle)) {
                latency.push(performance.now() - sent.get(angle)!);
                sent.delete(angle);
              }
            }
          }
          if (!active) return;
          down += raw.length + (raw.length < 126 ? 2 : 4);
          tx++;
          const now = performance.now();
          if (last[id]) delay.push(now - last[id]);
          last[id] = now;
        }
      });
      const send = (m: object) => ws.send(JSON.stringify({ ...m, rules }));
      send(
        i
          ? { type: 'join', code, admission }
          : { type: 'create', options: { mode: 'tower', size: 5, map: 1, level: 1 }, admission },
      );
      code = JSON.parse(String((await once(ws, 'message'))[0])).code;
      send({ type: 'pick', p: i });
      send({ type: 'lock' });
    }
    while (started < peers.length) await sleep(50);
    await sleep(300);
    active = true;
    tx = rx = up = down = 0;
    last.length = delay.length = latency.length = 0;
    sent.clear();
    const start = performance.now(),
      cpu = process.cpuUsage();
    for (let t = 0; t < 360; t++) {
      for (let i = t % 4; i < peers.length; i += 4) {
        const input = sample('fire', Math.floor(t / 4), i);
        input.keys = [];
        const payload = packInput(input);
        if (!i) sent.set(unpackInput(payload).heading!, performance.now());
        const packet = numberedInput(payload, ++seq[i]);
        peers[i].send(packet);
        up += packet.length + 6;
        rx++;
      }
      await sleep(Math.max(0, start + ((t + 1) * 1000) / 60 - performance.now()));
    }
    active = false;
    const s = (performance.now() - start) / 1000,
      c = process.cpuUsage(cpu);
    latency.sort((a, b) => a - b);
    delay.sort((a, b) => a - b);
    console.log(
      [
        peers.length,
        s,
        (up * 0.008) / s,
        (down * 0.008) / s,
        rx / s,
        tx / s,
        ((up + down) * 0.0036) / s,
        delay[Math.floor(delay.length * 0.95)],
        delay[Math.floor(delay.length * 0.99)],
        (c.user + c.system) / 1000 / s,
        latency[Math.floor(latency.length * 0.5)],
        latency[Math.floor(latency.length * 0.95)],
      ]
        .map((v) => +v.toFixed(3))
        .join(','),
    );
  }
} finally {
  clearTimeout(timeout);
  for (const p of peers) p.terminate();
  await app.close();
}
