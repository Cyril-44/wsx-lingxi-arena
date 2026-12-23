import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pressure } from '../src/pressure';
import { Room } from '../src/rooms';
import { capable } from '../src/handoff';

test('连接、在线、持续积压、短时调度延迟分别触发，稳定一分钟后恢复',()=>{
  const sockets=new Pressure();
  assert.equal(sockets.sample(0,23,15,false),false);
  assert.equal(sockets.sample(10,24,0,false),true);
  assert.equal(new Pressure().sample(0,0,16,false),true);
  const backlog=new Pressure();
  assert.equal(backlog.sample(0,0,0,true),false);
  assert.equal(backlog.sample(250,0,0,true),true);
  const delay=new Pressure();
  for(const now of [0,18,36]) assert.equal(delay.sample(now,0,0,false),false);
  assert.equal(delay.sample(54,0,0,false),true);
  assert.equal(delay.sample(60053,0,0,false),true);
  assert.equal(delay.sample(60054,0,0,false),false);
});

test('竞技即使全员同意且繁忙也始终由服务器主持',()=>{
  const room=new Room('ABCDEFGH',{mode:'duel',map:0,size:2,level:1},true);
  room.overloaded=()=>true;
  for (const id of [1,2]) {
    const s=room.join({readyState:1,bufferedAmount:0,send(){},close(){},terminate(){}},15,id);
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
    const s=room.join({readyState:1,bufferedAmount:0,send(){},close(){},terminate(){}},15,id);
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

test('休闲满员、繁忙且所有人同意后才可分流，卧底排除',()=>{
  for (const mode of ['solo','spy'] as const) {
    const room=new Room('ABCDEFGH',{mode,map:0,size:5,level:1,casual:true},true);
    for (const i of room.config.seats.keys()) {
      const s=room.join({readyState:1,bufferedAmount:0,send(){},close(){},terminate(){}},15,i);
      s.playerId=i+1;
      assert.equal(room.allowsRTC,false);
      capable.add(s);
    }
    room.overloaded=()=>true;
    room.advance(room.deadline);
    assert.equal(!!room.handoff, mode==='solo');
  }
});

test('休闲仅转发，席位报告一致才开放补位，分歧不处罚也不结算',()=>{
  const r=new Room('ABCDEFGH',{mode:'tower',map:1,size:3,level:1,casual:true},true);
  const link=()=>({readyState:1,bufferedAmount:0,send(){},close(){},terminate(){}});
  const a=r.admit(link(),1,5,0), b=r.admit(link(),2,5,1);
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
  assert.equal(r.admit(link(),3,5,3).slot,2);
  assert.equal(r.replacement(3),undefined);
});
