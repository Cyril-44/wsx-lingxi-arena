import { modeStats } from '../src/mode-stats';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDatabase } from '../src/database';
import { counters, settle } from '../src/results';
import { audit } from '../src/security';
import { Battle } from '../../shared/battle';
import { CAST } from '../../shared/powers';

test('席位离线后仍只按服务端结算一次，卧底和休闲仅统计游玩量', (t) => {
  const db = openDatabase(':memory:');
  t.after(() => db.raw.close());
  for (const name of ['甲甲', '乙乙'])
    db.run("INSERT INTO players(name,salt,verifier,created) VALUES(?,'','',0)", name);
  const seats = [{ p: 0 }, { p: 1 }];
  for (const mode of ['bomb', 'spy'] as const) {
    const b = new Battle(0, 1, () => {}, CAST, { map: 1, mode, size: 5, online: true, seats });
    b.fighters[1].human = false;
    b.fighters[1].kills = 9;
    b.rank = 1;
    b.time = 93;
    b.winner = 0;
    settle(db, b, new Map([[0, 1], [1, 2]]), mode + "-casual", 93, true);
    for (let i = 0; i < 2; i++)
      settle(
        db,
        b,
        new Map([
          [0, 1],
          [1, 2],
        ]),
        mode,
      );
  }
  const stats = modeStats(db, 24);
  assert.equal(stats.length, 6);
  for (const mode of ['bomb', 'spy']) {
    assert.deepEqual(
      { ...stats.find((r) => r.mode === mode) },
      { mode, games: 2, seconds: 186, timed: 2, participants: 4 },
    );
  }
  assert.deepEqual(
    db.many<object>('SELECT verified,won,kills FROM matches ORDER BY player').map((x) => ({ ...x })),
    [
      { verified: 1, won: 1, kills: 0 },
      { verified: 1, won: 0, kills: 9 },
    ],
  );
});
test('重复严重违规触发临时禁赛，事件合并且可重置', (t) => {
  const db = openDatabase(':memory:');
  db.run("INSERT INTO players(name,salt,verifier,created) VALUES('甲甲','','',0)");
  let kicked = 0;
  const log = audit(db, (id) => (kicked = id));
  t.after(() => {
    log.stop();
    db.raw.close();
  });
  for (let i = 0; i < 2; i++) {
    log.report(1, '输入序号异常');
    log.strike(1);
  }
  assert.equal(kicked, 0);
  log.clear(1);
  log.strike(1);
  assert.equal(kicked, 0);
  log.strike(1);
  log.strike(1);
  assert.equal(kicked, 1);
  assert.ok(db.one<{ banned_until: number }>('SELECT banned_until FROM players')!.banned_until > Date.now());
  assert.equal(log.recent().find((e) => e.reason === '输入序号异常')?.hits, 2);
});

test('按小时筛选对局，时长缺失不计入局均分母', (t) => {
  const db = openDatabase(':memory:');
  t.after(() => db.raw.close());
  const now = Date.UTC(2026, 9, 1, 9, 30);
  for (const [i, hours] of [0, 23, 24, 72, 168].entries()) {
    db.run(
      "INSERT INTO mode_sessions VALUES(?,'solo',?,3,?)",
      String(i),
      now - hours * 3600000,
      i === 0 ? null : 90,
    );
  }
  const summary = (hours: number) => modeStats(db, hours, now).find((r) => r.mode === 'solo')!;
  assert.deepEqual({ ...summary(24) }, { mode: 'solo', games: 2, participants: 6, timed: 1, seconds: 90 });
  assert.equal(summary(72).games, 3);
  assert.equal(summary(168).games, 4);
});

test('中途补位仅记录接管后的个人数据', (t) => {
  const db = openDatabase(':memory:');
  t.after(() => db.raw.close());
  db.run("INSERT INTO players(name,salt,verifier,created) VALUES('补位','','',0)");
  const b = new Battle(0, 1, () => {}, CAST, { map: 1, mode: 'solo', size: 3, online: true, seats: [{ p: 0 }] });
  const ai = b.fighters[1];
  ai.kills = 3;
  ai.total = 200;
  const inherited = new Map([[1, counters(ai)]]);
  ai.kills++;
  ai.total += 25;
  ai.rank = 1;
  b.rank = 2;
  settle(db, b, new Map([[1, 1]]), 'replacement', 90, false, inherited);
  assert.deepEqual({ ...db.many<object>('SELECT kills,damage FROM matches')[0] }, { kills: 1, damage: 25 });
});

test('分项违规等级独立衰减，解除后清零',async()=>{
  const {Levels}=await import('../src/anticheat/levels.ts');
  let time=0;
  const levels=new Levels(()=>time);
  assert.equal(levels.add(7,'格式'),1);
  assert.equal(levels.add(7,'席位'),1);
  assert.equal(levels.add(7,'格式'),2);
  time+=300000;
  assert.equal(levels.read(7,'格式'),1);
  assert.equal(levels.read(7,'席位'),0);
  levels.clear(7);
  assert.equal(levels.read(7,'格式'),0);
});
