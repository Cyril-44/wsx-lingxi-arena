import type { FastifyInstance } from 'fastify';
import type { Database } from './database';
import type { TrafficSource } from './rooms/transport';

import { hour, zero, add, trafficReport, saveTraffic, type Totals, type Bucket } from './traffic-store';
function percentile(samples: number[], q: number) {
  const sorted = samples.slice().sort((a, b) => a - b);
  return sorted.length ? +sorted[Math.ceil(sorted.length * q) - 1].toFixed(3) : null;
}
export function traffic(app: FastifyInstance, db: Database) {
  const roomIds = new WeakMap<TrafficSource, string>();
  const pending = new Map<string, Bucket>(),
    seconds = new Map<number, Totals>();
  const frames: number[] = [],
    rtt: number[] = [];
  let cursor = 0,
    peak = 0;
  function count(kind: string, up: number, down: number, rx: number, tx: number, room?: TrafficSource) {
    const now = Date.now(),
      h = Math.floor(now / hour),
      s = Math.floor(now / 1000);
    if (room && !roomIds.has(room)) roomIds.set(room, crypto.randomUUID().slice(0, 12));
    const mode = room?.config.mode ?? '',
      id = room ? roomIds.get(room)! : '',
      key = [h, kind, mode, id].join('/');
    const bucket = pending.get(key) ?? { hour: h, kind, mode, room: id, ...zero() };
    const delta = { up, down, rx, tx };
    add(bucket, delta);
    pending.set(key, bucket);
    const recent = seconds.get(s) ?? zero();
    add(recent, delta);
    seconds.set(s, recent);
  }
  app.addHook('onResponse', async (req, reply) => {
    const path = req.routeOptions.url;
    const kind =
      path === '/cards'
        ? req.url.includes('manifest=1')
          ? '角色目录'
          : '角色图片'
        : path === '/profile'
          ? '账号'
          : path?.startsWith('/admin')
            ? '管理'
            : '其他';
    const length = (v: unknown) => Math.max(0, Number(v) || 0);
    count(
      'HTTP ' + kind,
      length(req.headers['content-length']),
      length(reply.raw.getHeader('content-length')),
      1,
      1,
    );
  });
  function packet(kind: string, bytes: number, up: boolean, room?: TrafficSource) {
    if (up) count(kind, bytes, 0, 1, 0, room);
    else count(kind, 0, bytes, 0, 1, room);
  }
  function flush() {
    for (const s of seconds.keys()) if (s < Date.now() / 1000 - 15) seconds.delete(s);
    if (!pending.size) return;
    saveTraffic(db, pending.values());
    pending.clear();
  }
  const timer = setInterval(() => {
    try {
      flush();
    } catch {
      console.warn('Network statistics flush failed');
    }
  }, 30000);
  timer.unref();
  function snapshot() {
    const now = Date.now();
    const second = Math.floor(now / 1000);
    const recent = zero();
    for (const [s, t] of seconds) if (s >= second - 10 && s < second) add(recent, t);
    return {
      recent,
      ...trafficReport(db, now, [...pending.values()]),
      peak,
      p95: percentile(frames, 0.95),
      p99: percentile(frames, 0.99),
      rtt: percentile(rtt, 0.5),
    };
  }
  return {
    snapshot,
    packet,
    flush,
    stop() {
      clearInterval(timer);
      flush();
    },
    frame(ms: number) {
      frames[cursor++ % 4096] = ms;
    },
    pong(ms: number) {
      rtt.push(ms);
      if (rtt.length > 256) rtt.shift();
    },
    backlog(bytes: number) {
      peak = Math.max(peak, bytes);
    },
  };
}
export type Traffic = ReturnType<typeof traffic>;
