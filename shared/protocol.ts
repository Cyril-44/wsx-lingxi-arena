import { deflateSync, inflateSync } from 'fflate';
import { changes, applyChanges } from './snapshot.ts';
import { equipment } from './tactics.ts';

export type Mode = 'solo' | 'tower' | 'bomb' | 'spy' | 'freight';
export type Options = { firstSide?: number; mode: Mode; size: number; map: number; level: number };
export type Config = Options & {
  online: true;
  seats: ({ p: number | null; away?: boolean } | null)[];
  minimum: number;
};
export type Hello =
  | { type: 'create'; options: Options }
  | { type: 'queue'; options: Options; minimum: number; p: number }
  | { type: 'join'; code: string }
  | { type: 'resume'; code: string; ticket: string }
  | { type: 'presence' };
export type Command =
  | (Hello & { admission?: string })
  | { type: 'pick'; p: number }
  | { type: 'swap' | 'launch' | 'leave' | 'resync' }
  | { type: 'ping'; stamp: number }
  | { type: 'chat'; text: string; secret: boolean };
export type Notice =
  | { type: 'roster'; code: string; ticket: string; slot: number; config: Config; remaining: number }
  | { type: 'begin'; config: Config; slot: number; openingCarrier?: number }
  | { type: 'chat'; slot: number; text: string; secret: boolean }
  | { type: 'error'; message: string }
  | { type: 'taken'; message: string }
  | { type: 'pong'; stamp: number }
  | { type: 'count'; count: number };

export const capacity = ({ mode, size }: Pick<Options, 'mode' | 'size'>) =>
  mode === 'freight' ? 10 : mode === 'solo' ? 8 : mode === 'spy' ? size : 2 * size;
export const chatText = (s: unknown) =>
  typeof s === 'string' && s.length <= 80
    ? s.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, ' ').trim()
    : '';
export const holdMs = 180_000;
export const path = '/rooms/v2';
export const InputID = 1,
  FullID = 2,
  DeltaID = 3;
type Point = { x: number; y: number };
export interface Input {
  mx: number;
  my: number;
  attack: boolean;
  sprint: boolean;
  interact: boolean;
  aim: Point | null;
  keys: string[];
  casts: Record<string, Point | null>;
}
const actions = [
  'q',
  'e',
  'r',
  't',
  ' ',
  'g',
  '1',
  '2',
  '3',
  'ready',
  'storySupply',
  'abstain',
  'skipTalk',
  ...Array.from({ length: 10 }, (_, i) => 'vote' + i),
  ...Array.from({ length: 6 }, (_, i) => 'trick' + i),
  ...equipment.map((_, i) => 'buy' + i),
  'deal1',
  'deal2',
];
const axis = (v: number) => Math.round(Math.min(1, Math.max(-1, v || 0)) * 127);
function putPoint(view: DataView, offset: number, point?: Point | null) {
  for (const value of [point?.x, point?.y]) {
    view.setInt16(offset, value == null ? -32768 : Math.round(Math.max(-4400, Math.min(4400, value)) * 4));
    offset += 2;
  }
}
function point(view: DataView, offset: number) {
  const x = view.getInt16(offset),
    y = view.getInt16(offset + 2);
  if (x === -32768 && y === -32768) return null;
  if (Math.abs(x) > 17600 || Math.abs(y) > 17600) throw Error('Invalid point');
  return { x: x / 4, y: y / 4 };
}
// One ordered WebSocket message per input. Each extra action has its own optional target.
export function packInput(input: Input) {
  const keys = [...new Set(input.keys)].filter((k) => actions.includes(k));
  const data = new Uint8Array(8 + 5 * keys.length),
    v = new DataView(data.buffer);
  data.set([
    InputID,
    +input.attack | (+input.sprint << 1) | (+input.interact << 2),
    axis(input.mx),
    axis(input.my),
  ]);
  putPoint(v, 4, input.aim);
  keys.forEach((k, i) => {
    data[8 + 5 * i] = actions.indexOf(k);
    putPoint(v, 9 + 5 * i, input.casts[k]);
  });
  return data;
}
export function unpackInput(data: Uint8Array): Input {
  const v = new DataView(data.buffer, data.byteOffset, data.length);
  if (
    data[0] !== InputID ||
    data.length < 8 ||
    data.length > 8 + actions.length * 5 ||
    (data.length - 8) % 5 ||
    data[1] > 7 ||
    data[2] === 128 ||
    data[3] === 128
  )
    throw Error('Invalid input');
  const keys: string[] = [],
    casts: Input['casts'] = {};
  for (let i = 8; i < data.length; i += 5) {
    const k = actions[data[i]];
    if (!k || keys.includes(k)) throw Error('Invalid action');
    keys.push(k);
    casts[k] = point(v, i + 1);
  }
  return {
    mx: v.getInt8(2) / 127,
    my: v.getInt8(3) / 127,
    attack: !!(data[1] & 1),
    sprint: !!(data[1] & 2),
    interact: !!(data[1] & 4),
    aim: point(v, 4),
    keys,
    casts,
  };
}

export type Frame = { type: 'frame'; people: unknown[][]; state: { time: number }; result: number[] | null };
const encoder = new TextEncoder(),
  decoder = new TextDecoder('utf-8', { fatal: true });
const maxFrame = 512 * 1024;
// Header (big endian): opcode, server tick, baseline tick, uncompressed byte count.
// Unreliable transport is not required. A skipped send never advances a connection's baseline.
export class FrameEncoder {
  private last?: Frame;
  private tick = 0;
  private fullAt = 0;
  reset() {
    this.last = undefined;
  }
  // The optional cache lives for one public frame only. Private views never share it.
  encode(frame: Frame, tick: number, cache?: Map<Frame | null, Uint8Array>) {
    const delta = this.last && !frame.result && tick - this.fullAt < 180;
    // A reconnect can send a different full view in the same tick as a drop.
    // Share a delta only when the actual previous public snapshot was identical.
    const key = delta ? this.last! : null;
    let data = cache?.get(key);
    if (!data) {
      data = this.packet(frame, tick, !!delta);
      cache?.set(key, data);
    }
    if (!delta) this.fullAt = tick;
    this.last = frame;
    this.tick = tick;
    return data;
  }
  private packet(frame: Frame, tick: number, delta: boolean) {
    const raw = encoder.encode(JSON.stringify(delta ? (changes(this.last, frame) ?? []) : frame));
    if (raw.length > maxFrame) throw Error('Oversized world');
    const payload = deflateSync(raw, { level: 1 });
    const data = new Uint8Array(payload.length + 13),
      v = new DataView(data.buffer);
    data[0] = delta ? DeltaID : FullID;
    v.setUint32(1, tick);
    v.setUint32(5, delta ? this.tick : 0);
    v.setUint32(9, raw.length);
    data.set(payload, 13);
    return data;
  }
}
export class FrameDecoder {
  private tick = 0;
  private last?: Frame;
  decode(data: Uint8Array): Frame | undefined {
    const v = new DataView(data.buffer, data.byteOffset, data.length);
    const tick = v.getUint32(1),
      base = v.getUint32(5),
      size = v.getUint32(9);
    if (size > maxFrame || !size || data.length > maxFrame + 1024) throw Error('Invalid size');
    if (data[0] === DeltaID && (!this.last || base !== this.tick)) return;
    if (![FullID, DeltaID].includes(data[0]) || (data[0] === FullID && base !== 0)) throw Error('Invalid opcode');
    const bytes = inflateSync(data.subarray(13), { out: new Uint8Array(size) });
    if (bytes.length !== size) throw Error('Truncated frame');
    const value = JSON.parse(decoder.decode(bytes));
    const frame = data[0] === FullID ? value : applyChanges(this.last, value);
    if (frame?.type !== 'frame' || !Array.isArray(frame.people) || !Number.isFinite(frame.state?.time))
      throw Error('Invalid world');
    this.last = frame;
    this.tick = tick;
    // Rendering and prediction must never mutate a future delta baseline.
    return structuredClone(frame);
  }
}
