import type { Database } from './database';

const dayMs = 86_400_000;
const beijingDay = (now: number) => Math.floor((now + 8 * 3_600_000) / dayMs);

export function recordActivity(db: Database, player: number, now = Date.now()) {
  const today = beijingDay(now);
  // 首次验证和计数由同一条 SQL 完成，重复验证不产生写入。
  db.run(
    'UPDATE players SET last_active_day=? WHERE id=? AND (last_active_day IS NULL OR last_active_day<?)',
    today, player, today,
  );
}

export function dailyActivity(db: Database, now = Date.now()) {
  const today = beijingDay(now);
  const start = db.one<{ day: number }>('SELECT min(day) AS day FROM daily_activity')!.day;
  const rows = db.many<{ day: number; active: number }>(
    'SELECT day, active FROM daily_activity WHERE day BETWEEN ? AND ?', today - 6, today,
  );
  const counts = new Map(rows.map(({ day, active }) => [day, active]));
  return Array.from({ length: 7 }, (_, index) => {
    const day = today - index;
    return {
      date: new Date(day * dayMs).toISOString().slice(0, 10),
      active: day < start ? null : counts.get(day) ?? 0,
    };
  });
}
