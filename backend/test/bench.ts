import assert from 'node:assert/strict';
import { Battle } from '../../shared/battle.ts';
import { CAST } from '../../shared/powers.ts';
import { encodeWorld } from '../../shared/snapshot.ts';
import { FrameEncoder, FrameDecoder, packInput, type Frame } from '../../shared/protocol';
import { deflateSync } from 'fflate';

// Reproduce the v2 baseline in the benchmark only, including its 13-byte header.
function changes(old: unknown, next: unknown): unknown[] | undefined {
  if (old === next) return undefined;
  const array = Array.isArray(next);
  if (
    !old ||
    !next ||
    typeof old !== 'object' ||
    typeof next !== 'object' ||
    Array.isArray(old) !== array ||
    (array
      ? !Array.isArray(old) || old.length !== next.length
      : Object.keys(old).length !== Object.keys(next).length)
  )
    return [next];
  const patch = [];
  for (const k of Object.keys(next)) {
    if (!Object.prototype.hasOwnProperty.call(old, k)) return [next];
    const diff = changes(Reflect.get(old, k), Reflect.get(next, k));
    if (diff) patch.push(array ? Number(k) : k, diff);
  }
  if (patch.length) return patch;
}

const encoder = new TextEncoder();
function baseline(prev: Frame | undefined, frame: Frame) {
  const body = prev ? (changes(prev, frame) ?? []) : frame;
  return 13 + deflateSync(encoder.encode(JSON.stringify(body)), { level: 1 }).length;
}
let before = 0,
  after = 0,
  count = 0,
  oldMs = 0,
  newMs = 0;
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
console.log('application bytes per input, v2 -> v3');
for (const [name, sample] of Object.entries({
  walk: { ...input, aim: null },
  aim: input,
  stick: { ...input, mx: 0.32, my: 0.77, aim: null },
  stickAim: { ...input, mx: 0.32, my: 0.77 },
  dash: { ...input, aim: null, keys: [' '] },
  cast: { ...input, keys: ['q'], casts: { q: input.aim } },
}))
  console.log(name, 8 + sample.keys.length * 5, '->', packInput(sample).length);
console.log('application bytes per receiving player, v2 -> v3');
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
  let prev: Frame | undefined,
    old = 0,
    bytes = 0,
    total = 0,
    fullAt = 0;
  for (let i = 0; i < 600 && !b.rank; i++) {
    for (let step = 0; step < 4; step++)
      b.step(1 / 60, { ...input, attack: true, mx: i % 120 < 60 ? 1 : -1 }, {});
    const full = encodeWorld(b, 0, 1);
    const frame: Frame = JSON.parse(full);
    const delta = prev && !frame.result && i - fullAt < 45;
    if (!delta) fullAt = i;
    const start = performance.now();
    old += baseline(delta ? prev : undefined, frame);
    const split = performance.now();
    const binary = enc.encode(frame, i * 4);
    newMs += performance.now() - split;
    oldMs += split - start;
    assert.deepEqual(dec.decode(binary), frame);
    bytes += binary.length;
    total++;
    prev = frame;
  }
  assert.ok(bytes < old, mode + ' bandwidth regression');
  before += old;
  after += bytes;
  count += total;
  console.log(
    mode,
    total,
    'frames',
    old,
    '->',
    bytes,
    'bytes',
    ((1 - bytes / old) * 100).toFixed(1) + '% saved',
  );
}

console.log(
  'total',
  count,
  'frames',
  before,
  '->',
  after,
  'bytes',
  ((1 - after / before) * 100).toFixed(1) + '% saved',
);
console.log('mean encode time (ms/frame)', (oldMs / count).toFixed(3), '->', (newMs / count).toFixed(3));
