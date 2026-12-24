import { trackOnline } from './online';
import { routes } from '../../shared/routes.ts';
import { registerAdmin } from './admin';
import Fastify from 'fastify';
import { openDatabase } from './database';
import { profile } from './accounts';
import { listenRooms } from './rooms';
export function createServer(options: {
  file: string;
  origins: string[];
  adminId?: string;
  adminName?: string;
  adminToken?: string;
  pressure?: import('./pressure').Pressure;
}) {
  const app = Fastify({ bodyLimit: 4096 });
  const db = openDatabase(options.file);
  const allowed = new Set(options.origins.filter((origin) => origin && origin !== 'null'));
  const admissions = new Map<string, { playerId: number; expires: number }>();
  const live: ReturnType<typeof listenRooms> = listenRooms(
    app.server,
    allowed,
    db,
    (id) => {
      for (const [token, pass] of admissions) if (pass.playerId === id) admissions.delete(token);
    },
    (token) => {
      const pass = admissions.get(token);
      admissions.delete(token);
      if (!pass || pass.expires <= Date.now()) return;
      return db.one<{ id: number }>(
        'SELECT id FROM players WHERE id=? AND disabled=0 AND banned_until<=?',
        pass.playerId,
        Date.now(),
      )?.id;
    },
    () => online.count(),
    options.pressure,
  );
  const online = trackOnline(db, live.connectedIds);
  const accounts = {
    invites: live.invites,
    online,
    db,
    kick: live.kick,
    clear: live.clear,
    adminId: options.adminId,
    adminName: options.adminName,
  };
  registerAdmin(app, accounts, live, allowed, options.adminToken);
  app.addHook('preClose', async () => {online.stop();live.stop()});
  app.addHook('onClose', async () => db.raw.close());
  app.get('/healthz', async () => ({ ok: true }));
  app.addHook('onRequest', async (req, reply) => {
    if (req.routeOptions.url !== routes.profile && req.routeOptions.url !== routes.cards) return;
    if (req.method === 'GET' && !req.headers.origin) return;
    const origin = req.headers.origin;
    if (!origin || !allowed.has(origin)) return reply.code(403).send({ error: '请从游戏主页面重新打开后登录。' });
    reply.headers({
      'Access-Control-Allow-Origin': origin,
      Vary: 'Origin',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
  });
  app.get<{ Querystring: { since?: string } }>(routes.cards, async (req, reply) => {
    const since = Number(req.query.since || 0);
    if (!Number.isSafeInteger(since) || since < 0) return reply.code(400).send({ error: '无效版本' });
    const cards = db.many(
      'SELECT p,alias,ability,image,revision FROM character_cards WHERE revision>? ORDER BY revision',
      since,
    );
    return reply.header('Cache-Control', 'no-store').send({ cards });
  });
  for (const path of [routes.profile, routes.cards]) {
    app.options(path, async (_, reply) => reply.code(204).send());
    app.post<{ Body: Parameters<typeof profile>[1] }>(
      path,
      { bodyLimit: path === routes.cards ? 222000 : 8192 },
      async (req, reply) => {
        let body = req.body;
        if (typeof body === 'string') {
          try {
            body = JSON.parse(body);
          } catch {
            return reply.code(400).send({ error: '格式错误' });
          }
        }
        if ((path === routes.cards) !== (body?.action === 'publish'))
          return reply.code(400).send({ error: '无效请求' });
        if(body?.action==='pulse')return {ok:online.pulse(body.token??"",body.leave===true)};
        const r = await profile(accounts, body, req.ip);
        if (
          body?.action === 'admit' &&
          r.status === 200 &&
          'playerId' in r.value &&
          typeof r.value.playerId === 'number'
        ) {
          const now = Date.now();
          for (const [key, pass] of admissions) if (pass.expires <= now) admissions.delete(key);
          if (admissions.size >= 2048) return reply.code(429).send({ error: '请稍后重试' });
          const admission = crypto.randomUUID();
          admissions.set(admission, { playerId: r.value.playerId, expires: now + 30000 });
          return reply.send({ admission });
        }
        return reply.code(r.status).send(r.value);
      },
    );
  }
  return app;
}
