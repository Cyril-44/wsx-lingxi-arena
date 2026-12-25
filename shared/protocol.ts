import { deflateSync, inflateSync } from 'fflate';
import { encodeDelta, decodeDelta } from './delta.ts';
import { equipment } from './tactics.ts';

export type Mode = 'solo' | 'tower' | 'bomb' | 'spy' | 'freight' | 'duel' | 'gift';
export type Options = { casual?: boolean; firstSide?: number; mode: Mode; size: number; map: number; level: number };
export type DuelScore = { wins: [number, number]; draws: number; local?: boolean };
export function afterDuel(score: DuelScore, winner: number | null): DuelScore {
  return { ...score, wins: [score.wins[0] + +(winner === 0), score.wins[1] + +(winner === 1)],
    draws: score.draws + +(winner === -1) };
}
export type Config = Options & {
  duelScore?: DuelScore;
  online: true;
  rotation?: number;
  opponent?: string;
  resultId?: string;
  directId?: string;
  assisted?: boolean;
  seats: ({ p: number | null; name?: string; away?: boolean; look?: import('./festival').Look; crystals?: number; mastery?: number; points?: number; feat?: boolean } | null)[];
};
export type PublicRoom = Pick<Options, 'mode' | 'size' | 'level' | 'map'> & {
  code: string;
  players: number;
  playing: boolean;
  kind: 'competitive' | 'casual' | 'custom';
  rtc: boolean;
};
export type Hello =
  | { type: 'create'; options: Options; listed?: boolean; opponent?: string }
  | { type: 'queue'; options: Options; maxWait: number; p: number }
  | { type: 'join'; code: string }
  | { type: 'resume'; code: string; ticket: string }
  | { type: 'directory' }
  | { type: 'presence' };
export type Command =
  | (Hello & { admission?: string; rules?: number; autoRTC?: boolean })
  | ({ type:'rtc'; id:string } & ({ step:'ready'|'fail' } | { step:'signal'; to:number; data:string }))
  | { type:'summary'; tick:number; digest:number; available:(number|null)[]; end:boolean }
  | { type: 'pick'; p: number }
  | { type: 'again'; choice: 'keep' | 'pick' | 'swap' }
  | { type: 'swap' | 'launch' | 'leave' | 'resync' }
  | { type: 'ping'; stamp: number }
  | { type: 'chat'; text: string; secret: boolean };
export type Notice =
  | { type: 'rematch'; ready: number; total: number; pick: boolean; swap: boolean }
  | { type:'prepare'; id:string; slot:number; config:Config }
  | { type:'signal'; id:string; from:number; data:string }
  | { type:'cancelRTC'|'commitRTC'; id:string }
  | { type: 'directory'; rooms: PublicRoom[] }
  | { type: 'roster'; quick: boolean; code: string; ticket: string; slot: number; config: Config; remaining: number }
  | { type: 'begin'; code: string; ticket: string; quick: boolean; config: Config; slot: number; openingCarrier?: number }
  | { type: 'chat'; slot: number; text: string; secret: boolean }
  | { type: 'error'; message: string }
  | { type: 'taken'; message: string }
  | { type: 'pong'; stamp: number }
  | { type: 'count'; count: number };

export const capacity = ({ mode, size }: Pick<Options, 'mode' | 'size'>) =>
  mode === 'duel' ? 2 : mode === 'freight' ? 10 : mode === 'solo' ? 8 : mode === 'spy' ? size : 2 * size;
export const chatText = (s: unknown) =>
  typeof s === 'string' && s.length <= 80
    ? s.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, ' ').trim()
    : '';
// Queue wait is in seconds. Admission, not the client clock, starts the timer.
export const matchWait = { min: 5, max: 60, default: 15 } as const;
export const quickLevel = 1;
export const holdMs = 180_000;
export const FullID = 2,
  DeltaID = 3;
type Point = { x: number; y: number };
export interface Input {
  mx: number;
  my: number;
  attack: boolean;
  sprint: boolean;
  interact: boolean;
  aim: Point | null;
  heading?: number;
  keys: string[];
  casts: Record<string, Point | null>;
}
// Direction codes occupy [-32768, -18369], disjoint from legal x values [-17600, 17600].
const halfTurn = 7200;
const dueEast = -32768 + halfTurn;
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
  'strike',
];
if (actions.length > 128) throw Error('Action codes must fit seven bits');
const axis = (v: number) => Math.round(Math.min(1, Math.max(-1, v || 0)) * 127);
function putPoint(view: DataView, offset: number, target: Point) {
  for (const value of [target.x, target.y]) {
    view.setInt16(offset, Math.round(Math.max(-4400, Math.min(4400, value)) * 4));
    offset += 2;
  }
}
function point(view: DataView, offset: number) {
  const x = view.getInt16(offset),
    y = view.getInt16(offset + 2);
  if (Math.abs(x) > 17600 || Math.abs(y) > 17600) throw Error('Invalid point');
  return { x: x / 4, y: y / 4 };
}
// Client binary packets are always input. High nibble 0..8 covers the nine
// keyboard vectors (including idle), 9 adds two signed analog axes.
const analog = 9;
export function packInput(input: Input) {
  const keys = [...new Set(input.keys)].filter((k) => actions.includes(k));
  const x = axis(input.mx),
    y = axis(input.my);
  const dir = x % 127 || y % 127 ? analog : 4 + x / 127 + 3 * (y / 127);
  let offset = dir === analog ? 3 : 1;
  const aimSize = input.heading != null ? 2 : input.aim ? 4 : 0;
  const length = offset + aimSize + keys.reduce((n, k) => n + (input.casts[k] ? 5 : 1), 0);
  const data = new Uint8Array(length),
    v = new DataView(data.buffer);
  data[0] = (dir << 4) | +input.attack | (+input.sprint << 1) | (+input.interact << 2) | (aimSize ? 8 : 0);
  if (dir === analog) {
    v.setInt8(1, x);
    v.setInt8(2, y);
  }
  if (input.heading != null) {
    if (!Number.isFinite(input.heading) || Math.abs(input.heading) > Math.PI) throw Error('Invalid heading');
    const turn = Math.round(input.heading * halfTurn / Math.PI);
    v.setInt16(offset, dueEast + (turn === halfTurn ? -halfTurn : turn));
    offset += 2;
  } else if (input.aim) {
    putPoint(v, offset, input.aim);
    offset += 4;
  }
  for (const key of keys) {
    const target = input.casts[key];
    data[offset++] = actions.indexOf(key) | (target ? 128 : 0);
    if (target) {
      putPoint(v, offset, target);
      offset += 4;
    }
  }
  return data;
}
export function unpackInput(data: Uint8Array): Input {
  const v = new DataView(data.buffer, data.byteOffset, data.length);
  const flags = data[0],
    dir = flags >>> 4;
  if (!data.length || data.length > 7 + actions.length * 5 || dir > analog) throw Error('Invalid input');
  let offset = 1;
  let mx = (dir % 3) - 1,
    my = Math.floor(dir / 3) - 1;
  if (dir === analog) {
    mx = v.getInt8(offset++) / 127;
    my = v.getInt8(offset++) / 127;
    if (mx < -1 || my < -1) throw Error('Invalid axis');
  }
  const directional = !!(flags & 8) && v.getInt16(offset) < dueEast + halfTurn;
  const heading = directional ? (v.getInt16(offset) - dueEast) * Math.PI / halfTurn : undefined;
  const aim = (flags & 8) && !directional ? point(v, offset) : null;
  offset += directional ? 2 : aim ? 4 : 0;
  const keys: string[] = [],
    casts: Input['casts'] = {};
  while (offset < data.length) {
    const action = data[offset++],
      key = actions[action & 127];
    if (!key || keys.includes(key)) throw Error('Invalid action');
    keys.push(key);
    casts[key] = action & 128 ? point(v, offset) : null;
    if (action & 128) offset += 4;
  }
  return { mx, my, attack: !!(flags & 1), sprint: !!(flags & 2), interact: !!(flags & 4), aim, ...(directional ? { heading } : {}), keys, casts };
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
    const raw = delta ? encodeDelta(this.last!, frame) : encoder.encode(JSON.stringify(frame));
    if (raw.length > maxFrame) throw Error('Oversized world');
    // Equal payload and raw lengths identify an uncompressed packet.
    const compressed = raw.length < 96 ? raw : deflateSync(raw, { level: delta ? 1 : 4 });
    const payload = compressed.length < raw.length ? compressed : raw;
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
    if (![FullID, DeltaID].includes(data[0]) || (data[0] === FullID && base !== 0))
      throw Error('Invalid opcode');
    const payload = data.subarray(13);
    if (payload.length > size) throw Error('Invalid payload');
    const bytes = payload.length === size ? payload : inflateSync(payload, { out: new Uint8Array(size + 1) });
    if (bytes.length !== size) throw Error('Truncated frame');
    const frame = data[0] === FullID ? JSON.parse(decoder.decode(bytes)) : decodeDelta(this.last!, bytes);
    if (frame?.type !== 'frame' || !Array.isArray(frame.people) || !Number.isFinite(frame.state?.time))
      throw Error('Invalid world');
    this.last = frame;
    this.tick = tick;
    // Rendering and prediction must never mutate a future delta baseline.
    return structuredClone(frame);
  }
}

// Ordered WebSocket input stream. The counter advances only for frames actually sent.
export function numberedInput(payload: Uint8Array, serial: number) {
  const prefix = [];
  do {
    const n = serial & 127;
    serial >>>= 7;
    prefix.push(serial ? n | 128 : n);
  } while (serial);
  const data = new Uint8Array(prefix.length + payload.length);
  data.set(prefix);
  data.set(payload, prefix.length);
  return data;
}
export function readInput(data: Uint8Array, expected: number) {
  let serial = 0;
  for (let i = 0; i < 5 && i < data.length; i++) {
    const n = data[i];
    serial += (n & 127) * 2 ** (7 * i);
    if (n < 128) {
      if ((i && n === 0) || serial !== expected) return null;
      return unpackInput(data.subarray(i + 1));
    }
  }
  throw Error('Invalid serial');
}
