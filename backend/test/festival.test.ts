import assert from 'node:assert/strict';
import {test} from 'node:test';
import {openDatabase} from '../src/database';
import {earn,festival,wardrobe} from '../src/festival';
import {opening,closing,phase,second,plain} from '../../shared/festival';

test('双旦按北京时间结算，常驻钱包在活动后继续入账，重复兑换与越权穿戴被拒绝',t=>{
  const db=openDatabase(':memory:');
  t.after(()=>db.raw.close());
  db.run("INSERT INTO players(name,salt,verifier,created) VALUES('星空','','',0)");
  assert.deepEqual([opening-1,opening,second,closing].map(phase),[0,1,2,0]);
  const run=(played:number,uuid:string)=>earn(db,1,{played,uuid,won:1,kills:3,mvp:1,arena:9,
    power:1,mode:'solo',online:1,rank:1,deaths:1,assists:0,damage:5},{gifts:5,dodges:3,reversals:1});
  run(opening,'a');run(opening,'a');run(second,'b');
  const p=festival(db,1,second);
  assert.deepEqual([p.points,p.coins,p.diamonds,p.stats.games],[240,80,10,2]);
  assert.equal(typeof wardrobe(db,1,second,7),'string');
  assert.equal(typeof wardrobe(db,1,second,undefined,{...plain(),frame:6}),'string');
  assert.equal(typeof wardrobe(db,1,second,0),'object');
  assert.equal(typeof wardrobe(db,1,second,0),'string');
  assert.equal(typeof wardrobe(db,1,second,undefined,{ink:8,frame:3,title:9}),'object');
  run(closing,'c');
  const end=festival(db,1,closing);
  assert.deepEqual([end.points,end.coins,end.diamonds,end.look.ink],[240,40,15,8]);
});
