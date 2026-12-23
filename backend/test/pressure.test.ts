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
