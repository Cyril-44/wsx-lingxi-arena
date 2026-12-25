import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BattleRoom as Room } from '../src/rooms/host';

test('休闲仅转发，席位报告一致才开放补位，分歧不处罚也不结算', () => {
  const r = new Room('ABCDEFGH', { mode: 'tower', map: 1, size: 3, level: 1, casual: true }, true);
  const link = () => ({ readyState: 1, bufferedAmount: 0, send() {}, close() {}, terminate() {} });
  const a = r.join(link(), 0),
    b = r.join(link(), 1);
  a.playerId = 1;
  b.playerId = 2;
  r.launch();
  assert.equal(r.game, undefined);
  assert.equal(r.timeline?.relay, true);
  r.advance(r.next + 51);
  const report = {
    type: 'summary' as const,
    tick: 4,
    digest: 1,
    available: [null, null, 3, 4, 5, 6],
    end: false,
  };
  r.summary(a, report, 1);
  assert.equal(r.choices()[2], null);
  r.summary(b, { ...report, digest: 2 }, 1);
  assert.equal(r.choices()[2], null);
  assert.equal(r.finished, 0);
  r.advance(r.next + 51);
  for (const s of [a, b]) r.summary(s, { ...report, tick: 8 }, 2);
  assert.equal(r.choices()[2], 3);
  assert.equal(r.takeSlot(link(), 3, 2).slot, 2);
  assert.equal(r.choices()[2], null);
});
