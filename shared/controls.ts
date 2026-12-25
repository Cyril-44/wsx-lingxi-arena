// Input preferences never participate in the simulation or replays.
export const keyOrder = [
  'w',
  'a',
  's',
  'd',
  'j',
  'shift',
  ' ',
  'q',
  'e',
  'r',
  't',
  'f',
  'g',
  'b',
  '1',
  '2',
  '3',
  'c',
  'arrowright',
];
export const lensKeys = ['Backquote', 'Backslash', 'F2', 'F4'];
export const allowedBinding = (value: unknown): value is string =>
  typeof value === 'string' && /^(?:[a-z0-9]| |shift|arrowup|arrowdown|arrowleft|arrowright)$/.test(value);

export const pads = ['move', 'attack', 'q', 'e', 'r', 't', 'dodge', 'interact'] as const;
export type Pad = (typeof pads)[number];
// Coordinates are ten-thousandths of the viewport. Without a position the
// control keeps its default anchor, even after changing size or orientation.
export type Placement = { size: number; x?: number; y?: number };
export type TouchControls = { device: 'touch'; layout: Partial<Record<Pad, Placement>> };
export type KeyboardControls = { device: 'keyboard'; keys: Record<string, string>; lens: string };
export type Controls = KeyboardControls | TouchControls;
export const minSize = 75,
  maxSize = 145;
export const defaultKeyboard = (): KeyboardControls => ({
  device: 'keyboard',
  keys: Object.fromEntries(keyOrder.map((k) => [k, k])),
  lens: lensKeys[0],
});
export const defaultTouch = (): TouchControls => ({ device: 'touch', layout: {} });

const record = (o: unknown): o is Record<string, unknown> =>
  !!o && typeof o === 'object' && !Array.isArray(o);
const between = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

export function validControls(data: unknown): data is Controls {
  if (!record(data)) return false;
  if (data.device === 'keyboard') {
    const { keys, lens } = data;
    return (
      Object.keys(data).length === 3 &&
      typeof lens === 'string' &&
      lensKeys.includes(lens) &&
      record(keys) &&
      Object.keys(keys).length === keyOrder.length &&
      keyOrder.every((k) => allowedBinding(keys[k])) &&
      new Set(Object.values(keys)).size === keyOrder.length
    );
  }
  return (
    data.device === 'touch' &&
    Object.keys(data).length === 2 &&
    record(data.layout) &&
    Object.entries(data.layout).every(
      ([key, p]) =>
        pads.some((id) => id === key) &&
        record(p) &&
        between(p.size, minSize, maxSize) &&
        (Object.keys(p).length === 1 ||
          (Object.keys(p).length === 3 && between(p.x, 0, 10000) && between(p.y, 0, 10000))),
    )
  );
}
