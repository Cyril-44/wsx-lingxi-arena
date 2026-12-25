import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../src/rooms.ts';

function duel(quick = false) {
  const room = new Room('ABCDEFGH', { mode:'duel', size:2, level:1, map:0 }, quick);
  const join = (p:number) => {
    const seat = room.join({readyState:1, bufferedAmount:0, send(){}, close(){}, terminate(){}}, p);
    seat.playerId = p+1;
    return seat;
  };
  const a = join(0), b = join(1);
  room.launch();
  const vote = (s:typeof a, ready = true) => room.command(s, {type:'rematch', ready}, performance.now());
  return { room, a, b, vote };
}

test('rematch requires fresh unanimous votes and resets settlement and reconnect state', () => {
  const {room,a,b,vote} = duel();
  const {matchId,game,timeline} = room;
  const ticket = a.ticket;
  vote(a);
  room.finished = 1;
  room.tick = 123;
  vote(b);
  vote(b,false);
  vote(a);
  vote(a);
  assert.equal(room.matchId, matchId);
  vote(b);
  assert.notEqual(room.matchId, matchId);
  assert.notEqual(room.game, game);
  assert.notEqual(room.timeline, timeline);
  assert.notEqual(a.ticket, ticket);
  assert.equal(room.tick, 0);
  assert.equal(room.finished, 0);
  assert.equal(room.started,false);
  assert.deepEqual(room.config.seats.map(s=>s?.p),[0,1]);
  for (const seat of [a,b]) room.command(seat,{type:'lock'},performance.now());
  room.advance(room.deadline);
  assert.deepEqual([...room.players], [[0,1],[1,2]]);
});

test('a departing host invalidates votes and the remaining player can start again', () => {
  const {room,a,b,vote} = duel();
  room.finished = 1;
  vote(b);
  room.drop(a,true);
  assert.equal(room.finished,1);
  vote(b);
  assert.equal(room.finished,0);
  assert.equal(b.slot,0);
  room.command(b,{type:'lock'},performance.now());
  room.advance(room.deadline);
  assert.deepEqual([...room.players], [[0,2]]);
  assert.equal(room.config.seats[1],null);
});

test('unanimous competitive rematches return to draft without ranked queue privileges', () => {
  const {room,a,b,vote} = duel(true);
  room.finished = 1;
  vote(a);
  vote(b);
  assert.equal(room.finished,0);
  assert.equal(room.started,false);
  assert.equal(room.quick,false);
  assert.equal(room.rated,false);
  assert.equal(room.listed,false);
});
