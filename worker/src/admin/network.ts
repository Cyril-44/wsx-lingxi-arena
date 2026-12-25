import type { Database } from './db';

export const hour = 3600000;
export type Totals = { up: number; down: number; rx: number; tx: number };
export type Bucket = Totals & { hour: number; kind: string; mode: string; room: string };

export const zero = () => ({ up: 0, down: 0, rx: 0, tx: 0 });
function add(total: Totals, delta: Totals) {
  total.up += delta.up;
  total.down += delta.down;
  total.rx += delta.rx;
  total.tx += delta.tx;
}

const sums = 'sum(up) up, sum(down) down, sum(rx) rx, sum(tx) tx';
type Named = Totals & { name: string };

const source = 'WITH samples AS (SELECT * FROM network_hour WHERE hour BETWEEN ? AND ?)';
export async function trafficReport(db: Database, now: number) {
  const current = Math.floor(now / hour);
  const day = Math.floor((current + 8) / 24) * 24 - 8;
  const date = new Date(now + 8 * hour);
  const month = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) / hour - 8;

  const hours = Array.from({ length: 24 }, (_, i) => ({ hour: current + i - 23, ...zero() }));
  const today = zero(),
    total = zero();
  const buckets = await db.many<Totals & { hour: number }>(
    source + ` SELECT hour, ${sums} FROM samples GROUP BY hour`,
    current - 23,
    current,
  );
  for (const row of buckets) {
    add(hours[row.hour - current + 23], row);
    if (row.hour >= day) add(today, row);
  }
  async function monthly(group: string, filter = '', limit = '') {
    return await db.many<Named>(
      source +
        ` SELECT ${group} AS name, ${sums} FROM samples ${filter}
      GROUP BY name ORDER BY sum(up+down) DESC, name ${limit}`,
      month,
      current,
    );
  }
  const kinds = await monthly('kind');
  for (const row of kinds) add(total, row);
  return {
    today,
    total,
    hours,
    kinds,
    modes: await monthly('mode', "WHERE room<>''"),
    rooms: await monthly("mode||' / '||room", "WHERE room<>''", 'LIMIT 50'),
    budget: (await db.one<{ mb: number }>('SELECT mb FROM network_budget')).mb,
  };
}
