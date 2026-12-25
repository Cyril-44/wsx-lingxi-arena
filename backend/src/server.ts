import {createHash} from 'node:crypto';
import type {Card} from '../../shared/cards';
import {traffic} from './traffic';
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
}) {
  const app = Fastify({ bodyLimit: 4096 });
  const db = openDatabase(options.file);
  const meter=traffic(app,db);
  const allowed = new Set(options.origins.filter((origin) => origin && origin !== 'null'));
  const admissions = new Map<string, { playerId: number; expires: number }>();
  const live: ReturnType<typeof listenRooms> = listenRooms(
    app.server,
    allowed,
    db,meter,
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
  registerAdmin(app, accounts, live, allowed, meter, options.adminToken);
  app.addHook('preClose', async () => {online.stop();live.stop()});
  app.addHook('onClose', async () => {meter.stop();db.raw.close()});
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
  const tag=(value:string)=>createHash('sha256').update(value).digest('hex').slice(0,24);
  let manifest:{version:string;cards: (Omit<Card,'image'>&{tag:string})[];dbVersion:number}|undefined;
  app.get<{Querystring:{manifest?:string;ids?:string;version?:string}}>(routes.cards,async(req,reply)=>{
    reply.header('Cache-Control','no-store');
    const {ids,version}=req.query;
    if(req.query.manifest==='1'){
      const dbVersion=db.one<{data_version:number}>('PRAGMA data_version')!.data_version;
      if(!manifest||manifest.dbVersion!==dbVersion){
        const cards=db.many<Card>('SELECT * FROM character_cards ORDER BY p')
          .map(({image,p,alias,ability,revision})=>({p,alias,ability,revision,tag:image?tag(image):''}));
        manifest={cards,version:tag(JSON.stringify(cards)),dbVersion};
      }
      if(version===manifest.version)return reply.code(204).send();
      return {cards:manifest.cards,version:manifest.version};
    }
    if(ids!==undefined){
      if(!/^\d{1,2}(,\d{1,2}){0,24}$/.test(ids))return reply.code(400).send({error:'无效角色'});
      const slots=ids.split(',').map(Number);
      return {cards:db.many('SELECT p,image,revision FROM character_cards WHERE p IN ('+slots.map(()=>'?').join(',')+')',...slots)};
    }
    return reply.code(400).send({error:'请指定角色或目录'});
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
        if(body?.action==='publish'&&r.status===200)manifest=undefined;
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
