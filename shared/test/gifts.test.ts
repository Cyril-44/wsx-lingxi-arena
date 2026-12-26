import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Battle} from '../battle';
import {depot,tickGifts,validGifts} from '../gifts';
import {CENTER,supportsMap} from '../maps';
import {initialClock} from '../lockstep/timeline';
import {CAST} from '../powers';
import {visibleFrame} from '../visibility';
import {save,load} from '../lockstep/checkpoint';
import {canonical,logicalState} from '../simulation/state';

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


test('金币掉落枚数随检查点恢复，隐藏敌方统计，终局可见且双倍只乘分数', () => {
  const b=match(),f=b.me;
  Object.assign(f,CENTER);
  tickGifts(b,0);
  b.hit(f,b.fighters[1],10000);
  assert.equal(b.giftDrops![0],1);
  const copy=load(save(b,0,0,0,{})).game;
  assert.equal(copy.giftDrops![0],1);
  copy.giftDrops![0]=0;
  assert.equal(canonical(logicalState(copy)),canonical(logicalState(b)));
  tickGifts(b,5.1);
  assert.equal(visibleFrame(b,0,1).giftTotals![0].dropped,0);
  Object.assign(f,CENTER,{ghost:0});
  tickGifts(b,0);
  b.time=300;
  Object.assign(f,depot(0));
  tickGifts(b,0);
  assert.equal(f.objectives,10);
  assert.deepEqual(visibleFrame(b,0,1).giftTotals![0],{delivered:1,dropped:1});
});
test('金币模式按送达分评选，同分看送回枚数，击败和伤害不抢奖牌',()=>{
  const b=match();
  b.winner=0;
  Object.assign(b.me,{kills:90,total:9000,objectives:5,delivered:1});
  Object.assign(b.fighters[2],{objectives:5,delivered:5});
  assert.equal(b.bestPlayer()?.id,2);
  b.me.objectives=6;
  assert.equal(b.bestPlayer()?.id,0);
});
