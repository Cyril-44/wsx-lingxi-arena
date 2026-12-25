import { stop } from '../input.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ArenaRoom } from '../room.ts';
import { Receiver } from '../lockstep/receiver.ts';
import { batchID, decodeBatch } from '../lockstep/batch.ts';

// Simulated ordered transport with a retransmission stall, then a silent sender.
// No wall-clock sleeps. Only the room clock decides which tick receives input.
for (const [lo, hi] of [
  [0, 10],
  [30, 60],
  [80, 120],
  [150, 200],
  [250, 300],
])
  test('模拟 RTT ' + lo + '–' + hi + ' ms', () => {
    const client = new Receiver();
    let bufferedAmount = 0;
    const pending: { due: number; packet: Uint8Array }[] = [];
    const r = new ArenaRoom('ABCDEFGH', { mode: 'duel', size: 2, map: 0, level: 1 }, false);
    let now = 0,
      last = 0;
    const seat = r.join(
      {
        readyState: 1,
        get bufferedAmount() {
          return bufferedAmount;
        },
        send(packet) {
          if (typeof packet === 'string') return;
          last = Math.max(last, now + (now % 2 ? lo : hi) / 2 + (now >= 3600 && now < 3700 ? 130 : 0));
          pending.push({ due: last, packet });
        },
        close() {},
        terminate() {
          assert.fail();
        },
      },
      0,
    );
    r.launch();
    const start = r.next;
    let presses = 0,
      acks = 0;
    for (; now <= 5200; now += 5) {
      if (now === 3200 + hi / 2) {
        r.control(seat, { ...stop, attack: true, heading: -Math.PI / 2 }, start + now);
        r.control(seat, { ...stop, mx: 1 }, start + now + 1);
      }
      bufferedAmount = now >= 3850 && now < 4270 ? 20000 : 0;
      r.advance(start + now);
      while (pending.length && pending[0].due <= now) {
        const { packet } = pending.shift()!;
        if (packet[0] === batchID)
          for (const change of decodeBatch(packet, 2).steps) {
            const sample = change.inputs[0];
            if (sample?.keys.includes('strike')) {
              presses++;
              assert.ok(sample.casts.strike!.y < 0);
              acks = now - 3200;
            }
          }
        client.decode(packet);
      }
    }
    assert.equal(presses, 1);
    assert.ok(acks >= lo && acks <= hi + 85);
    assert.equal(client.replica.commands.held[0].attack, false);
    assert.equal(client.replica.commands.held[0].mx, 0);
    assert.ok(client.replica.tick >= 295);
  });
