import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityTracker, playing } from '../src/game-activity';

test('activity follows host type, not the game server transport, and hides private roles', () => {
  const quick = { quick: true };
  assert.deepEqual(playing('solo', 0, null), { kind: 'practice', mode: 'solo', power: 0 });
  assert.equal(playing('tower', 1, quick).kind, 'competitive');
  assert.equal(playing('tower', 1, { ...quick, config: { casual: true } }).kind, 'casual');
  assert.equal(playing('duel', 1, { quick: false }).kind, 'custom');
  assert.equal(playing('tower', 1, { quick: false, privateRoom:true }).kind, 'private');
  for (const quick of [true, false])
    assert.equal(playing('bomb', 4, { quick, direct: {} }).kind, 'rtc');
  assert.deepEqual(playing('spy', 18, { quick: false }), { kind: 'custom', mode: 'spy' });
  assert.deepEqual(playing('duel', 23, { ...quick, spectator: true }),
    { kind: 'competitive', mode: 'duel', spectator: true });
});

test('activity retries the latest transition only, and restores an ongoing game after renewal', () => {
  let requests = 0;
  const tracker = activityTracker(() => requests++);
  tracker.newSession();
  tracker.update(null);
  assert.equal(requests, 0);
  tracker.update(playing('solo', 6, null));
  const start = tracker.pending();
  assert.equal(requests, 1);
  tracker.acknowledge(start);
  assert.equal(tracker.pending(), undefined);
  tracker.newSession();
  assert.equal(requests, 2);
  assert.deepEqual(tracker.pending(), start);
  tracker.update(null);
  tracker.acknowledge(start);
  assert.deepEqual(tracker.pending(), { revision: 2, game: null });
  tracker.acknowledge(tracker.pending());
  tracker.newSession();
  assert.equal(requests, 3);
  assert.equal(tracker.pending(), undefined);
});
