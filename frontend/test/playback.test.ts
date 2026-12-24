import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Playback } from '../src/network/playback.ts';
import { Timeline } from '../../shared/lockstep/timeline.ts';
import { setup } from '../../shared/test/scenario.ts';
import { createGame, stepGame } from '../../shared/simulation/kernel.ts';

test('丢失一个批次后请求恢复并继续处理后续批次', () => {
  const config = setup('duel', true),
    game = createGame(config, 37);
  const log = new Timeline(config, 37, false);
  let requests = 0,
    frames = 0,
    clock = 3;
  const playback = new Playback(
    true,
    () => true,
    () => frames++,
    (m) => {
      assert.equal(m.type, 'resync');
      requests++;
    },
    () => assert.fail(),
  );
  for (const data of log.recover(0)) playback.push(data);
  function batch() {
    for (let i = 0; i < 4; i++) clock = stepGame(game, clock, log.take({}, 3));
    return log.flush(game, clock)!;
  }
  batch();
  playback.push(batch());
  assert.equal(requests, 1);
  for (const packet of log.recover(0)) playback.push(packet);
  playback.push(batch());
  assert.equal(frames, 3);
  assert.equal(requests, 1);
});

test('休闲转发从本机检查点追帧，缓存写入失败也不会打断播放', () => {
  const log = new Timeline(setup('duel', true), 91, true);
  let point: Uint8Array | undefined;
  let frames = 0;
  function client(local?: Uint8Array) {
    return new Playback(true, () => true, () => frames++, (message) => {
      assert.equal(message.type, 'summary');
    }, () => assert.fail(), {
      local,
      put(tick, data) {
        assert.equal(tick, 720);
        point = data;
        throw Error('Storage unavailable');
      },
    });
  }
  const live = client();
  live.push(log.recover(0)[0]);
  for (let i = 0; i < 181; i++) {
    for (let j = 0; j < 4; j++) log.take({}, log.initial);
    live.push(log.flush(undefined, 0)!);
  }
  assert.ok(point);
  assert.equal(frames, 182);
  const resumed = client(point);
  for (const packet of log.recover(0, 720)) resumed.push(packet);
  assert.equal(frames, 183);
});
