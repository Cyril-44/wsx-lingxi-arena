import {Receiver} from '../../shared/lockstep/receiver.ts';
import {rules} from '../../shared/simulation/kernel.ts';
import {batchID,startID} from '../../shared/lockstep/batch.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import WebSocket from 'ws';
import { createServer } from '../src/server';
import { Room } from '../src/rooms';
import {
  packInput, numberedInput, readInput,
  unpackInput,
  chatText,
  type Frame,
  type Input,
  type Mode,
  type Notice,
} from '../../shared/protocol.ts';
import { visibleFrame } from '../src/visibility';
import { fighterFields } from '../../shared/snapshot.ts';
const origin = 'http://localhost:5173';
const options = { mode: 'solo' as const, size: 3, level: 1, map: 0 };
const input: Input = {
  mx: 1,
  my: 0,
  attack: false,
  sprint: true,
  interact: false,
  aim: { x: 100, y: -20.25 },
  keys: [],
  casts: {},
};

test('键盘移动带瞄准占 5 字节，动作去重，单独携带瞄准点', () => {
  const bytes = packInput(input);
  assert.equal(bytes.length, 5);
  assert.deepEqual(unpackInput(bytes), input);
  const msg = unpackInput(packInput({ ...input, keys: ['q', 'q', 'buy999', 'trick5'], casts: { q: input.aim } }));
  assert.deepEqual(msg.keys, ['q', 'trick5']);
  assert.deepEqual(msg.casts.q, input.aim);
});
test('九种键盘方向和触屏摇杆按需携带坐标与动作', () => {
  for (const mx of [-1, 0, 1]) for (const my of [-1, 0, 1]) {
    const value = { ...input, mx, my, aim: null, attack: true, interact: true };
    const bytes = packInput(value);
    assert.equal(bytes.length, 1);
    assert.deepEqual(unpackInput(bytes), value);
  }
  const stick = { ...input, mx: -45/127, my: 31/127 };
  assert.equal(packInput(stick).length, 7);
  assert.equal(packInput({ ...stick, aim:null }).length, 3);
  const mixed = { ...stick, keys: [' ', 'e', 'ready'], casts: { ' ': null, e: { x: -4400, y: 0 }, ready: null } };
  const data = packInput(mixed);
  assert.equal(data.length, 14);
  assert.deepEqual(unpackInput(Buffer.concat([Buffer.of(0), data]).subarray(1)), mixed);
});
test('拒绝残缺输入、未定义操作码与超长消息', () => {
  for (const packet of [[], [0xf0], [0x90, 128, 1], [0x90, 1], [8, 0, 0], [0, 128, 1], [0, 127], [0, 0, 0], [8, 127, 255, 0, 0]]) {
    assert.throws(() => unpackInput(Uint8Array.from(packet)));
  }
  assert.throws(() => unpackInput(Uint8Array.of(1, 0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 0)));
  assert.equal(chatText('x'.repeat(81)), '');
  assert.equal(chatText(' 一\n二 '), '一 二');
});
function fake() {
  const sent: (Uint8Array | string)[] = [];
  const socket = { readyState: 1, bufferedAmount: 0, close() {}, send: (v: Uint8Array | string) => sent.push(v) };
  return { sent, socket, ws: socket as unknown as WebSocket };
}
function game(mode: Mode) {
  const r = new Room('ABCDEFGH', { ...options, mode, size: mode === 'duel' ? 2 : 5 }, false);
  const a = fake(),
    b = fake();
  const first = r.join(a.ws),
    second = r.join(b.ws);
  r.command(first, { type: 'pick', p: 0 }, 0);
  r.command(second, { type: 'pick', p: 1 }, 0);
  r.launch();
  return { r, a, b, first, second };
}
test('常驻服按动作注册表区分购物、模式专属和普通操作',()=>{
  const {r,first}=game('tower');
  const send=()=>r.acceptInput(first,{...input,keys:['ready','buy1','deal1','q','vote0','trick2']},performance.now());
  r.clock=10;
  send();
  assert.deepEqual(first.input?.keys,['ready','buy1']);
  r.clock=0;
  first.stamp=-Infinity;
  send();
  assert.deepEqual(first.input?.keys,['q']);
});
for (const mode of ['tower', 'bomb', 'solo', 'spy', 'freight', 'duel'] as const) {
  test(mode + ' 双连接独立基准，拥塞后按序恢复并逐批对照服务端', () => {
    const { r, a, b } = game(mode);
    const clients = [a, b].map(({ sent }, slot) => {
      const dec = new Receiver();
      assert.deepEqual(dec.decode(sent.at(-1) as Uint8Array), visibleFrame(r.game!, r.clock, slot));
      return dec;
    });
    for (let i = 1; i <= 60; i++) {
      a.sent.length = b.sent.length = 0;
      b.socket.bufferedAmount = i % 4 ? 0 : 20000;
      r.advance(r.next + 51);
      for (const [slot, c] of [a, b].entries()) {
        if (c.socket.bufferedAmount) {
          assert.equal(c.sent.length, 0);
          continue;
        }
        let frame: Frame|undefined;
        for(const packet of c.sent) frame=clients[slot].decode(packet as Uint8Array);
        assert.deepEqual(frame, visibleFrame(r.game!, r.clock, slot));
      }
    }
  });
}
test('锁定后不能换角，加入打断倒计时，超时者移除后重新计时', () => {
  const r = new Room('ABCDEFGH', options, true);
  const a = r.join(fake().ws, 1);
  const now = performance.now();
  r.command(a, {type:'lock'},now);
  assert.equal(r.deadline,now+5000);
  r.command(a,{type:'pick',p:2},now+1);
  assert.equal(r.config.seats[0]?.p,1);
  const b = r.join(fake().ws,1);
  assert.equal(r.deadline,0);
  r.command(b,{type:'lock'},now+2);
  assert.equal(r.deadline,0);
  r.advance(b.lockUntil-1);
  assert.equal(r.members.size,2);
  r.advance(b.lockUntil);
  assert.equal(r.members.size,1);
  assert.ok(!r.started);
  r.advance(r.deadline);
  assert.ok(r.started);
});

for (const mode of ['solo', 'duel', 'bomb', 'tower', 'spy', 'freight'] as const) {
  test(mode + ' 锁定后开战，手动接管 AI，保留进度并按本人视野返房', () => {
    const r = new Room('ABCDEFGH', { ...options, level: 3, mode, size: mode === 'duel' ? 2 : 5 }, true);
    const host = r.admit(fake().ws, 1, 0);
    r.command(host,{type:"lock"},performance.now());
    r.advance(r.deadline - 1);
    assert.equal(!!r.game, false);
    r.advance(r.deadline);
    const battle = r.game!;
    assert.equal(r.config.level, 1);
    assert.equal(battle.fighters.filter(f => f.human).length, 1);
    const ai = battle.fighters[1];
    const hp = ai.hp;
    assert.equal(r.replacement(0), undefined);
    assert.equal(r.replacement(ai.p), ai);
    ai.dead = true;
    assert.equal(r.replacement(ai.p), undefined);
    ai.dead = false;
    const client = fake();
    const newcomer = r.admit(client.ws, 2, undefined, undefined, ai.id);
    assert.equal(newcomer.slot, ai.id);
    assert.equal(ai.hp, hp);
    assert.equal(ai.human, true);
    assert.equal(r.players.get(ai.id), 2);
    const begin = JSON.parse(String(client.sent[0]));
    assert.equal(begin.type, 'begin');
    assert.equal(begin.ticket, newcomer.ticket);
    assert.equal(begin.config.seats[1].p, ai.p);
    const decoder = new Receiver();
    r.advance(r.next+(3-r.tick%4)*1000/60+0.01);
    let view:Frame|undefined;
    for(const packet of client.sent.slice(1)) view=decoder.decode(packet as Uint8Array);
    assert.deepEqual(view,visibleFrame(battle,r.clock,ai.id));
    r.drop(newcomer, false);
    assert.equal(r.replacement(ai.p), undefined);
    const back = fake();
    r.resume(back.ws, newcomer.ticket, 2);
    assert.equal((back.sent[1] as Uint8Array)[0], startID);
    r.drop(host, true);
    assert.equal(r.replacement(0), undefined);
    r.finished = 1;
    assert.equal(r.replacement(ai.p), undefined);
  });
}

test('选人冲突、非房主开战、交换阵营和房主转移', () => {
  const r = new Room('ABCDEFGH', { ...options, mode: 'tower' }, false);
  const a = r.join(fake().ws),
    b = r.join(fake().ws);
  r.command(a, { type: 'pick', p: 1 }, 0);
  r.command(b, { type: 'pick', p: 1 }, 0);
  assert.equal(r.config.seats[1]?.p, null);
  r.command(b, { type: 'pick', p: 2 }, 0);
  r.command(b, { type: 'swap' }, 0);
  assert.equal(b.slot, 2);
  r.command(b, { type: 'lock' }, 0);
  assert.ok(!r.game);
  r.drop(a, true);
  assert.equal(b.slot, 0);
  assert.equal(r.config.seats[0]?.p, 2);
});
test('卧底密聊仅发送给存活卧底，按连接限频', () => {
  const { r, a, b, first, second } = game('spy');
  r.game!.secret!.spies = [0];
  a.sent.length = b.sent.length = 0;
  const m = { type: 'chat' as const, text: '仅卧底', secret: true };
  r.command(first, m, 0);
  r.command(first, m, 1);
  r.command(second, m, 900);
  r.game!.fighters[0].dead = true;
  r.command(first, { ...m, secret: false }, 1200);
  assert.equal(a.sent.length, 1);
  assert.equal(b.sent.length, 0);
});
test('实际 WebSocket 建房、同步、重发、建房者离开、席位重连和在线统计', { timeout: 20000 }, async (t) => {
  const adminToken='test'.repeat(10);
  const app = createServer({ file: ':memory:', origins: [origin],adminToken });
  const url = (await app.listen({ port: 0, host: '127.0.0.1' })).replace('http', 'ws') + '/rooms';
  t.after(async () => {
    await app.close();
  });
  const invalid = new WebSocket(url + '/extra', { origin });
  await once(invalid, 'error');
  assert.notEqual(invalid.readyState, WebSocket.OPEN);
  async function client() {
    const ws = new WebSocket(url, { origin });
    const queue: (Notice | Buffer)[] = [];
    ws.on('message', (v, binary) => queue.push(binary ? v : JSON.parse(v.toString())));
    await once(ws, 'open');
    async function next() {
      if (!queue.length) await once(ws, 'message');
      return queue.shift()!;
    }
    async function wait<T extends Notice['type']>(type: T) {
      for (;;) {
        const m = await next();
        if (!Buffer.isBuffer(m) && m.type === type) return m as Extract<Notice, { type: T }>;
      }
    }
    async function packet(op: number) {
      for (;;) {
        const m = await next();
        if (Buffer.isBuffer(m) && m[0] === op) return m;
      }
    }
    return { ws, wait, packet, send: (v: object) => ws.send(JSON.stringify({...v,rules})) };
  }
  const a = await client(),
    b = await client(),
    presence = await client();
  presence.send({ type: 'presence' });
  assert.equal((await presence.wait('count')).count, 1);
  const guest = await client();
  guest.send({ type: 'create', options });
  assert.match((await guest.wait('error')).message, /登录/);
  async function admit(name: string, create = true) {
    const account = { name, key: 'c'.repeat(64) };
    const post = (action: string) => app.inject({ method: 'POST', url: '/profile', headers: { origin }, payload: { ...account, action } });
    if (create) assert.equal((await post('register')).statusCode, 200);
    const admission = (await post('admit')).json().admission;
    assert.ok(admission);
    return admission;
  }
  a.send({ type: 'create', options, admission: await admit('甲甲') });
  const { code } = await a.wait('roster');
  async function listing() {
    const browser = await client();
    browser.send({ type: 'directory' });
    const result = await browser.wait('directory');
    browser.ws.close();
    return result.rooms;
  }
  assert.deepEqual(await listing(), []);
  const feed=await client();
  feed.send({type:'directory'});
  const firstList=await feed.wait('directory');
  feed.ws.send(Buffer.from([140]));
  assert.equal((await feed.packet(140)).length,1);
  const host = await client();
  host.send({ type: 'create', options, listed: true, admission: await admit('丙丙') });
  const publicSeat = await host.wait('roster');
  const {mode,size,map,level} = options;
  assert.deepEqual(await listing(), [{ code:publicSeat.code, mode,size,map,level,players:1,playing:false,kind:"custom",rtc:false }]);
  const patch=await feed.wait('directoryDelta');
  assert.equal(patch.version,firstList.version+1);
  assert.deepEqual(patch.rooms.map(r=>r.code),[publicSeat.code]);
  feed.ws.close();
  const auto = await client();
  auto.send({type:'queue', options,  p:1, admission:await admit('丁丁')});
  const autoSeat = await auto.wait('roster');
  assert.equal(autoSeat.quick, true);
  assert.equal(autoSeat.config.level, 1);
  const casual = await client();
  // The old client sent autoRTC by default. It is not explicit consent.
  casual.send({type:'queue', autoRTC:true, options:{...options,casual:true},  p:1, admission:await admit('己己')});
  const casualSeat = await casual.wait('roster');
  assert.notEqual(casualSeat.code, autoSeat.code);
  assert.equal(casualSeat.config.casual, true);
  assert.deepEqual((await listing()).map(r => r.kind), ['custom','competitive','casual']);
  assert.equal(casualSeat.config.assisted,undefined);
  const rtc = await client();
  rtc.send({type:'queue',rtcOptIn:true,options:{...options,casual:true},p:1,admission:await admit('直连房主')});
  const rtcSeat = await rtc.wait('roster');
  assert.notEqual(rtcSeat.code,casualSeat.code);
  assert.ok(rtcSeat.config.assisted);
  assert.equal((await listing()).find(r => r.code === rtcSeat.code)?.rtc,true);
  const refused = await client();
  refused.send({type:'join',code:rtcSeat.code,admission:await admit('未勾选')});
  assert.match((await refused.wait('error')).message,/勾选/);
  const visitor = await client();
  visitor.send({type:'join',code:autoSeat.code,admission:await admit('戊戊')});
  assert.equal((await visitor.wait('roster')).quick,true);
  host.send({ type:'pick', p:0 });
  host.send({ type:'lock' });
  await host.wait('begin');
  assert.equal((await listing())[0].playing, true);
  const substitute = await client();
  substitute.send({type:'join',code:publicSeat.code,admission:await admit('庚庚')});
  const choices = await substitute.wait('liveChoices');
  assert.equal(choices.available[0],null);
  substitute.send({type:'takeover',slot:1});
  const joined = await substitute.wait('begin');
  assert.equal(joined.slot, 1);
  assert.equal(joined.quick, false);
  assert.ok(joined.ticket);
  assert.ok(new Receiver().decode(await substitute.packet(startID)));
  const spectator = await client();
  spectator.send({type:'join',code:publicSeat.code, admission:await admit('旁观者')});
  await spectator.wait('liveChoices');
  spectator.send({type:'watch'});
  assert.equal((await spectator.wait('begin')).spectator,true);
  const heard: string[] = [];
  host.ws.on('message',(data,binary)=>{ if (!binary) heard.push(String(data)); });
  spectator.send({type:'chat',text:'禁止发言'});
  spectator.ws.send(Buffer.from([144]));
  await spectator.packet(144);
  host.ws.send(Buffer.from([145]));
  await host.packet(145);
  assert.ok(!heard.some(s=>s.includes('禁止发言')));
  spectator.send({type:'leave'});
  await once(spectator.ws,'close');
  for (const peer of [host,substitute,auto,casual,rtc,visitor]) {
    peer.send({type:'leave'});
    await once(peer.ws,'close');
  }
  assert.deepEqual(await listing(), []);
  b.send({ type: 'join', code, admission: await admit('乙乙') });
  const { ticket } = await b.wait('roster');
  b.send({ type: 'pick', p: 1 });
  await b.wait('roster');
  a.send({ type: 'pick', p: 0 });
  a.send({ type: 'lock' });
  b.send({type:'lock'});
  await b.wait('begin');
  const overview=await app.inject({url:'/admin/api/overview',headers:{authorization:'Bearer '+adminToken}});
  assert.equal(overview.json().rooms[0].online,2);
  assert.equal(overview.json().rooms[0].code,code);
  assert.deepEqual(overview.json().rooms[0].players.map((p:{name:string})=>p.name),['甲甲','乙乙']);
  assert.ok(!overview.body.includes(ticket));
  const dec = new Receiver();
  assert.ok(dec.decode(await b.packet(startID)));
  b.ws.send(numberedInput(packInput(input),1));
  assert.ok(dec.decode(await b.packet(batchID)));
  a.send({ type: 'leave' });
  await once(a.ws, 'close');
  b.send({ type: 'resync' });
  dec.decode(await b.packet(startID));
  let world:Frame;
  do {world=dec.decode(await b.packet(batchID))!;} while(dec.replica.tick<=dec.replica.target);
  assert.equal(world.people[0][world.people[0][0]===null?2:fighterFields.indexOf('human')], false);
  b.ws.close();
  await once(b.ws, 'close');
  const c = await client();
  c.send({ type: 'resume', code, ticket, admission: await admit('乙乙', false) });
  assert.equal((await c.wait('begin')).slot, 1);
  assert.ok(dec.decode(await c.packet(startID)));
});
test('HTTP 来源检查、SQLite 重启迁移与账号持久化', async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), 'lx-test-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  for (const action of ['register', 'history']) {
    const app = createServer({ file: join(tmp, 'store.sqlite'), origins: [origin], adminName: '本地测试', adminId: '1' });
    try {
      const payload = { name: '本地测试', action, key: 'a'.repeat(64) };
      const req = { method: 'POST' as const, url: '/profile', payload };
      assert.equal((await app.inject(req)).statusCode, 403);
      const res = await app.inject({ ...req, headers: { origin } });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().name, payload.name);
      assert.equal(res.json().manager, true);
      const send = (action: string, data: object = {}) => app.inject({
        method: 'POST', headers: { origin }, url: action === 'publish' ? '/cards' : '/profile',
        payload: { ...payload, action, ...data },
      });
      if (action === 'register') {
        for (let i = 0; i < 5; i++) assert.equal((await send('admit')).statusCode, 200);
        const suggestion = { category: '其他', title: '测试', content: '这是一条测试建议', mode: 'solo', arena: 0 };
        assert.equal((await send('suggestion', { suggestion })).statusCode, 200);
        const card = { p: 23, alias: '测试', ability: '分身', image: '', revision: 0 };
        assert.equal((await send('publish', { card })).statusCode, 200);
      } else {
        assert.equal((await send('suggestions')).json().suggestions[0].content, '这是一条测试建议');
        const {cards,version}=(await app.inject('/cards?manifest=1')).json();
        assert.equal(cards[0].alias,'测试');
        assert.ok(!('image' in cards[0]));
        assert.equal((await app.inject('/cards?manifest=1&version='+version)).statusCode,204);
        assert.equal((await app.inject('/cards?ids=23')).json().cards[0].image,'');
        assert.equal((await app.inject('/cards?ids=23,invalid')).statusCode,400);
      }
      assert.equal(res.headers['access-control-allow-origin'], origin);
    } finally {
      await app.close();
    }
  }
});
test('亡命快递房主可选超市，客人换阵营保留选择，开局后阵营固定', () => {
  const r = new Room('ABCDEFGH', { ...options, mode: 'freight', size: 5, firstSide: 2 }, false);
  const host = r.join(fake().ws), guest = r.join(fake().ws);
  r.command(host, {type:'pick', p:0}, 0);
  r.command(guest, {type:'pick', p:1}, 0);
  r.command(guest, {type:'swap'}, 0);
  assert.equal(guest.slot, 5);
  assert.equal(r.config.seats[5]?.p, 1);
  r.launch();
  assert.equal(r.game!.fighters[0].team, 2);
  assert.equal(r.game!.fighters[guest.slot].team, 2);
  r.command(guest, {type:'swap'}, 0);
  assert.equal(guest.slot, 5);
});

test('输入序号跨越变长边界且不能重复消费',()=>{
  for(const n of [1,127,128,16384,1000000]){
    const bytes=numberedInput(packInput(input),n);
    assert.deepEqual(readInput(bytes,n),unpackInput(packInput(input)));
    assert.equal(readInput(bytes,n+1),null);
  }
});

test('单挑满员需锁定，拒绝第三人，返房后能按两席结算', () => {
  const r = new Room('ABCDEFGH', { ...options, mode: 'duel', size: 2 }, true);
  const a = fake(), b = fake();
  const first = r.join(a.ws, 0);
  assert.equal(!!r.game, false);
  const s = r.join(b.ws, 0);
  assert.equal(r.deadline,0);
  r.command(first,{type:'lock'},performance.now());
  r.command(s,{type:'pick',p:1},performance.now());
  r.command(s,{type:'lock'},performance.now());
  assert.throws(() => r.join(fake().ws), /已满/);
  r.advance(r.deadline + 1);
  const game = r.game!;
  assert.deepEqual(game.fighters.map(f => f.human), [true, true]);
  assert.notEqual(game.me.p, game.fighters[1].p);
  r.drop(s, false);
  assert.equal(game.fighters[1].human, false);
  const back = fake();
  r.resume(back.ws, s.ticket);
  const decoder = new Receiver();
  r.advance(r.next+(3-r.tick%4)*1000/60+0.01);
  let restored:Frame|undefined;
  for(const packet of back.sent.slice(1))restored=decoder.decode(packet as Uint8Array);
  assert.deepEqual(restored, visibleFrame(game, r.clock, 1));
  let result:Frame['result']=null;
  for(let i=0;i<2400&&!game.rank;i++){
    back.sent.length=0;
    r.advance(r.next+51);
    for(const packet of back.sent) result=decoder.decode(packet as Uint8Array)?.result??null;
  }
  assert.ok(game.rank);
  assert.deepEqual(result,game.fighters.map(f=>f.rank));
});
