import assert from 'node:assert/strict';
import test from 'node:test';
import { equipment } from '../../shared/tactics';
import { shopSections } from '../src/render/equipment';

test('每件装备都有独立图形，两个商店按模拟的购买编号显示', () => {
  const entries = shopSections.flatMap((section) => section.items);
  assert.equal(new Set(entries.map((item) => item.icon)).size, equipment.length);
  for (const { icon } of entries) assert.match(icon, /<path d="M.+"/);
  for (const mode of ['tower', 'bomb']) {
    const expected = equipment.flatMap((item, i) => (!item.mode || item.mode === mode ? [i] : []));
    const actual = entries.filter(({ id }) => !equipment[id].mode || equipment[id].mode === mode);
    assert.deepEqual(
      actual.map(({ id }) => id).sort((a, b) => a - b),
      expected,
    );
  }
});
