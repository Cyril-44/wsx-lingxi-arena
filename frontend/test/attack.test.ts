import { HealthFeedback } from '../src/render/health';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Battle } from '../../shared/battle';
import { basicReach } from '../../shared/ballistics';
import { AttackGesture, AttackSight, resolveAttack } from '../src/attack';
import { drawSight } from '../src/render/attack';
import { configure, standard, wire } from '../src/render/brush';

function field() {
  const b = new Battle(0,1);
  b.blocks = b.brush = [];
  b.fighters.length = 2;
  Object.assign(b.me,{x:700,y:700});
  Object.assign(b.fighters[1],{x:850,y:700});
  return b;
}

test('70ms 首击窗口内轻点只发一次，长按持续锁定，缺目标不发射',()=>{
  const b = field(), g = new AttackGesture();
  const poll = (t:number) => resolveAttack(b,g.read(t),null,false);
  g.begin(0);
  assert.equal(poll(25).fire,false);
  g.end();
  assert.deepEqual(poll(30),{angle:0,fire:true,manual:false,tap:true});
  assert.equal(poll(31).fire,false);
  g.begin(100);
  assert.equal(poll(169).fire,false);
  assert.equal(poll(170).fire,true);
  assert.equal(poll(171).fire,true);
  b.blocks.push({x:780,y:700,w:10,h:80,hp:30});
  assert.equal(poll(172).fire,false);
  b.fighters[1].y=850;
  b.fighters[1].x=700;
  assert.equal(poll(173).angle,Math.PI/2);
  assert.equal(resolveAttack(b,g.read(174),null,false,false).fire,false);
  g.end();
  assert.equal(poll(180).fire,false);
});

test('短拖先于自动开火，回中不误锁，跨帧松手和取消互不混淆',()=>{
  const b=field(), g=new AttackGesture();
  const poll=(t:number)=>resolveAttack(b,g.read(t),null,false);
  g.begin(0);
  g.move(3,3);
  assert.equal(poll(12).fire,false);
  g.move(0,-9);
  assert.deepEqual(poll(14),{angle:-Math.PI/2,fire:true,manual:true,tap:false});
  g.move(0,-90);
  assert.equal(poll(20).angle,-Math.PI/2);
  g.move(0,0);
  assert.equal(poll(90).angle,-Math.PI/2);
  g.end();
  assert.equal(poll(95).fire,false);
  g.begin(110);
  g.move(-15,0);
  g.end();
  assert.equal(poll(130).angle,Math.PI);
  assert.equal(poll(135).fire,false);
  g.begin(200);
  g.reset();
  assert.equal(poll(300).fire,false);
});

test('普通与黑白使用相同实线和终点，鼠标距离不影响长度，圈随按键显示且快速淡出',()=>{
  const b=field(), g=new AttackGesture(), sight=new AttackSight();
  const aim=(d:number)=>resolveAttack(b,g.read(0),{x:700+d,y:700},true);
  assert.equal(aim(1).angle,aim(900).angle);
  const line=sight.update(100,.3,aim(1).angle,false,false)!;
  assert.equal(line.flash,1);
  const ring=sight.update(200,.2,0,false,true)!;
  assert.equal(ring.flash,0);
  assert.ok(sight.update(250,.15,undefined,false,false)!.opacity<1);
  assert.equal(sight.update(310,.1,undefined,false,false),undefined);
  for (const policy of [wire,standard]) {
    const lines:number[][]=[], circles:number[]=[];
    const c = {save(){},restore(){},translate(){},stroke(){},beginPath(){},rotate(){},moveTo(){},
      lineTo(x:number,y:number){lines.push([x,y]);},
      arc(_x:number,_y:number,r:number){circles.push(r);},closePath(){},fill(){},
    } as unknown as CanvasRenderingContext2D;
    configure(c,policy);
    b.blocks=[];
    b.me.p=0;
    drawSight(c,b,line,1);
    assert.deepEqual(lines,[[basicReach(0),0],[basicReach(0),7]]);
    assert.deepEqual(circles,[]);
    assert.ok(c.lineWidth >= 2.5);
    b.blocks.push({x:780,y:700,w:10,h:100,hp:10});
    drawSight(c,b,ring,1);
    assert.deepEqual(lines[2],[69,0]);
    assert.deepEqual(circles,[basicReach(0)]);
    b.me.p=21;
    lines.length=0;
    drawSight(c,b,line,1);
    assert.equal(lines.length,41);
    assert.ok(lines.every(([x,y])=>Math.hypot(x,y)<=basicReach(21)+1e-7));
  }
});

test('掉血保留短暂残量，治疗立即更新，重新可见不补播受击',()=>{
  const health = new HealthFeedback(), f = {hp:150,max:150};
  const sample = (now:number,hp:number) => { health.begin(now); f.hp=hp; health.track(f); };
  sample(0,150);
  sample(50,100);
  assert.equal(health.trail(f),150);
  assert.equal(health.intensity(f),1);
  sample(250,100);
  assert.ok(health.trail(f)>100 && health.trail(f)<150);
  sample(260,120);
  assert.equal(health.trail(f),120);
  health.begin(270);
  sample(280,60);
  assert.equal(health.intensity(f),0);
  assert.equal(health.trail(f),60);
});
