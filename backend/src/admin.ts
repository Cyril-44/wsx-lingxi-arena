import { dailyActivity } from './activity';
import type { FastifyInstance } from 'fastify';
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { manage, type AccountContext } from './accounts';
import type { listenRooms } from './rooms';

export function loadAdminToken() {
  const file = 'data/admin.token';
  if (process.env.ADMIN_TOKEN === undefined && !existsSync(file)) {
    mkdirSync('data', { recursive: true });
    writeFileSync(file, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
  }
  const token = (process.env.ADMIN_TOKEN ?? readFileSync(file, 'utf8')).trim();
  if (!/^[a-zA-Z0-9_.~-]{32,128}$/.test(token)) throw Error('ADMIN_TOKEN 应为 32–128 位随机字符');
  return token;
}

function origin(value: unknown) {
  if (typeof value !== 'string' || !/^https?:\/\/[^/@?#\\\s*]+\/?$/i.test(value)) return;
  try {
    return new URL(value).origin;
  } catch {
    return;
  }
}

export function registerAdmin(
  app: FastifyInstance,
  accounts: AccountContext,
  live: ReturnType<typeof listenRooms>,
  allowed: Set<string>,
  token?: string,
) {
  const { db } = accounts;
  const initial = [...allowed];
  const stored = db.one<{ origins: string }>('SELECT origins FROM origin_policy WHERE id=1');
  function replace(origins: string[]) {
    allowed.clear();
    for (const value of origins) allowed.add(value);
  }
  if (stored) replace(JSON.parse(stored.origins));
  app.get('/admin', (_, reply) => reply.redirect('/admin/'));
  app.register(
    async (panel) => {
      panel.addHook('onRequest', async (req, reply) => {
        reply.headers({
          'Cache-Control': 'no-store',
          'Content-Security-Policy':
            "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
          'Cross-Origin-Resource-Policy': 'same-origin',
        });
        if (['/admin/', '/admin/style.css', '/admin/panel.js'].includes(req.routeOptions.url ?? '')) return;
        const auth = Buffer.from(req.headers.authorization ?? '');
        const expected = Buffer.from('Bearer ' + token);
        if (!token || auth.length !== expected.length || !timingSafeEqual(auth, expected))
          return reply.code(401).send({ error: '管理密钥无效' });
      });
      panel.get('/', { prefixTrailingSlash: 'slash' }, (_, reply) =>
        reply
          .type('text/html; charset=utf-8')
          .send(readFileSync(new URL('../admin/index.html', import.meta.url))),
      );
      panel.get('/style.css', (_, reply) =>
        reply.type('text/css').send(readFileSync(new URL('../admin/style.css', import.meta.url))),
      );
      panel.get('/panel.js', (_, reply) =>
        reply.type('text/javascript').send(readFileSync(new URL('../dist/panel.js', import.meta.url))),
      );
      panel.get('/api/overview', async () => ({
        ...live.overview(),
        uptime: Math.floor(process.uptime()),
        dailyActivity: dailyActivity(db),
        accounts: db.one<{ n: number }>('SELECT count(*) n FROM players')!.n,
      }));
      panel.get<{ Querystring: { cursor?: string; q?: string } }>('/api/players', async (req, reply) => {
        const result = await manage(
          accounts,
          { cursor: Number(req.query.cursor ?? 0) },
          String(req.query.q ?? '').slice(0, 32),
        );
        return reply.code(result.status).send(result.value);
      });
      panel.post<{ Body: { id?: number; action?: string } }>('/api/players', async (req, reply) => {
        const { id, action } = req.body ?? {};
        if (!Number.isSafeInteger(id) || !id || !['kick','unban','disable', 'enable', 'reset'].includes(action ?? ''))
          return reply.code(400).send({ error: '请选择账号和操作' });
        if(action==='unban'){
          db.run('UPDATE players SET banned_until=0 WHERE id=?',id!);
          accounts.clear?.(id!);
          return {ok:true};
        }
        if(action==='kick'){
          accounts.kick?.(id!);
          return {ok:true};
        }
        const result = await manage(
          accounts,
          action === 'reset' ? { id, issue: true } : { id, disabled: action === 'disable' ? 1 : 0 },
        );
        return reply.code(result.status).send(result.value);
      });
      const policy = () => ({ origins: [...allowed], defaults: initial });
      panel.get('/api/origins', async () => policy());
      panel.put<{ Body: { origins?: unknown; reset?: boolean } }>('/api/origins', async (req, reply) => {
        if (req.body?.reset === true) {
          db.run('DELETE FROM origin_policy');
          replace(initial);
        } else {
          const values = req.body?.origins;
          if (!Array.isArray(values) || values.length > 64)
            return reply.code(400).send({ error: '最多允许 64 个来源' });
          const origins = new Set<string>();
          for (const value of values) {
            const normalized = origin(value);
            if (!normalized)
              return reply.code(400).send({ error: '每行填写一个 HTTP 或 HTTPS 来源，不含路径或通配符' });
            origins.add(normalized);
          }
          db.run(
            'INSERT INTO origin_policy VALUES(1,?) ON CONFLICT(id) DO UPDATE SET origins=excluded.origins',
            JSON.stringify([...origins]),
          );
          replace([...origins]);
        }
        return policy();
      });
    },
    { prefix: '/admin' },
  );
}
