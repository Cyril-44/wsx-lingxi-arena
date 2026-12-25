import {gameHistory} from '../src/game-history';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/database';
import { profile } from '../src/accounts';
import type { HistoryPage } from '../../shared/accounts';
import type { DirectScore } from '../../shared/direct-score';

const db = openDatabase(':memory:');
const row: DirectScore = {
  uuid:crypto.randomUUID(),auto:false,slot:0,ranks:[1,2],rank:1,played:Date.now(),power:1,arena:0,
  mode:'duel',kills:1,deaths:0,assists:0,damage:120,mvp:1,
};
const call = (name:string,action:string,direct?:DirectScore) =>
  profile({db},{name,key:'a'.repeat(64),action,direct},'localhost');
for (const name of ['甲甲','乙乙']) await call(name,'register');
assert.equal((await call('甲甲','direct',{...row,damage:-1})).status,400);
for(let i=0;i<2;i++) assert.equal((await call('甲甲','direct',row)).status,200);
const page = async () => (await call('甲甲','history')).value as HistoryPage;
assert.equal((await page()).history.length,1);
assert.equal((await page()).history[0].verified,0);
assert.equal((await page()).games,0);
assert.equal(((await call('乙乙','history')).value as HistoryPage).history.length,0);
row.auto=true;
assert.equal((await call('甲甲','direct',row)).status,400);
for (let i=0;i<2;i++) db.run('INSERT INTO direct_seats VALUES(?,?,?,?,?,?,?,NULL)','auto:'+row.uuid,i+1,i,'duel',0,1,Date.now());
assert.equal((await call('甲甲','direct',row)).status,200);
assert.equal((await page()).history[0].agreement,0);
assert.equal((await call('乙乙','direct',row)).status,400);
assert.equal((await call('乙乙','direct',{...row,slot:1,ranks:[2,1]})).status,200);
assert.equal((await page()).history[0].agreement,-1);
assert.equal((await page()).games,0);
assert.equal(gameHistory(db,{source:'rtc'}).games.length,1);
const auto=gameHistory(db,{source:'auto'}).games;
assert.equal(auto.length,1);
assert.deepEqual(auto[0].members.map(m=>m.slot),[0,1]);
db.raw.close();
