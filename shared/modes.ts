import type { Mode } from './protocol.ts';

export const modeNames: Record<Mode, string> = {
  solo: '个人乱斗',
  bomb: '爆破',
  tower: '推塔',
  spy: '卧底',
  freight: '亡命快递',
};

export function isMode(value: unknown): value is Mode {
  return typeof value === 'string' && Object.hasOwn(modeNames, value);
}
