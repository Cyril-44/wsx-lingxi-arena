import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Timeline, initialClock, digest } from '../lockstep/timeline.ts';
import { Receiver } from '../lockstep/receiver.ts';
import { createGame, stepGame } from '../simulation/kernel.ts';
import { sample, setup, modes } from './scenario.ts';
import { checkpointID } from '../lockstep/batch.ts';
import { load } from '../lockstep/checkpoint.ts';

for (const mode of modes)
  test(mode + ' 掉线追帧、版本和摘要检查', () => {
    const config = setup(mode, false);
    if (mode === 'spy') return assert.throws(() => new Timeline(config, 25));
    const game = createGame(config, 25);
    const log = new Timeline(config, 25, false, true);
    let clock = initialClock(game);
    let peer = new Receiver();
    for (const packet of log.recover(0)) peer.decode(packet);
    for (let tick = 1; tick <= 1456 && !game.rank; tick++) {
      const inputs = log.take({ 0: sample('fire', tick, 0) }, log.initial);
      clock = stepGame(game, clock, inputs);
      if (tick % 4 && !game.rank) continue;
      const packet = log.flush(game, clock)!;
      peer.decode(packet);
      if ([124, 724, 964, 1444].includes(tick)) {
        const packets = log.recover(0);
        const wrong = packets[0].slice();
        wrong[1]++;
        assert.throws(() => new Receiver().decode(wrong));
        if (tick >= 720) {
          assert.equal(packets[1][0], checkpointID);
          assert.throws(() => load(packets[1].slice(0, 10)));
          const guest = new Receiver(false);
          guest.decode(packets[0]);
          assert.throws(() => guest.decode(packets[1]));
        }
        peer = new Receiver();
        for (const frame of packets) peer.decode(frame);
        assert.throws(() => peer.decode(packet));
      }
      if (tick % 180 === 0 || tick === 1456)
        assert.equal(
          digest(game, clock, tick, log.commands),
          digest(peer.replica.game!, peer.replica.clock, tick, peer.replica.commands),
        );
    }
  });
