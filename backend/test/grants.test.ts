import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from '../src/server';
import {openDatabase} from '../src/database';
import {grant,ledger} from '../src/admin-grants';
import {festival,wardrobe} from '../src/festival';

test('发放与记录仅限管理密钥，重复提交不重复入账，校验账号和金额', async t => {
  const adminToken = crypto.randomUUID();
  const app = createServer({file:':memory:', origins:['https://game.test'], adminToken});
  t.after(()=>app.close());
  const url = '/admin/api/players/1/wallet';
  const headers = {authorization:'Bearer '+adminToken};
  const account = {name:'钱包测试',key:'a'.repeat(64)};
  const payload = {name:account.name,request:crypto.randomUUID(),coins:100,diamonds:20,reason:'活动奖励'};
  const post = (extra:object={})=>app.inject({method:'POST',url,headers,payload:{...payload,...extra}});
  const profile = (action:string)=>app.inject({method:'POST',url:'/profile',headers:{origin:'https://game.test'},payload:{...account,action}});
  assert.equal((await app.inject(url)).statusCode,401);
  assert.equal((await app.inject({method:'POST',url,payload})).statusCode,401);
  assert.equal((await post()).statusCode,404);
  assert.equal((await profile('register')).statusCode,200);
  assert.equal((await profile('grant')).statusCode,400);
  for (const extra of [{coins:-1},{diamonds:1.2},{diamonds:'2'},{coins:0,diamonds:0},{reason:' '},{request:'bad'}])
    assert.equal((await post(extra)).statusCode,400);
  assert.equal((await post({name:'旧昵称'})).statusCode,409);
  const replies=await Promise.all([post(),post()]);
  for (const reply of replies) assert.deepEqual(reply.json(),{id:1});
  assert.equal((await post({coins:10})).statusCode,409);
  const page=(await app.inject({url,headers})).json();
  assert.equal(page.history.length,1);
  assert.equal(page.history[0].reason,'活动奖励');
  const result=(await profile('festival')).json();
  assert.deepEqual([result.coins,result.diamonds,result.stats.games],[100,20,0]);
  assert.equal(result.history,undefined);
});

test('发放可直接消费，按账号查询及翻页，改名保留原始昵称和发放后余额',t=>{
  const db=openDatabase(':memory:');
  t.after(()=>db.raw.close());
  db.run("INSERT INTO players(name,salt,verifier,created) VALUES('甲甲','','',0),('乙乙','','',0)");
  for(let i=0;i<21;i++) assert.equal(grant(db,'1',{request:crypto.randomUUID(),name:'甲甲',
    coins:i?0:80,diamonds:i?1:0,reason:'奖励'}).status,200);
  for(const item of [0,4]) assert.equal(typeof wardrobe(db,1,Date.now(),item),'object');
  db.run("UPDATE players SET name='丙丙' WHERE id=1");
  const first=ledger(db,'1').value;
  assert.ok('history' in first);
  assert.deepEqual([first.name,first.coins,first.diamonds,first.history.length,first.more],['丙丙',0,2,20,true]);
  const last=ledger(db,'1',String(first.history.at(-1)!.id)).value;
  assert.ok('history' in last);
  assert.deepEqual([last.history.length,last.history[0].name,last.history[0].coinsAfter],[1,'甲甲',80]);
  assert.equal(festival(db,2,Date.now()).coins,0);
});
