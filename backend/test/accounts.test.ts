import { Battle } from '../../shared/battle.ts';
import {settle, writeScores} from '../src/results';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/database.ts';
import { profile } from '../src/accounts.ts';
const db = openDatabase(':memory:');
const sql = db.raw;
const call = async (data: Parameters<typeof profile>[1], status = 200) => {
  const r = await profile({ db, adminId: '2', adminName: 'Player2' }, data, 'localhost');
  assert.equal(r.status, status, JSON.stringify(r.value));
  return r.value as {
    breakdown?:import("../../shared/accounts").PerformanceRow[];
    games: number;
    history: Array<{ arena: number; damage: number; towers: number; siege: number; silver: number }>;
    players: object[];
    manager: boolean;
    code: string;
    recovery: string;
    mvp: number;
    silver: number;
  };
};
const a = { name: '甲甲', key: 'a'.repeat(64) },
  b = { name: 'Player2', key: 'b'.repeat(64) };
for (const account of [a, b]) assert.equal((await call({ ...account, action: 'register' })).games, 0);
await call({ ...b, name: 'pLayer2', action: 'register' }, 409);
const record = {
  uuid: 'c'.repeat(32),
  played: Date.now(),
  arena: 2,
  mode: 'bomb' as const,
  rank: 1,
  power: 3,
  online: 1,
  won: 1,
  mvp: 1,
  kills: 3,
  deaths: 2,
  assists: 5,
  damage: 650,
};
const untrusted={...a,action:'save',record};
await call(untrusted,400);
for (let i=0;i<2;i++)writeScores(db,[[1,record]]);
const initial=await call({...a,action:'history'});
assert.equal(initial.games,1);
assert.deepEqual(initial.breakdown?.map(r=>({...r})),[{mode:'bomb',power:3,games:1,wins:1,kills:3,deaths:2,assists:5,damage:650}]);
assert.equal((await call({ ...b, action: 'history', id: 1 })).history.length, 0);
await call({ ...a, key: b.key, action: 'history' }, 401);
const list = await call({ ...b, action: 'manage', cursor: 0 });
assert.deepEqual(Object.keys(list.players[0]), ['id', 'name', 'disabled']);
await call({ ...b, action: 'manage', id: 1, disabled: 1 });
await call({ ...a, action: 'history' }, 401);
await call({ ...b, action: 'manage', id: 1, disabled: 0 });
assert.equal((await call({ ...a, action: 'history' })).history[0].damage, 650);
assert.equal((await call({ ...b, action: 'history' })).manager, true);
const forged = { ...a, action: 'manage', cursor: 0, manager: true };
await call(forged, 403);
await call({ ...b, action: 'manage', id: 2, issue: true }, 403);
const issue = () => call({ ...b, action: 'manage', id: 1, issue: true });
const first = await issue(),
  second = await issue();
const next = { name: a.name, key: 'd'.repeat(64) };
const redeem = (code: string, status = 200) => call({ ...next, action: 'reset', code }, status);
await redeem(first.code, 401);
sql.exec('UPDATE players SET reset_until=0 WHERE id=1');
await redeem(second.code, 401);
const code = (await issue()).code;
const remade = await redeem(code);
assert.equal(remade.history[0].damage, 650);
await redeem(code, 401);
await call({ ...a, action: 'history' }, 401);
const rotated = await call({ ...next, action: 'recovery' });
await redeem(remade.recovery, 401);
const self = await call({ ...a, action: 'reset', code: rotated.recovery });
assert.equal(self.games, 1);
const changed = await call({ ...a, action: 'change', nextKey: next.key });
assert.equal(changed.games, 1);
await redeem(self.recovery, 401);
await call({ ...b, action: 'manage', id: 1, disabled: 1 });
await redeem(changed.recovery, 401);
await call({ ...b, action: 'manage', id: 1, disabled: 0 });
assert.equal((await redeem(changed.recovery)).games, 1);
console.log('Verified manager binding, password changes, recovery, expiry, one-use codes and preserved results.');

const silverMatch = {
  ...record,
  mode: 'tower' as const,
  uuid: 'f'.repeat(32),
  won: 0,
  mvp: 0,
  silver: 1,
  rank: 2,
  siege: 977,
  towers: 2,
};
writeScores(db,[[1,silverMatch]]);
const scores = await call({ ...next, action: 'history' });
assert.deepEqual([scores.mvp, scores.silver, scores.games], [1, 1, 2]);
assert.equal(scores.history[0].towers, 2);
assert.equal(scores.history[0].siege, 977);
assert.equal(scores.history[0].silver, 1);
console.log('Verified silver medals and siege history.');

const freight = { ...record, uuid: '9'.repeat(32), arena: 8, mode: 'freight' as const };
writeScores(db,[[1,freight]]);
assert.equal((await call({ ...next, action: 'history' })).history[0].arena, 8);
const match = new Battle(0, 1, undefined, null, { mode: 'duel', online: true, seats: [{ p: 0 }, { p: 1 }] });
const seats = new Map([[0, 1], [1, 2]]);
match.hit(match.me, match.fighters[1], 1000);
match.step(1 / 60);
settle(db, match, seats, 'duel-finished');
assert.deepEqual(db.many<{ won: number }>("SELECT won FROM matches WHERE mode='duel' AND verified=1 ORDER BY player").map(r => r.won), [0, 1]);
match.winner = -1;
settle(db, match, seats, 'duel-tied');
assert.equal(db.one("SELECT 1 FROM matches WHERE uuid='duel-tied'"), undefined);
sql.close();
