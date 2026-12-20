import Fastify from 'fastify';
import { openDatabase } from './database';
import { profile } from './accounts';
import { listenRooms } from './rooms';
export function createServer(options: { file: string; origins: string[]; adminId?: string; adminName?: string }) {
  const app = Fastify({ bodyLimit: 4096 });
  const db = openDatabase(options.file);
  const allowed = new Set(options.origins.filter((origin) => origin && origin !== 'null'));
  const stop = listenRooms(app.server, allowed);
  app.addHook('preClose', async () => stop());
  app.addHook('onClose', async () => db.raw.close());
  app.get('/healthz', async () => ({ ok: true }));
  app.addHook('onRequest', async (req, reply) => {
    if (req.routeOptions.url !== '/profile') return;
    const origin = req.headers.origin;
    if (!origin || !allowed.has(origin)) return reply.code(403).send({ error: '请从游戏主页重新打开后登录。' });
    reply.headers({
      'Access-Control-Allow-Origin': origin,
      Vary: 'Origin',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
  });
  app.options('/profile', async (_, reply) => reply.code(204).send());
  app.post<{ Body: Parameters<typeof profile>[1] }>('/profile', async (req, reply) => {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return reply.code(400).send({ error: '格式错误' });
      }
    }
    const r = await profile(
      { DB: db, ADMIN_PLAYER_ID: options.adminId, ADMIN_PLAYER_NAME: options.adminName },
      body,
      req.ip,
    );
    return reply.code(r.status).send(r.value);
  });
  return app;
}
