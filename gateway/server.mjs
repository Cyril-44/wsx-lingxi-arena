import {relayRooms} from './rooms.mjs';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const source = 'https://tpbl543.github.io';
const service = 'https://lingxi-arena-records.hardsoft-cyr-6409.chatgpt.site/profile';
const fields = {
  register: [], history: ['cursor'], save: ['record'], recovery: [],
  change: ['nextKey'], reset: ['code'], manage: ['cursor','id','disabled','issue'],
};
const maxBody = 4096;
const validKey = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
function validRequest(p) {
  if (!p || typeof p.action !== 'string' || !Object.hasOwn(fields,p.action)) return false;
  if (typeof p.name !== 'string' || !/^[一-鿿a-zA-Z0-9]{2,12}$/.test(p.name) || !validKey(p.key)) return false;
  if (p.action === 'change' && !validKey(p.nextKey)) return false;
  const keys = new Set(['name','key','action',...fields[p.action]]);
  return Object.keys(p).every(key => keys.has(key));
}

// 固定上游、固定路径，不接收目标地址、Cookie 或管理员站点身份。账号权限一律由原服务判断。
export function gateway(send = fetch) {
  const server = createServer({requestTimeout:15000,headersTimeout:10000}, async (req,res) => {
    const reply = (status,data) => {
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
      res.end(data === undefined ? undefined : JSON.stringify(data));
    };
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Vary','Origin');
    if (req.method === 'GET' && req.url === '/healthz') return reply(200,{ok:true,rooms:1,admission:1});
    if (req.url !== '/profile') return reply(404,{error:'路径无效'});
    if (req.headers.origin !== source) return reply(403,{error:'请从正式游戏访问'});
    res.setHeader('Access-Control-Allow-Origin',source);
    res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers','Content-Type');
    res.setHeader('Access-Control-Max-Age','3600');
    if (req.method === 'OPTIONS') return reply(204);
    if (req.method !== 'POST') return reply(405,{error:'请求方法无效'});
    if (!/^(text\/plain|application\/json)(;|$)/i.test(req.headers['content-type'] || ''))
      return reply(415,{error:'请求格式无效'});
    if (Number(req.headers['content-length']) > maxBody) return reply(413,{error:'请求过大'});
    let body;
    try {
      let bytes=0;
      const chunks=[];
      for await (const part of req) {
        bytes+=part.length;
        if (bytes>maxBody) return reply(413,{error:'请求过大'});
        chunks.push(part);
      }
      body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (!validRequest(body)) return reply(400,{error:'请检查账号信息'});
    } catch { return reply(400,{error:'无效请求'}); }
    try {
      const upstream = await send(service,{
        method:'POST',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(10000),
        headers:{Origin:req.headers.origin,'Content-Type':'text/plain;charset=UTF-8'},
        body:JSON.stringify(body),
      });
      if (upstream.status===429) return reply(429,{error:'操作频繁，请稍后重试'});
      if (upstream.status>=500 || upstream.status===408 || upstream.status>=300 && upstream.status<400 ||
          !upstream.headers.get('content-type')?.includes('application/json'))
        return reply(502,{error:'账号服务暂不可用'});
      const data=await upstream.json();
      return reply(upstream.status,data);
    } catch { return reply(502,{error:'账号服务连接中断'}); }
  });
  relayRooms(server, source);
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  gateway().listen(Number(process.env.PORT || 8080),'0.0.0.0');
