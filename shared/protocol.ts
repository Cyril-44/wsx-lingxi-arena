import { equipment } from './tactics.ts';

export type Mode = 'solo' | 'tower' | 'bomb' | 'spy' | 'freight' | 'duel';
export type Options = { casual?: boolean; firstSide?: number; mode: Mode; size: number; map: number; level: number };
export type Config = Options & {
  online: true;
  directId?: string;
  assisted?: boolean;
  seats: ({ p: number | null; name?: string; away?: boolean; locked?: boolean } | null)[];
};
export type PublicRoom = Pick<Options, 'mode' | 'size' | 'level' | 'map'> & {
  code: string;
  players: number;
  playing: boolean;
  kind: 'competitive' | 'casual' | 'custom';
  rtc: boolean;
};
export type Hello =
  | { type: 'create'; options: Options; listed?: boolean }
  | { type: 'queue'; options: Options; p: number }
  | { type: 'join'; code: string }
  | { type: 'resume'; code: string; ticket: string; since?: number }
  | { type: 'directory' }
  | { type: 'presence' };
export type Command =
  | (Hello & { admission?: string; rules?: number; rtcOptIn?: boolean })
  | ({ type:'rtc'; id:string } & ({ step:'ready'|'fail' } | { step:'signal'; to:number; data:string }))
  | { type:'summary'; tick:number; digest:number; available:(number|null)[]; end:boolean }
  | { type: 'rematch'; ready: boolean }
  | { type: 'pick'; p: number }
  | { type: 'takeover'; slot: number }
  | { type: 'watch' | 'lock' | 'swap' | 'leave' | 'resync' }
  | { type: 'ping'; stamp: number }
  | { type: 'chat'; text: string; secret: boolean };
export type Notice =
  | { type:'prepare'; id:string; slot:number; config:Config }
  | { type:'signal'; id:string; from:number; data:string }
  | { type:'cancelRTC'|'commitRTC'; id:string }
  | { type: 'directory'; version:number; rooms: PublicRoom[] }
  | { type: 'directoryDelta'; version:number; rooms:PublicRoom[]; removed:string[] }
  | { type: 'liveChoices'; available: (number | null)[]; remaining: number }
  | { type: 'roster'; lockRemaining: number; rematch?: boolean; quick: boolean; code: string; ticket: string; slot: number; config: Config; remaining: number }
  | { type: 'votes'; ready: number; total: number; mine: boolean }
  | { type: 'begin'; spectator?: boolean; rematch?: boolean; code: string; ticket: string; quick: boolean; config: Config; slot: number; openingCarrier?: number }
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
export const lockMs = 60_000, startMs = 5_000;
export const quickLevel = 1;
export const holdMs = 180_000;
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
// Numbered inputs are at least two bytes. Probes have an independent 7-bit nonce.
export const probeByte=(nonce:number)=>128|(nonce&127);
// Input encoding. High nibble 0..8 covers the nine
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
