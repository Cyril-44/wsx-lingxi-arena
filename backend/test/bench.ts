import { visibleFrame } from '../src/visibility';
import assert from 'node:assert/strict';
import { Battle } from '../../shared/battle.ts';
import { CAST } from '../../shared/powers.ts';
import { encodeWorld } from '../../shared/snapshot.ts';
import { FrameEncoder, FrameDecoder, packInput, numberedInput, type Frame } from '../../shared/protocol';

let count = 0,
  totalBytes = 0,
  commonBytes = 0,
  encodeMs = 0,
  decodeMs = 0,
  viewMs = 0;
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
console.log('application bytes per input (RTC / WebSocket at sequence 500)');
for (const [name, sample] of Object.entries({
  walk: { ...input, aim: null },
  aim: input,
  fire: { ...input, attack:true, aim:null, heading: Math.PI/3 },
  stick: { ...input, mx: 0.32, my: 0.77, aim: null },
  stickAim: { ...input, mx: 0.32, my: 0.77 },
  dash: { ...input, aim: null, keys: [' '] },
  cast: { ...input, keys: ['q'], casts: { q: input.aim } },
}))
  console.log(name, packInput(sample).length, numberedInput(packInput(sample), 500).length);
console.log('application bytes per receiving player');
for (const mode of ['solo', 'bomb', 'tower', 'spy', 'freight', 'duel','gift'] as const) {
  let random = seed;
  Math.random = () => (random = (Math.imul(1664525, random) + 1013904223) >>> 0) / 4294967296;
  const b = new Battle(0, 1, () => {}, CAST, {
    mode,
    size: mode === 'duel' ? 2 : mode==='gift'?4:5,
    online: true,
    map: mode==='gift'?9:1,
    seats: [{ p: 0 }, { p: 1 }],
  });
  const common = new FrameEncoder(),
    enc = new FrameEncoder(),
    dec = new FrameDecoder();
  let bytes = 0,
    frames = 0,
    rawBytes = 0,
    unfiltered = 0;
  for (let i = 0; i < 600 && !b.rank; i++) {
    for (let step = 0; step < 4; step++)
      b.step(1 / 60, { ...input, attack: true, mx: i % 120 < 60 ? 1 : -1 }, {});
    const full = encodeWorld(b, 0, 1);
    unfiltered += common.encode(JSON.parse(full), i * 4).length;
    const crop = performance.now();
    const frame: Frame = visibleFrame(b, 0, 1, full);
    viewMs += performance.now() - crop;
    rawBytes += Buffer.byteLength(full);
    const start = performance.now();
    const binary = enc.encode(frame, i * 4);
    encodeMs += performance.now() - start;
    const receive = performance.now();
    const decoded = dec.decode(binary);
    decodeMs += performance.now() - receive;
    assert.deepEqual(decoded, frame);
    bytes += binary.length;
    frames++;
  }
  assert.ok(bytes < rawBytes, mode + ' packet size exceeds uncompressed snapshots');
  commonBytes += unfiltered;
  totalBytes += bytes;
  count += frames;
  console.log(
    mode,
    frames,
    'frames',
    bytes,
    'bytes',
    (bytes / frames).toFixed(1),
    'bytes/frame',
    'full visibility',
    unfiltered,
  );
}
console.log('total', count, 'frames', totalBytes, 'bytes');
console.log('mean encode time (ms/frame)', (encodeMs / count).toFixed(3));

console.log(
  'whole world',
  commonBytes,
  'bytes, reduced',
  ((1 - totalBytes / commonBytes) * 100).toFixed(1) + '%',
);
console.log('mean filter / decode ms per frame', (viewMs / count).toFixed(3), (decodeMs / count).toFixed(3));
