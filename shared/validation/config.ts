import { isMode, validSize } from '../modes.ts';
import { POWERS, LEVELS } from '../powers.ts';
import { supportsMap } from '../maps.ts';
import type { Options } from '../protocol.ts';
export const power = (p: number) => Number.isInteger(p) && p >= 0 && p < POWERS.length;
export function valid(o: Options) {
  return (
    o &&
    isMode(o.mode) &&
    (o.casual === undefined || typeof o.casual === 'boolean') &&
    (o.firstSide === undefined || [0, 1, 2].includes(o.firstSide)) &&
    Number.isInteger(o.level) &&
    !!LEVELS[o.level] &&
    supportsMap(o.mode, o.map) &&
    validSize(o.mode, o.size)
  );
}
