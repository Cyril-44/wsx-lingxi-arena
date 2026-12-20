import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeDelta, decodeDelta } from '../delta.ts';
import { FrameEncoder, FrameDecoder } from '../protocol.ts';

test('差量精确恢复负数、字段顺序、数组增减与字面值', () => {
  let previous: object = { values: [], info: null };
  let current = previous;
  const levels = Array.from({ length: 160 }, (_, i) => [i, i / 100, null]);
  for (const next of [
    { values: levels, info: { x: -1.31, y: 1 } },
    { values: levels.slice(0, 137), info: { y: 2, x: -1.31 } },
    { values: [...levels.slice(0, 136), [1.23456789, -9999999999, '分身']], info: { y: 0.08, x: -1.32 } },
    { values: [], info: { y: false, x: 0 } },
    { values: [], info: { y: false, x: 0 } },
  ]) {
    const bytes = encodeDelta(previous, next);
    const restored = decodeDelta(current, bytes) as object;
    assert.deepEqual(current, previous);
    assert.deepEqual(restored, next);
    current = restored;
    previous = next;
  }
});

test('拒绝截断、越界、稀疏追加和尾随字节，错误包不会修改基准', () => {
  const base = { a: 1, b: [2, 3] };
  const bytes = encodeDelta(base, { a: 2, b: [1, 3, 5] });
  for (let i = 0; i < bytes.length; i++) assert.throws(() => decodeDelta(base, bytes.subarray(0, i)));
  for (const invalid of [
    [...bytes, 1],
    [1, 3, 4, 0],
    [2, 0, 0],
    [1, 2, 2, 3, 0, 0],
    [255, 255, 255, 255, 255],
  ]) {
    assert.throws(() => decodeDelta(base, Uint8Array.from(invalid)));
  }
  assert.deepEqual(base, { a: 1, b: [2, 3] });
});

test('短增量直接发送，损坏包后仍能用原有基准继续解码', () => {
  const encoder = new FrameEncoder(),
    decoder = new FrameDecoder();
  const frame = (time: number) => ({ type: 'frame' as const, people: [[time]], state: { time }, result: null });
  decoder.decode(encoder.encode(frame(1), 0));
  const bytes = encoder.encode(frame(1.01), 4);
  assert.equal(new DataView(bytes.buffer).getUint32(9), bytes.length - 13);
  const bad = bytes.slice();
  bad[bad.length - 1] = 1;
  assert.throws(() => decoder.decode(bad));
  assert.deepEqual(decoder.decode(bytes), frame(1.01));
});
