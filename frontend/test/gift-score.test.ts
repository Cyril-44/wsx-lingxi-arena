import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Battle} from '../../shared/battle';
import {CAST} from '../../shared/powers';
import {giftCounts, giftSummary} from '../src/gift-score';

test('金币结算按枚计数，包含重捡和未送回的金币',()=>{
  const b=new Battle(0,1,undefined,CAST,{mode:'gift',size:4,map:9,seed:2027});
  b.me.delivered=2;
  b.me.objectives=12;
  b.giftDrops![0]=1;
  b.gifts!.counts[0]=3;
  assert.equal(giftCounts(b,b.me),'6 / 2 / 1');
  assert.equal(giftSummary(b,b.me),'送达 12 分　拾取 6 枚　送回 2　掉落 1　未送回 3');
});
