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

test('匹配倒计时后协商，超时回原房，开局后不迁移',()=>{
  const room=new Room('ABCDEFGH',{mode:'duel',map:0,size:2,level:1},true);
  room.overloaded=()=>true;
  for (const id of [1,2]) {
    const s=room.join({readyState:1,bufferedAmount:0,send(){},close(){},terminate(){}},15,0);
    s.playerId=id;
    capable.add(s);
  }
  room.advance(room.deadline);
  assert.ok(room.handoff);
  assert.notEqual(room.config.seats[1]?.p,null);
  assert.equal(room.game,undefined);
  room.advance(room.handoff.expires+1);
  assert.ok(room.game);
  assert.equal(room.handoff,undefined);
  room.launch();
  assert.equal(room.handoff,undefined);
});
