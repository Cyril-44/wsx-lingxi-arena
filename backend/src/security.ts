import type { Database } from './database.ts';
export function audit(db: Database, kick: (id: number) => void) {
  const pending = new Map<string, { player: number; reason: string; hits: number }>();
  const strikes = new Map<number, number[]>();
  const minute = () => Math.floor(Date.now() / 60000);
  function flush() {
    if (!pending.size) return;
    const now = minute();
    for (const [key, { player, reason, hits }] of pending) {
      db.run(
        'INSERT INTO violations(player,reason,minute,hits) VALUES(?,?,?,?) ON CONFLICT(player,reason,minute) DO UPDATE SET hits=hits+excluded.hits',
        player,
        reason,
        now,
        hits,
      );
      pending.delete(key);
    }
  }
  function prune() {
    for (const [id, t] of strikes) if (t.at(-1)! < Date.now() - 600000) strikes.delete(id);
    db.run('DELETE FROM violations WHERE minute<?', minute() - 43200);
  }
  prune();
  const cleanup = setInterval(prune, 86400000).unref();
  const timer = setInterval(flush, 5000).unref();
  return {
    clear(player: number) {
      strikes.delete(player);
    },
    strike(player: number | undefined) {
      if (!player) return;
      const now = Date.now(),
        times = (strikes.get(player) ?? []).filter((t) => now - t < 600000);
      times.push(now);
      if (times.length < 3) {
        strikes.set(player, times);
        return;
      }
      strikes.delete(player);
      db.run('UPDATE players SET banned_until=? WHERE id=?', now + 900000, player);
      this.report(player, '自动禁赛 15 分钟');
      kick(player);
    },
    report(player: number | undefined, reason: string) {
      if (!player) return;
      const key = player + ':' + reason;
      const row = pending.get(key) ?? { player, reason, hits: 0 };
      row.hits++;
      pending.set(key, row);
    },
    recent() {
      flush();
      return db.many<{ player: number; name: string; reason: string; minute: number; hits: number }>(
        'SELECT v.*,p.name FROM violations v JOIN players p ON v.player=p.id ORDER BY minute DESC LIMIT 100',
      );
    },
    stop() {
      clearInterval(cleanup);
      clearInterval(timer);
      flush();
    },
  };
}
