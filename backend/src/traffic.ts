import type { FastifyInstance } from 'fastify';
import type WebSocket from 'ws';
import type { Database } from './database';
import { batchID } from '../../shared/lockstep/batch.ts';

const hour = 3600000;
type Totals = { up: number; down: number; rx: number; tx: number };
type Bucket = Totals & { hour: number; kind: string; mode: string; room: string };
type Source = { config: { mode: string }; trafficId: string };
const zero = () => ({ up: 0, down: 0, rx: 0, tx: 0 });
function add(total: Totals, delta: Totals) {
  total.up += delta.up;
  total.down += delta.down;
  total.rx += delta.rx;
  total.tx += delta.tx;
}
function percentile(samples: number[], q: number) {
  const sorted = samples.slice().sort((a, b) => a - b);
  return sorted.length ? +sorted[Math.ceil(sorted.length * q) - 1].toFixed(3) : null;
}
function classify(data: Uint8Array | string, up: boolean) {
  if (typeof data !== 'string')
    return data.length === 1 ? 'WS 心跳' : up ? 'WS 输入' : data[0] === batchID ? 'WS 广播' : 'WS 启动与恢复';
  const type = /"type"\s*:\s*"([a-zA-Z]+)"/.exec(data.slice(0, 100))?.[1];
  switch (type) {
    case 'directory':
    case 'directoryDelta':
      return 'WS 房间列表';
    case 'ping':
    case 'pong':
      return 'WS 心跳';
    case 'resume':
    case 'resync':
      return 'WS 启动与恢复';
    case 'presence':
    case 'count':
      return 'WS 在线';
    default:
      return 'WS 房间控制';
  }
}
export function traffic(app: FastifyInstance, db: Database) {
  const pending = new Map<string, Bucket>(),
    seconds = new Map<number, Totals>();
  const frames: number[] = [],
    rtt: number[] = [];
  let cursor = 0,
    peak = 0;
  function count(kind: string, up: number, down: number, rx: number, tx: number, room?: Source) {
    const now = Date.now(),
      h = Math.floor(now / hour),
      s = Math.floor(now / 1000);
    const mode = room?.config.mode ?? '',
      id = room?.trafficId ?? '',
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
  function observe(ws: WebSocket, source: () => Source | undefined) {
    // One accounting point per connection, including replies sent by shared room code.
    const send = ws.send.bind(ws);
    ws.send = ((data: string | Uint8Array, ...args: unknown[]) => {
      Reflect.apply(send, ws, [data, ...args]);
      count(classify(data, false), 0, Buffer.byteLength(data), 0, 1, source());
      peak = Math.max(peak, ws.bufferedAmount);
    }) as WebSocket['send'];
    ws.on('message', (data, binary) => {
      if (Buffer.isBuffer(data))
        count(classify(binary ? data : data.toString(), true), data.length, 0, 1, 0, source());
    });
  }
  function flush() {
    for (const s of seconds.keys()) if (s < Date.now() / 1000 - 15) seconds.delete(s);
    if (!pending.size) return;
    db.raw.exec('BEGIN IMMEDIATE');
    try {
      const sql = db.raw.prepare(`INSERT INTO network_hour VALUES(?,?,?,?,?,?,?,?)
       ON CONFLICT DO UPDATE SET up=up+excluded.up,down=down+excluded.down,rx=rx+excluded.rx,tx=tx+excluded.tx`);
      for (const b of pending.values()) sql.run(b.hour, b.kind, b.mode, b.room, b.up, b.down, b.rx, b.tx);
      db.raw.exec('COMMIT');
      pending.clear();
    } catch (e) {
      db.raw.exec('ROLLBACK');
      throw e;
    }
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
    const now = Date.now(),
      h = Math.floor(now / hour),
      day = Math.floor((h + 8) / 24) * 24 - 8;
    const date = new Date(now + 8 * hour);
    const month = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) / hour - 8;
    const rows = db.many<Bucket>(
      'SELECT * FROM network_hour WHERE hour BETWEEN ? AND ?',
      Math.min(month, h - 23),
      h,
    );
    const today = zero(),
      total = zero(),
      recent = zero();
    const hours = Array.from({ length: 24 }, (_, i) => ({ hour: h + i - 23, ...zero() }));
    const kinds = new Map<string, Totals>(),
      modes = new Map<string, Totals>(),
      rooms = new Map<string, Totals>();
    for (const [s, t] of seconds)
      if (s >= Math.floor(now / 1000) - 10 && s < Math.floor(now / 1000)) add(recent, t);
    for (const b of [...rows, ...pending.values()]) {
      if (b.hour >= day) add(today, b);
      if (hours[b.hour - h + 23]) add(hours[b.hour - h + 23], b);
      if (b.hour < month) continue;
      add(total, b);
      function group(map: Map<string, Totals>, name: string) {
        const t = map.get(name) ?? zero();
        add(t, b);
        map.set(name, t);
      }
      group(kinds, b.kind);
      if (b.room) {
        group(modes, b.mode);
        group(rooms, b.mode + ' / ' + b.room);
      }
    }
    const rank = (map: Map<string, Totals>) =>
      Array.from(map, ([name, t]) => ({ name, ...t })).sort((a, b) => b.up + b.down - a.up - a.down);
    return {
      recent,
      today,
      total,
      hours,
      kinds: rank(kinds),
      modes: rank(modes),
      rooms: rank(rooms).slice(0, 50),
      budget: db.one<{ mb: number }>('SELECT mb FROM network_budget')!.mb,
      peak,
      p95: percentile(frames, 0.95),
      p99: percentile(frames, 0.99),
      rtt: percentile(rtt, 0.5),
    };
  }
  return {
    snapshot,
    observe,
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
