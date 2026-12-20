import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {gateway} from './server.mjs';

const origin = 'https://tpbl543.github.io';
const payload={action:'register',name:'本地测试',key:'d'.repeat(64)};
async function run(t,send) {
  const server=gateway(send);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port;
  return (body=payload,path='/profile',headers={},method='POST')=>fetch(base+path,{
    method, headers:{origin,...headers},body:method==='POST'?JSON.stringify(body):undefined,
  });
}
test('只接受指定来源、接口和账号字段，不接收明文密码和目标网址',async t=>{
  let calls=0;
  const request=await run(t,()=>{calls++;});
  assert.equal((await request(payload,'/healthz',{},'GET')).status,200);
  const cors=await request(payload,'/profile',{},'OPTIONS');
  assert.equal(cors.status,204);
  assert.equal(cors.headers.get('access-control-allow-origin'),origin);
  assert.equal((await request(payload,'/profile',{origin:'https://example.com'})).status,403);
  assert.equal((await request(payload,'/admin')).status,404);
  assert.equal((await request(payload,'/profile?user=1')).status,404);
  assert.equal((await request({...payload,pass:'forbidden'})).status,400);
  assert.equal((await request({...payload,url:'https://example.com/'})).status,400);
  assert.equal((await request({...payload,action:'other'})).status,400);
  assert.equal((await request({...payload,data:'x'.repeat(5000)})).status,413);
  assert.equal(calls,0);
});
test('转发固定地址，保留注册冲突，不传站点凭据、Cookie 和上游响应头',async t=>{
  let calls=0;
  const request=await run(t,(url,opts)=>{
    calls++;
    assert.equal(url,'https://lingxi-arena-records.hardsoft-cyr-6409.chatgpt.site/profile');
    assert.equal(opts.redirect,'error');
    assert.deepEqual(Object.keys(opts.headers).sort(),['Content-Type','Origin']);
    assert.deepEqual(JSON.parse(opts.body),payload);
    return Response.json({error:'已注册'},{status:409,headers:{'set-cookie':'unused=1'}});
  });
  const r=await request(payload,'/profile',{authorization:'test',cookie:'dummy'});
  assert.equal(r.status,409);
  assert.equal(r.headers.has('set-cookie'),false);
  assert.equal(r.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(await r.json(),{error:'已注册'});
  assert.equal(calls,1);
});
test('上游异常不泄露请求内容，不重放写操作，不绕过限流',async t=>{
  let attempts=0;
  const request=await run(t,()=>{
    attempts++;
    if(attempts===1) throw Error('private diagnostic');
    return new Response('temporarily unavailable',{status:429});
  });
  const r=await request({...payload,action:'reset',code:'fake'});
  assert.equal(r.status,502);
  assert.doesNotMatch(await r.text(),/private diagnostic|fake/);
  assert.equal((await request()).status,429);
  assert.equal(attempts,2);
});

import WebSocket from './vendor/ws.cjs';
test('好友中继绑定房主与每个访客，不能伪造他人消息，断线可恢复',async t=>{
  const app=gateway(()=>assert.fail());
  app.listen(0,'127.0.0.1');
  await once(app,'listening');
  const sockets=[];
  t.after(()=>{for (const s of sockets) s.terminate(); app.close();});
  async function connect(role, token, resume) {
    const ws=new WebSocket('ws://127.0.0.1:'+app.address().port+'/rooms/v1',{origin});
    sockets.push(ws);
    await once(ws,'open');
    ws.send(JSON.stringify({role,token,code:'ABCD2345',resume}));
    return ws;
  }
  const receive=async ws=>String((await once(ws,'message'))[0]);
  const host=await connect('host','A'.repeat(32));
  assert.equal(await receive(host),'ready');
  const duplicate=await connect('host','B'.repeat(32));
  assert.equal((await once(duplicate,'close'))[0],4009);
  const joined=receive(host);
  const guest=await connect('join');
  assert.equal(await receive(guest),'ready');
  assert.equal(await joined,'1|+');
  guest.send('{"type":"pick"}');
  assert.equal(await receive(host),'1|{"type":"pick"}');
  host.send('1|{"type":"roster"}');
  assert.equal(await receive(guest),'{"type":"roster"}');
  guest.send('2|+');
  assert.equal(await receive(host),'1|-');
  const resumed=receive(host);
  const next=await connect('join',null,'C'.repeat(32));
  assert.equal(await receive(next),'ready');
  assert.equal(await resumed,'2|+'+'C'.repeat(32));
  host.close();
  assert.equal((await once(next,'close'))[0],4010);
});

import {createServer} from 'node:http';
import {relayRooms} from './rooms.mjs';
test('中继满载时拒绝新房，原对局继续，释放容量后可再次创建',async t=>{
  const app=createServer(), sockets=[];
  relayRooms(app,origin,{maxPlayers:2});
  app.listen(0,'127.0.0.1');
  await once(app,'listening');
  t.after(()=>{for(const ws of sockets) ws.terminate(); app.close();});
  async function connect(role,code) {
    const ws=new WebSocket('ws://127.0.0.1:'+app.address().port+'/rooms/v1',{origin});
    sockets.push(ws);
    await once(ws,'open');
    ws.send(JSON.stringify({role,code,token:'G'.repeat(32)}));
    return ws;
  }
  const receive=async ws=>String((await once(ws,'message'))[0]);
  const host=await connect('host','ABCD2345');
  assert.equal(await receive(host),'ready');
  const joined=receive(host);
  const guest=await connect('join','ABCD2345');
  assert.equal(await receive(guest),'ready');
  assert.equal(await joined,'1|+');
  const rejected=await connect('host','ABCD2346');
  assert.equal((await once(rejected,'close'))[0],4014);
  guest.send('{"type":"input"}');
  assert.equal(await receive(host),'1|{"type":"input"}');
  guest.close();
  assert.equal(await receive(host),'1|-');
  const next=await connect('host','ABCD2346');
  assert.equal(await receive(next),'ready');
  const presence=await connect('presence','LXPSTATA');
  assert.equal(await receive(presence),'{"count":1}');
});
