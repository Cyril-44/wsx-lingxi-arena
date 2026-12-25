import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room, pickQueueRoom } from '../src/rooms';
import { capable } from '../src/handoff';

const options = { mode: 'tower', map: 0, size: 3, level: 1, casual: true } as const;
const link = () => ({readyState:1,bufferedAmount:0,send(){},close(){},terminate(){}});
function waiting(code: string, assisted: boolean) {
  const room = new Room(code, options, true);
  room.config.assisted = assisted;
  const first = room.admit(link(), 1, 0);
  if (assisted) capable.add(first);
  return room;
}

test('休闲直连只随机挑选可用的同赛制 RTC 等待房，服务器匹配独立', () => {
  const server = waiting('AAAAAAAA', false);
  assert.equal(pickQueueRoom([server],options,true), undefined);
  const first = waiting('BBBBBBBB', true);
  const second = waiting('CCCCCCCC', true);
  const rooms = [first,server,second];
  assert.equal(pickQueueRoom(rooms,options,false), server);
  assert.equal(pickQueueRoom(rooms,options,true,n => { assert.equal(n,2); return 1; }), second);
  assert.equal(pickQueueRoom(rooms,options,true,() => 0), first);
  assert.equal(pickQueueRoom(rooms,{...options,size:5},true), undefined);
  first.admit(link(),2,1);
  assert.equal(pickQueueRoom(rooms,options,true), second);
  first.launch();
  assert.ok(first.timeline?.relay);
  assert.equal(first.handoff,undefined);
  second.launch();
  assert.ok(second.timeline?.relay);
  assert.equal(pickQueueRoom(rooms,options,true),undefined);
});

test('休闲 RTC 两人同意后到点协商，空位留给 AI，超时回到服务器', () => {
  const room = waiting('AAAAAAAA', true);
  capable.add(room.admit(link(),2,1));
  for (const s of room.members.values()) room.command(s,{type:'lock'},performance.now());
  room.advance(room.deadline-1);
  assert.equal(!!room.handoff,false);
  room.advance(room.deadline);
  assert.ok(room.handoff);
  assert.equal(room.config.seats.filter(Boolean).length,2);
  room.advance(room.handoff.expires+1);
  assert.ok(room.timeline?.relay);
});

test('竞技即使全员同意也始终由服务器主持',()=>{
  const room=new Room('ABCDEFGH',{mode:'duel',map:0,size:2,level:1},true);
  room.config.assisted=true;
  for (const id of [1,2]) {
    const s=room.join({readyState:1,bufferedAmount:0,send(){},close(){},terminate(){}},id);
    s.playerId=id;
    capable.add(s);
  }
  room.launch();
  assert.ok(room.game);
  assert.equal(room.handoff,undefined);
});

test('自建房可带 AI 辅助直连，协商超时回原房，开局后不迁移',()=>{
  const room=new Room('ABCDEFGH',{mode:'tower',map:0,size:3,level:1},false);
  room.config.assisted=true;
  for (const id of [1,2]) {
    const s=room.join({readyState:1,bufferedAmount:0,send(){},close(){},terminate(){}},id);
    s.playerId=id;
    capable.add(s);
  }
  room.launch();
  assert.ok(room.handoff);
  assert.notEqual(room.config.seats[1]?.p,null);
  assert.equal(room.game,undefined);
  room.advance(room.handoff.expires+1);
  assert.ok(room.game);
  assert.equal(room.handoff,undefined);
  room.launch();
  assert.equal(room.handoff,undefined);
});

test('休闲 RTC 满员提前协商，卧底排除',()=>{
  for (const mode of ['solo','spy'] as const) {
    const room=new Room('ABCDEFGH',{mode,map:0,size:5,level:1,casual:true},true);
    room.config.assisted=true;
    for (const i of room.config.seats.keys()) {
      const s=room.join({readyState:1,bufferedAmount:0,send(){},close(){},terminate(){}},i);
      s.playerId=i+1;
      assert.equal(room.allowsRTC,false);
      capable.add(s);
    }
    for (const s of room.members.values()) room.command(s,{type:'lock'},performance.now());
    room.advance(room.deadline);
    assert.equal(!!room.handoff, mode==='solo');
  }
});

test('休闲仅转发，席位报告一致才开放补位，分歧不处罚也不结算',()=>{
  const r=new Room('ABCDEFGH',{mode:'tower',map:1,size:3,level:1,casual:true},true);
  const link=()=>({readyState:1,bufferedAmount:0,send(){},close(){},terminate(){}});
  const a=r.admit(link(),1,0), b=r.admit(link(),2,1);
  r.launch();
  assert.equal(r.game,undefined);
  assert.equal(r.timeline?.relay,true);
  r.advance(r.next+51);
  const report={type:'summary' as const,tick:4,digest:1,available:[null,null,3,4,5,6],end:false};
  r.summary(a,report,1);
  assert.equal(r.replacement(3),undefined);
  r.summary(b,{...report,digest:2},1);
  assert.equal(r.replacement(3),undefined);
  assert.equal(r.finished,0);
  r.advance(r.next+51);
  for(const s of [a,b])r.summary(s,{...report,tick:8},2);
  assert.equal(r.replacement(3)?.id,2);
  assert.equal(r.admit(link(),3,undefined,undefined,2).slot,2);
  assert.equal(r.replacement(3),undefined);
});
