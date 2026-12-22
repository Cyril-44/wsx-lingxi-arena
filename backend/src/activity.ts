import type { Database } from './database';

const dayMs = 86_400_000;
const beijingDay = (now: number) => Math.floor((now + 8 * 3_600_000) / dayMs);

export function recordActivity(db: Database, player: number, now = Date.now()) {
  const today = beijingDay(now);
  // 首次验证和计数由同一条 SQL 完成，重复验证不产生写入。
  db.run(
    'UPDATE players SET last_active_day=? WHERE id=? AND (last_active_day IS NULL OR last_active_day<?)',
    today,
    player,
    today,
  );
}

export function todayActivity(db: Database, now = Date.now()) {
  return (
    db.one<{ active: number }>('SELECT active FROM daily_activity WHERE day=?', beijingDay(now))?.active ?? 0
  );
}

const dateOf = (day: number) => new Date(day * dayMs).toISOString().slice(0, 10);
export function dailyActivity(db: Database, month = '', now = Date.now()) {
  const today = beijingDay(now);
  const start = db.one<{ day: number | null }>('SELECT min(day) AS day FROM daily_activity')!.day ?? today;
  const firstMonth = dateOf(start).slice(0, 7);
  const currentMonth = dateOf(today).slice(0, 7);
  if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[012])$/.test(month) || month > currentMonth)
    month = currentMonth;
  if (month < firstMonth) month = firstMonth;
  const begin = new Date(month + '-01T00:00:00Z');
  const from = Math.max(start, begin.getTime() / dayMs);
  const end = Math.min(today, begin.setUTCMonth(begin.getUTCMonth() + 1) / dayMs - 1);
  const rows = db.many<{ day: number; active: number }>(
    'SELECT day, active FROM daily_activity WHERE day BETWEEN ? AND ?',
    from,
    end,
  );
  const counts = new Map(rows.map(({ day, active }) => [day, active]));
  const days = Array.from({ length: end - from + 1 }, (_, index) => {
    const day = end - index;
    return { date: dateOf(day), active: counts.get(day) ?? 0 };
  });
  return { firstMonth, currentMonth, month, days };
}
