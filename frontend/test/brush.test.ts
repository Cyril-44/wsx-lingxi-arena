import { test } from 'node:test';
import assert from 'node:assert/strict';
import { basic, configure, wire, standard, monoCaption, label, circle, glow, rect, INK } from '../src/render/brush.ts';

test('观察窗口和基础画布独立，线稿仅显示明确指定的黑白标签', () => {
  const text: string[] = [];
  const context = () =>
    ({
      fillText: (value: string) => text.push(value),
      beginPath() {},
      arc() {},
      fill() {},
      stroke() {},
      fillRect() {},
    }) as unknown as CanvasRenderingContext2D;
  const field = context(),
    lens = context();
  configure(field, wire);
  assert.equal(basic(lens), false);
  label(field, 'hidden', 0, 0, 10);
  monoCaption(field, 'Q', 0, 0, 14, 30);
  assert.equal(field.fillStyle, '#fff');
  monoCaption(field, '单挑', 0, 0, 14, 50, true);
  assert.equal(field.fillStyle, '#000');
  glow(field, 1, 2, 3, '#ffaa22');
  label(lens, 'detail', 0, 0, 10);
  circle(field, 2, 3, 4, '#5599dd', '#ee2233');
  assert.equal(field.strokeStyle, '#fff');
  assert.equal(field.fillStyle, '#000');
  rect(field, 1, 2, 3, 4, INK);
  assert.equal(field.fillStyle, '#000');
  configure(field, standard);
  label(field, 'normal', 0, 0, 10);
  assert.deepEqual(text, ['Q', '单挑', 'detail', 'normal']);
});
