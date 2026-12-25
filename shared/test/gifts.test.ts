import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Battle} from '../battle';
import {depot,tickGifts,validGifts} from '../gifts';
import {CENTER,supportsMap} from '../maps';
import {initialClock} from '../lockstep/timeline';
import {CAST} from '../powers';

function match() {
  return new Battle(0,1,undefined,CAST,{mode:'gift',size:4,map:9,seed:2027});
}
test('钟城专属地图、4v4、拾取、交付、双倍、加时决胜',()=>{
  const b=match(),g=b.gifts!;
  assert.equal(initialClock(b),3);
  assert.ok(!supportsMap('freight',9)&&supportsMap('gift',9)&&!supportsMap('gift',0));
  assert.ok(validGifts(g));
  assert.equal(b.fighters.length,8);
  Object.assign(b.me,CENTER);tickGifts(b,0);
  assert.equal(g.bags[0],5);
  Object.assign(b.me,depot(0));tickGifts(b,0);
  assert.equal(b.score[0],5);
  assert.equal(b.me.delivered,1);
  b.time=270;
  Object.assign(b.me,g.ground[0]);tickGifts(b,0);
  Object.assign(b.me,depot(0));tickGifts(b,0);
  assert.equal(b.score[0],7);
  b.score[1]=7;b.time=300;tickGifts(b,0);assert.equal(b.winner,null);
  g.bags[0]=1;g.counts[0]=1;tickGifts(b,0);
  assert.equal(b.winner,0);assert.equal(b.me.rank,1);
});
test('阵亡掉落全部携带物，5 秒后在己方车站复活',()=>{
  const b=match(),g=b.gifts!;
  Object.assign(b.me,CENTER);tickGifts(b,0);
  b.hit(b.me,b.fighters[1],10000);
  assert.equal(g.bags[0],0);assert.equal(g.ground.at(-1)?.value,5);
  assert.equal(b.me.respawn,5);tickGifts(b,4.9);assert.ok(b.me.dead);
  tickGifts(b,.11);assert.ok(!b.me.dead);assert.equal(b.me.x,depot(0).x);
});
test('任意角色可参赛，机器人可独立完成整局交付',()=>{
  for(let p=0;p<25;p++){
    const b=new Battle(p,1,undefined,CAST,{mode:'gift',map:9,size:4,seed:p});
    assert.ok(b.me.max>0);b.step(1/60);
  }
  const b=match();for(const f of b.fighters)f.human=false;
  for(let i=0;i<20000&&!b.rank;i++)b.step(1/60);
  assert.ok(b.rank && b.score.every(n=>n>0));
});
