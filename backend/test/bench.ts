import assert from 'node:assert/strict';
import { Battle } from '../../shared/battle.ts';
import { CAST } from '../../shared/powers.ts';
import { encodeWorld } from '../../shared/snapshot.ts';
import { FrameEncoder, FrameDecoder, packInput, type Frame } from '../../shared/protocol';

let count = 0, totalBytes = 0, encodeMs = 0;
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
console.log('application bytes per input');
for (const [name, sample] of Object.entries({
  walk: { ...input, aim: null },
  aim: input,
  stick: { ...input, mx: 0.32, my: 0.77, aim: null },
  stickAim: { ...input, mx: 0.32, my: 0.77 },
  dash: { ...input, aim: null, keys: [' '] },
  cast: { ...input, keys: ['q'], casts: { q: input.aim } },
}))
  console.log(name, packInput(sample).length);
console.log('application bytes per receiving player');
for (const mode of ['solo', 'bomb', 'tower', 'spy', 'freight'] as const) {
  let random = seed;
  Math.random = () => (random = (Math.imul(1664525, random) + 1013904223) >>> 0) / 4294967296;
  const b = new Battle(0, 1, () => {}, CAST, {
    mode,
    size: 5,
    online: true,
    map: 1,
    seats: [{ p: 0 }, { p: 1 }],
  });
  const enc = new FrameEncoder(),
    dec = new FrameDecoder();
  let bytes = 0, frames = 0, rawBytes = 0;
  for (let i = 0; i < 600 && !b.rank; i++) {
    for (let step = 0; step < 4; step++)
      b.step(1 / 60, { ...input, attack: true, mx: i % 120 < 60 ? 1 : -1 }, {});
    const full = encodeWorld(b, 0, 1);
    const frame: Frame = JSON.parse(full);
    rawBytes += Buffer.byteLength(full);
    const start = performance.now();
    const binary = enc.encode(frame, i * 4);
    encodeMs += performance.now() - start;
    assert.deepEqual(dec.decode(binary), frame);
    bytes += binary.length;
    frames++;
  }
  assert.ok(bytes < rawBytes, mode + ' packet size exceeds uncompressed snapshots');
  totalBytes += bytes;
  count += frames;
  console.log(mode, frames, 'frames', bytes, 'bytes', (bytes / frames).toFixed(1), 'bytes/frame');
}
console.log('total', count, 'frames', totalBytes, 'bytes');
console.log('mean encode time (ms/frame)', (encodeMs / count).toFixed(3));
