import type { Database } from './database';

export const hour = 3600000;
export type Totals = { up: number; down: number; rx: number; tx: number };
export type Bucket = Totals & { hour: number; kind: string; mode: string; room: string };

export const zero = () => ({ up: 0, down: 0, rx: 0, tx: 0 });
export function add(total: Totals, delta: Totals) {
  total.up += delta.up;
  total.down += delta.down;
  total.rx += delta.rx;
  total.tx += delta.tx;
}

export function saveTraffic(db: Database, buckets: Iterable<Bucket>) {
  db.raw.exec('BEGIN IMMEDIATE');
  try {
    const sql = db.raw.prepare(`INSERT INTO network_hour(hour,kind,mode,room,up,down,rx,tx) VALUES(?,?,?,?,?,?,?,?)
       ON CONFLICT DO UPDATE SET up=up+excluded.up,down=down+excluded.down,rx=rx+excluded.rx,tx=tx+excluded.tx`);
    for (const b of buckets) sql.run(b.hour, b.kind, b.mode, b.room, b.up, b.down, b.rx, b.tx);
    db.raw.exec('COMMIT');
  } catch (e) {
    db.raw.exec('ROLLBACK');
    throw e;
  }
}

// A dashboard refresh must not force a write. Include unflushed buckets *before*
// grouping, especially when an active room moves into the monthly top 50.
const source = `WITH samples AS (
  SELECT hour, kind, mode, room, up, down, rx, tx FROM network_hour WHERE hour BETWEEN ? AND ?
  UNION ALL
  SELECT value->>'hour',value->>'kind',value->>'mode',value->>'room',
         value->>'up',value->>'down',value->>'rx',value->>'tx'
    FROM json_each(?) WHERE value->>'hour' BETWEEN ? AND ?
)`;
const sums = 'sum(up) up, sum(down) down, sum(rx) rx, sum(tx) tx';
type Named = Totals & { name: string };

export function trafficReport(db: Database, now: number, pending: Bucket[]) {
  const current = Math.floor(now / hour);
  const day = Math.floor((current + 8) / 24) * 24 - 8;
  const date = new Date(now + 8 * hour);
  const month = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) / hour - 8;
  const changes = JSON.stringify(pending);
  const hours = Array.from({ length: 24 }, (_, i) => ({ hour: current + i - 23, ...zero() }));
  const today = zero(),
    total = zero();
  const buckets = db.many<Totals & { hour: number }>(
    source + ` SELECT hour, ${sums} FROM samples GROUP BY hour`,
    current - 23,
    current,
    changes,
    current - 23,
    current,
  );
  for (const row of buckets) {
    add(hours[row.hour - current + 23], row);
    if (row.hour >= day) add(today, row);
  }
  function monthly(group: string, filter = '', limit = '') {
    return db.many<Named>(
      source +
        ` SELECT ${group} AS name, ${sums} FROM samples ${filter}
      GROUP BY name ORDER BY sum(up+down) DESC, name ${limit}`,
      month,
      current,
      changes,
      month,
      current,
    );
  }
  const kinds = monthly('kind');
  for (const row of kinds) add(total, row);
  return {
    today,
    total,
    hours,
    kinds,
    modes: monthly('mode', "WHERE room<>''"),
    rooms: monthly("mode||' / '||room", "WHERE room<>''", 'LIMIT 50'),
    budget: db.one<{ mb: number }>('SELECT mb FROM network_budget')!.mb,
  };
}
