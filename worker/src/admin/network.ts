import type { TrafficTotals } from '../../../shared/cloud';
import type { Database } from './db';

export const hour = 3600000;
export const zero = () => ({ up: 0, down: 0, rx: 0, tx: 0 });
function add(total: TrafficTotals, delta: TrafficTotals) {
  total.up += delta.up;
  total.down += delta.down;
  total.rx += delta.rx;
  total.tx += delta.tx;
}

const sums = 'sum(up) up, sum(down) down, sum(rx) rx, sum(tx) tx';
type Named = TrafficTotals & { name: string };

// Group on the first word only. "WS RTC 协商" travels through the WS tunnel.
const source = `WITH samples AS (
  SELECT *, kind GLOB 'RTC *' AS rtc FROM network_hour
  WHERE hour BETWEEN ? AND ? AND (kind GLOB 'WS *' OR kind GLOB 'RTC *')
)`;
function report(current: number) {
  return {
    today: zero(),
    total: zero(),
    hours: Array.from({ length: 24 }, (_, i) => ({ hour: current + i - 23, ...zero() })),
    kinds: [] as Named[],
    modes: [] as Named[],
    rooms: [] as Named[],
  };
}
export async function trafficReport(db: Database, now: number) {
  const current = Math.floor(now / hour);
  const day = Math.floor((current + 8) / 24) * 24 - 8;
  const date = new Date(now + 8 * hour);
  const month = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) / hour - 8;
  const paths = [report(current), report(current)];
  const buckets = await db.many<TrafficTotals & { hour: number; rtc: number }>(
    source + ` SELECT rtc, hour, ${sums} FROM samples GROUP BY rtc, hour`,
    current - 23,
    current,
  );
  for (const row of buckets) {
    const path = paths[row.rtc];
    add(path.hours[row.hour - current + 23], row);
    if (row.hour >= day) add(path.today, row);
  }
  async function monthly(key: 'kinds' | 'modes' | 'rooms', group: string) {
    const filter = key === 'kinds' ? '' : "WHERE room<>''";
    const grouped = `SELECT rtc, ${group} AS name, ${sums} FROM samples ${filter} GROUP BY rtc, name`;
    const sorted = key === 'rooms'
      ? `SELECT * FROM (
          SELECT *, row_number() OVER (PARTITION BY rtc ORDER BY up+down DESC, name) AS place
          FROM (${grouped})
        ) WHERE place <= 50 ORDER BY rtc, place`
      : grouped + ' ORDER BY sum(up+down) DESC, name';
    const rows = await db.many<Named & { rtc: number }>(source + ' ' + sorted, month, current);
    for (const { rtc, name, up, down, rx, tx } of rows)
      paths[rtc][key].push({ name, up, down, rx, tx });
  }
  await monthly('kinds', 'kind');
  await monthly('modes', 'mode');
  await monthly('rooms', "mode||' / '||room");
  for (const path of paths) for (const row of path.kinds) add(path.total, row);
  return {
    ...paths[0],
    rtc: paths[1],
    budget: (await db.one<{ mb: number }>('SELECT mb FROM network_budget')).mb,
  };
}
