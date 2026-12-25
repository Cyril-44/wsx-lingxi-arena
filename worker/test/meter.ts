// Test-only entry selected by the isolated local Wrangler runner. Never imported by src/.
import type { D1Database, D1PreparedStatement, D1Result } from '@cloudflare/workers-types';
import app from '../src/index';
import type { Env } from '../src/env';
import { playerInfo } from '../src/profile';
export { Auth, Lobby } from '../src/index';

function meter(db: D1Database) {
  const stats = { read: 0, write: 0, sql: 0 };
  function add<T>(result: D1Result<T>) {
    stats.read += result.meta.rows_read;
    stats.write += result.meta.rows_written;
    stats.sql++;
    return result;
  }
  const raw = new WeakMap<D1PreparedStatement, D1PreparedStatement>();
  function wrap(stmt: D1PreparedStatement): D1PreparedStatement {
    const proxy = new Proxy(stmt, {
      get(target, key) {
        if (key === 'bind') return (...args: unknown[]) => wrap(target.bind(...args));
        if (key === 'first')
          return async (column?: string) => {
            const row = add(await target.all()).results[0];
            return column ? (row?.[column] ?? null) : (row ?? null);
          };
        if (key === 'run' || key === 'all') return async () => add(await target[key]());
        throw Error('Unmetered statement');
      },
    });
    raw.set(proxy, stmt);
    return proxy;
  }
  const DB = new Proxy(db, {
    get(target, key) {
      if (key === 'prepare') return (sql: string) => wrap(target.prepare(sql));
      if (key === 'batch')
        return async (batch: D1PreparedStatement[]) =>
          (await target.batch(batch.map((s) => raw.get(s)!))).map(add);
      throw Error('Unmetered DB method');
    },
  });
  return { DB, stats };
}

async function fixtures(db: D1Database, games: number) {
  await db.prepare('DELETE FROM throttle').run();
  await db
    .prepare(
      `WITH RECURSIVE users(i) AS (VALUES(2) UNION ALL SELECT i+1 FROM users WHERE i<50)
    INSERT OR IGNORE INTO players(id,name,salt,verifier,created) SELECT i,'样本'||i,'-','-',1 FROM users`,
    )
    .run();
  const now = Date.now();
  for (let n = 0; n < games; n += 50) {
    await db
      .prepare(
        `WITH RECURSIVE rounds(i) AS (VALUES(?) UNION ALL SELECT i+1 FROM rounds WHERE i<?)
      INSERT OR IGNORE INTO matches(player,uuid,played,mode,arena,power,online,won,mvp,kills,deaths,assists,damage,rank,verified,team)
      SELECT id,'bench-'||i||'-'||((id-1)/10),?-i*600000,'tower',0,(i+id)%25,1,id%2,0,1,1,1,300,2-id%2,1,id%2
      FROM players,rounds`,
      )
      .bind(n + 1, Math.min(n + 50, games), now)
      .run();
  }
  await db
    .prepare(
      `INSERT OR IGNORE INTO journeys SELECT player,uuid,played,power,won,kills,mvp,0,0,0,0,20,1 FROM matches WHERE verified=1`,
    )
    .run();
  await db
    .prepare(`INSERT OR IGNORE INTO sessions(hash,player,seen) SELECT 'guest'||id,id,? FROM players WHERE id>1`)
    .bind(now)
    .run();
}

export default {
  async fetch(req: Request, env: Env) {
    const url = new URL(req.url);
    if (url.pathname === '/healthz') return app.fetch(req, env);
    if (!env.GAME_SECRET || req.headers.get('x-sample') !== env.GAME_SECRET)
      return new Response(null, { status: 403 });
    if (url.pathname === '/seed') {
      await fixtures(env.DB, Number(url.searchParams.get('n')));
      return Response.json({bytes:(await env.DB.prepare("SELECT 1").all()).meta.size_after});
    }
    if (url.pathname === '/age') {
      await env.DB.prepare('UPDATE sessions SET seen=? WHERE player=1')
        .bind(Date.now() - 30000)
        .run();
      return Response.json({ ok: true });
    }
    const { DB, stats } = meter(env.DB);
    const res =
      url.pathname === '/seat'
        ? Response.json(await playerInfo(DB, 1))
        : await app.fetch(req, { ...env, DB });
    return Response.json(
      { stats, session: res.ok && url.pathname === '/profile' ? (await res.json()).session : undefined },
      { status: res.status === 204 ? 200 : res.status },
    );
  },
};
