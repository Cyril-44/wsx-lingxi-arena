import { ArenaRoom } from '../room';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Battle } from '../battle';
import { attackTarget, basicReach, boltRadius, muzzle, trace } from '../ballistics';
import { packInput, unpackInput } from '../protocol';
import { basicRange } from '../powers';
import { encodeWorld } from '../snapshot';

function arena(p = 0) {
  const b = new Battle(p, 1);
  b.fighters.length = 2;
  b.blocks = [];
  b.brush = [];
  const [f, v] = b.fighters;
  Object.assign(f, { x: 1000, y: 1000 });
  Object.assign(v, { x: 1100, y: 1000 });
  return { b, f, v };
}
test('近处鼠标只给方向，弹体独立飞完最后不足一帧的距离', () => {
  const { b, f, v } = arena();
  v.y += 500;
  b.control(f, { aim: {x:1002,y:1000}, attack:true });
  assert.equal(b.shots[0].x,1000 + muzzle);
  f.x += 200;
  f.angle = Math.PI;
  for (let i=0;i<40;i++) b.moveShots(1/60);
  assert.equal(b.shots.length,0);
  assert.equal(b.fx.length,1);
  assert.equal(b.fx[0].type,'expire');
  assert.equal(b.fx[0].x,1000 + basicReach(f.p));
  assert.equal(b.fx[0].y,1000);
  assert.ok(b.fx[0].d >= .1 && b.fx[0].d <= .15);
  assert.equal(JSON.parse(encodeWorld(b,0)).fx[0].type,'expire');
});
test('实际碰撞与预测共用弹体半径，贴脸、擦边、薄墙和已破坏掩体', () => {
  for (const gap of [18, 71, 102]) {
    const {b,f,v} = arena();
    v.x += 100;
    const wall = {x:f.x+gap,y:f.y+14,h:20,w:2,hp:500,flash:0};
    b.blocks.push(wall);
    const end = trace(b.blocks,f,1,0,basicReach(f.p));
    assert.equal(end.distance,gap-1-boltRadius);
    assert.equal(attackTarget(b,f),null);
    b.fire(f,0);
    for(let i=0;i<20;i++) b.moveShots(1/60);
    assert.equal(b.fx[0].type,'wall');
    assert.equal(b.fx[0].x,1000+end.distance);
    assert.ok(Math.cos(b.fx[0].dx)<0);
    assert.equal(v.hp,v.max);
    wall.hp=0;
    assert.equal(attackTarget(b,f),v);
  }
});
test('自动攻击不捕获远处、隐形、无敌或裁剪的敌人，近战遵守扇形',()=>{
  const {b,f,v} = arena(21);
  assert.equal(basicReach(f.p),basicRange(f.p));
  assert.equal(attackTarget(b,f),v);
  v.x = f.x + basicReach(f.p) + 1;
  assert.equal(attackTarget(b,f),null);
  v.x = 1100;
  for (const key of ['invis','ghost','hidden']) {
    v[key]=1;
    assert.equal(attackTarget(b,f),null);
    v[key]=0;
  }
  b.screened=true;
  v.hidden=true;
  assert.equal(attackTarget(b,f),null);
  v.hidden=false;
  b.fire(f,Math.PI/2);
  assert.equal(v.hp,v.max);
  f.attack=0;
  b.fire(f,0);
  assert.ok(v.hp<v.max);
});
test('联机方向比鼠标坐标节省两个字节，点射一次且不覆盖独立的技能落点',()=>{
  const {b,f,v}=arena();
  const base={mx:0,my:0,attack:true,sprint:false,interact:false,aim:null,keys:['q'],casts:{q:{x:901,y:900}}};
  const bytes=packInput({...base,heading:Math.PI/2});
  assert.equal(bytes.length,packInput({...base,aim:v}).length-2);
  const msg=unpackInput(bytes);
  assert.deepEqual(msg.casts,base.casts);
  f.y+=50;
  b.control(f,{...msg,keys:[]});
  assert.ok(Math.abs(b.shots[0].vx)<1e-6 && b.shots[0].vy>0);
  f.attack=0;
  b.control(f,unpackInput(packInput({...base,attack:false,keys:['strike'],casts:{strike:{x:1000,y:0}}})));
  assert.equal(b.shots.length,2);
  for(let i=0;i<30;i++) b.moveShots(1/60);
  assert.equal(b.fx.filter(e=>e.type==='expire').length,2);
});
test('命中有反馈和伤害，吸收不会误播终结效果',()=>{
  for(const absorb of [0,1]) {
    const {b,f,v}=arena();
    v.absorb=absorb;
    b.fire(f,0);
    for(let i=0;i<40;i++) b.moveShots(1/60);
    assert.equal(b.fx.some(e=>e.type==='impact'),!absorb);
    assert.equal(b.fx.some(e=>e.type==='text'),!absorb);
    assert.equal(b.fx.some(e=>e.type==='expire'),false);
  }
});

test('方向编码在不同象限和摇杆输入下误差小于一度的五十分之一',()=>{
  const input={mx:.3,my:-.2,attack:true,sprint:true,interact:false,aim:null,keys:[],casts:{}};
  for (let i=-1000;i<=1000;i++) {
    const heading = Math.PI*i/1000;
    const bytes = packInput({...input,heading});
    assert.equal(bytes.length,5);
    const delta = unpackInput(bytes).heading! - heading;
    assert.ok(Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta))) < Math.PI/9000);
  }
  assert.throws(()=>packInput({...input,heading:NaN}));
  assert.throws(()=>unpackInput(new Uint8Array([8,128])));
});

test('反弹改变归属和方向，穿透继续飞行，二者都不误判终结',()=>{
  for (const reflect of [false,true]) {
    const {b,f,v}=arena();
    v.counter=reflect ? 1 : 0;
    b.shoot(f,0,10,570,reflect ? 'bolt' : 'pierce');
    const shot=b.shots[0];
    if(!reflect) Object.assign(shot,{pierce:2,hitTargets:[]});
    for(let i=0;i<(reflect ? 2 : 7);i++) b.moveShots(1/60);
    assert.equal(b.shots.length,1);
    assert.equal(shot.f,reflect ? v : f);
    assert.equal(shot.vx<0,reflect);
    if(!reflect) assert.equal(shot.pierce,1);
    assert.ok(!b.fx.some(e=>['impact','wall','expire'].includes(e.type)));
  }
});

test('两次模拟步之间按下并松开不会丢首发或持续开火',()=>{
  const room = new ArenaRoom('ABCDEFGH',{mode:'duel',map:0,size:2,level:1},false);
  const seat = room.join({readyState:1,bufferedAmount:0,send(){},close(){},terminate(){}},15,0);
  room.launch();
  room.clock = 0;
  room.game!.blocks = [];
  const t = room.next;
  const idle={mx:0,my:0,attack:false,aim:null,sprint:false,interact:false,keys:[],casts:{}};
  room.control(seat,unpackInput(packInput({...idle,attack:true,heading:-Math.PI/2})),t);
  room.control(seat,unpackInput(packInput(idle)),t+1);
  room.advance(t+2);
  assert.ok(room.game!.shots.some(s=>s.f.id===0 && s.vy<0));
  assert.equal(seat.input?.attack,false);
  assert.deepEqual(seat.input?.keys,[]);
});
