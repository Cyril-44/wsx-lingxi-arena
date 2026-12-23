import type { Database } from './database';
import { recordActivity } from './activity';

const hour = 3600000;
export function trackOnline(db: Database, seats: () => Set<number>) {
  const sessions = new Map<string, { id: number; until: number }>();
  db.raw.exec('CREATE TEMP TABLE connected(id INTEGER PRIMARY KEY, since INTEGER NOT NULL)');
  let current = 0;
  function sample(now = Date.now(), flush = false) {
    const active = seats();
    for (const [key, s] of sessions) {
      if (s.until <= now) sessions.delete(key);
      else active.add(s.id);
    }
    const slot = Math.floor(now / hour);
    db.raw.exec('BEGIN IMMEDIATE');
    try {
      for (const { id, since } of db.many<{ id: number; since: number }>('SELECT * FROM connected')) {
        const stays = active.delete(id);
        if (!stays || flush || now - since >= 60000) {
          db.run('UPDATE players SET online_ms=online_ms+? WHERE id=?', Math.max(0, now - since), id);
          if (stays) db.run('UPDATE connected SET since=? WHERE id=?', now, id);
          else db.run('DELETE FROM connected WHERE id=?', id);
        }
      }
      for (const id of active) db.run('INSERT INTO connected VALUES(?,?)', id, now);
      const count = db.one<{ n: number }>('SELECT count(*) n FROM connected')!.n;
      db.run(
        'INSERT INTO hourly_online VALUES(?,?) ON CONFLICT(hour) DO UPDATE SET peak=excluded.peak WHERE peak<excluded.peak',
        slot,
        count,
      );
      db.raw.exec('COMMIT');
      current = count;
      return count;
    } catch (e) {
      db.raw.exec('ROLLBACK');
      throw e;
    }
  }
  sample();
  const timer = setInterval(() => sample(), 10000);
  timer.unref();
  return {
    sample,
    count: () => current,
    login(id: number) {
      const key = crypto.randomUUID(),
        now = Date.now();
      db.run('UPDATE players SET last_login=? WHERE id=?', now, id);
      sessions.set(key, { id, until: now + 90000 });
      sample(now);
      return key;
    },
    pulse(key: string, leave: boolean) {
      const s = sessions.get(key);
      if (!s || s.until <= Date.now()) return false;
      if (leave) {
        sessions.delete(key);
        sample();
      } else {
        s.until = Date.now() + 90000;
        recordActivity(db, s.id);
      }
      return true;
    },
    revoke(...ids: number[]) {
      for (const [key, s] of sessions) if (ids.includes(s.id)) sessions.delete(key);
      sample();
    },
    stats(hours: number) {
      const count = sample();
      const start = Math.floor(Date.now() / hour) - hours + 1;
      const peaks = new Map(
        db
          .many<{ hour: number; peak: number }>('SELECT * FROM hourly_online WHERE hour>=?', start)
          .map((r) => [r.hour, r.peak]),
      );
      return {
        count,
        points: Array.from({ length: hours }, (_, i) => ({
          time: (start + i) * hour,
          peak: peaks.get(start + i) ?? null,
        })),
      };
    },
    stop() {
      clearInterval(timer);
      sample(Date.now(), true);
    },
  };
}
