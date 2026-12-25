import assert from 'node:assert/strict';
import test from 'node:test';
import { openDatabase } from '../src/database';
import { gameHistory, interrupted, roomRecord } from '../src/game-history';
import { Room } from '../src/rooms/host';
import { settle, writeScores } from '../src/results';

test('历史对局按北京时间筛选，同毫秒跨页不重不漏', (t) => {
  const db = openDatabase(':memory:');
  t.after(() => db.raw.close());
  const played = Date.parse('2026-12-26T00:00:00+08:00');
  for (let i = 0; i < 29; i++) {
    writeScores(db, [], {
      uuid: 'game' + i,
      mode: 'solo',
      played: played - Number(i === 0),
      seconds: 30,
      participants: 2,
    });
  }
  const filter = { from: '2026-12-26', to: '2026-12-26', mode: 'solo' };
  const page = gameHistory(db, filter);
  assert.equal(page.games.length, 25);
  assert.equal(page.more, true);
  assert.equal(page.games[0].members.length, 0);
  const last = page.games.at(-1)!;
  const next = gameHistory(db, { ...filter, before: String(last.ended), uuid: last.uuid });
  assert.equal(next.games.length, 3);
  assert.equal(next.more, false);
  assert.equal(new Set([...page.games, ...next.games].map((g) => g.uuid)).size, 28);
  assert.equal(gameHistory(db, { mode: 'spy' }).games.length, 0);
  assert.equal(gameHistory(db, { q: "%' OR 1=1 --" }).games.length, 0);
  const invalid: Record<string, string>[] = [
    { mode: 'unknown' },
    { from: '2025-02-29' },
    { before: '10' },
    { source: 'xxx' },
  ];
  for (const filter of invalid) assert.throws(() => gameHistory(db, { ...filter }), /查询条件无效/);
});

test('同一房间再战分开归档，休闲、平局和中断不产生个人成绩', (t) => {
  const db = openDatabase(':memory:');
  t.after(() => db.raw.close());
  db.raw.exec(
    "INSERT INTO players(name,salt,verifier,created) VALUES('青木','','secret',0),('小白','','secret',0)",
  );
  for (const kind of ['official', 'casual', 'draw', 'aborted']) {
    const room = new Room('ABCDEF12', { mode: 'duel', level: 1, map: 0, size: 2 }, false);
    const link = { readyState: 1, bufferedAmount: 0, send() {}, close() {}, terminate() {} };
    room.admit(link, 1, 0, '青木');
    room.admit(link, 2, 1, '小白');
    room.launch();
    if (kind === 'aborted') {
      interrupted(db, room);
      interrupted(db, room);
      continue;
    }
    const game = room.game!;
    game.rank = game.me.rank = 1;
    game.fighters[1].rank = 2;
    game.winner = kind === 'draw' ? -1 : 0;
    const roster = roomRecord(room);
    if (kind === 'casual') roster.source = 'casual';
    settle(db, game, room.players, room.matchId, 48, kind === 'casual', undefined, false, roster);
  }
  const games = gameHistory(db, { q: 'abcdef12' }).games;
  assert.equal(games.length, 4);
  assert.equal(gameHistory(db, { q: '青木' }).games.length, 4);
  assert.equal(gameHistory(db, { q: '#1' }).games.length, 4);
  assert.equal(gameHistory(db, { source: 'aborted' }).games.length, 1);
  assert.equal(gameHistory(db, { source: 'casual' }).games[0].members[0].kills, null);
  assert.equal(games.filter((g) => g.draw).length, 1);
  assert.equal(games.filter((g) => g.members[0].verified).length, 1);
  assert.equal(db.many('SELECT uuid FROM mode_sessions').length, 3);
  assert.equal(db.many('SELECT uuid FROM matches').length, 2);
  assert.doesNotMatch(JSON.stringify(games), /secret|ticket|verifier/);
});
