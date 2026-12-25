import { gameHistory } from './game-history';
import type {Traffic} from './traffic';
import { modeStats } from './mode-stats';
import { suggestionPage } from './suggestions';
import { grant, ledger, type Grant } from './admin-grants';
import { listPlayers, operate, type Operation } from './admin-players';
import { dailyActivity, todayActivity } from './activity';
import type { FastifyInstance } from 'fastify';
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { type AccountContext } from './accounts';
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
  meter: Traffic,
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
      panel.get('/api/network',async()=>meter.snapshot());
      panel.post<{Body:{mb:number}}>('/api/network',async(req,reply)=>{
        const mb=req.body?.mb;
        if(!Number.isInteger(mb)||mb<1||mb>100000000)return reply.code(400).send({error:'请输入有效的月预算'});
        db.run('UPDATE network_budget SET mb=? WHERE id=1',mb);
        return meter.snapshot();
      });
      panel.get('/api/overview', async () => ({
        ...live.overview(),
        uptime: Math.floor(process.uptime()),
        today: todayActivity(db),
        accounts: db.one<{ n: number }>('SELECT count(*) n FROM players')!.n,
      }));
      panel.get<{ Querystring: { hours?: string; month?: string } }>('/api/stats', async (req) => {
        const hours = req.query.hours === '168' ? 168 : req.query.hours === '72' ? 72 : 24;
        return {
          ...accounts.online!.stats(hours),
          modes: modeStats(db, hours),
          dailyActivity: dailyActivity(db, req.query.month),
        };
      });
      panel.get<{ Querystring: Record<string,string> }>('/api/history', async req => gameHistory(db,req.query));
      panel.get('/api/incidents', async () => ({ incidents: live.incidents() }));
      panel.get<{ Querystring: { before?: string } }>('/api/suggestions', async (req, reply) => {
        const raw = req.query.before;
        if (raw === undefined) return suggestionPage(db);
        if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw)))
          return reply.code(400).send({ error: '无效的建议编号' });
        return suggestionPage(db, Number(raw));
      });
      panel.get<{ Querystring: Record<string, string> }>('/api/players', async (req) =>
        listPlayers(accounts, req.query),
      );
      panel.post<{ Body: Operation }>('/api/players', async (req, reply) => {
        const result = await operate(accounts, req.body ?? {});
        return reply.code(result.status).send(result.value);
      });
      const wallet = '/api/players/:id/wallet';
      panel.get<{ Params: { id: string }; Querystring: { before?: string } }>(wallet, async (req, reply) => {
        const result = ledger(db, req.params.id, req.query.before);
        return reply.code(result.status).send(result.value);
      });
      panel.post<{ Params: { id: string }; Body: Grant }>(wallet, async (req, reply) => {
        const result = grant(db, req.params.id, req.body);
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
