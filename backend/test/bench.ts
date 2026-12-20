import assert from 'node:assert/strict';
import { Battle } from '../../shared/battle.ts';
import { CAST } from '../../shared/powers.ts';
import { changes, encodeWorld } from '../../shared/snapshot.ts';
import { FrameEncoder, FrameDecoder, packInput, type Frame } from '../../shared/protocol';

// Measure application payloads, before WebSocket/TLS framing. Replay the same world in both codecs.
const seed = 2527;
const input = {
  mx: 1,
  my: 0,
  attack: false,
  sprint: false,
  interact: false,
  aim: { x: 1711.25, y: 994.5 },
  keys: [],
  casts: {},
};
console.log('input bytes', JSON.stringify({ type: 'input', ...input }).length, '->', packInput(input).length);
for (const mode of ['solo', 'bomb', 'tower', 'spy', 'freight'] as const) {
  let random = seed;
  Math.random = () => (random = (Math.imul(1664525, random) + 1013904223) >>> 0) / 4294967296;
  const b = new Battle(0, 1, () => {}, CAST, { mode, size: 5, online: true, map: 1, seats: [{ p: 0 }, { p: 1 }] });
  const enc = new FrameEncoder(),
    dec = new FrameDecoder();
  let prev: Frame | undefined,
    old = 0,
    bytes = 0,
    total = 0,
    fullAt = 0;
  for (let i = 0; i < 600 && !b.rank; i++) {
    for (let step = 0; step < 4; step++) b.step(1 / 60, { ...input, attack: true, mx: i % 120 < 60 ? 1 : -1 }, {});
    const full = encodeWorld(b, 0, 1);
    const frame: Frame = JSON.parse(full);
    const diff =
      prev && !b.rank && i - fullAt < 45
        ? JSON.stringify({ type: 'delta', patch: changes(prev, frame) ?? [] })
        : full;
    const text = diff.length < full.length ? diff : full;
    if (text === full) fullAt = i;
    const binary = enc.encode(frame, i * 4);
    assert.deepEqual(dec.decode(binary), frame);
    old += Buffer.byteLength(text);
    bytes += binary.length;
    total++;
    prev = frame;
  }
  console.log(mode, total, 'frames', old, '->', bytes, 'bytes', ((1 - bytes / old) * 100).toFixed(1) + '% saved');
}
