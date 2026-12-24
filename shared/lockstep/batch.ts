import { packInput, unpackInput, type Input } from '../protocol.ts';
import type { Inputs } from '../simulation/kernel.ts';

export const startID = 4,
  batchID = 5,
  checkpointID = 6;
export type Change = { inputs: Inputs; control?: number };
export type Batch = { first: number; steps: Change[]; digest?: number; final: boolean };
const valid = (condition: boolean) => {
  if (!condition) throw Error('Invalid command batch');
};

// Absolute first tick plus offset identifies each step. Each seat has at most
// one sample per step, so (tick, slot, action) also identifies a discrete intent.
// A baseline is the confirmed held state immediately before the first tick.
// Discrete actions are never inherited. A change of control invalidates references.
// Only cache canonical objects owned by Commands. Callers may mutate raw samples.
const canonicalBytes = new WeakMap<Input, Uint8Array>();
function packed(input: Input) {
  return canonicalBytes.get(input) ?? packInput(input);
}
function references(base: Inputs) {
  const prior = new Map<number, Uint8Array>();
  let reset = false;
  return {
    clear() {
      reset = true;
      prior.clear();
    },
    get(id: number) {
      return prior.get(id) ?? (!reset && base[id]?.heading != null ? packed(base[id]) : undefined);
    },
    set(id: number, data: Uint8Array) {
      prior.set(id, data);
    },
  };
}
export function encodeBatch(batch: Batch, base: Inputs = {}) {
  const { first, steps, digest, final } = batch;
  valid(Number.isInteger(first) && first >= 0 && first < 0x1000000 && steps.length > 0 && steps.length <= 4);
  const out = [
    batchID,
    first >>> 16,
    (first >>> 8) & 255,
    first & 255,
    (steps.length - 1) | (final ? 4 : 0) | (digest == null ? 0 : 8),
  ];
  const word = (n: number) => out.push((n >>> 8) & 255, n & 255);
  // Repeated movement with a changing shot heading needs only the two
  // direction bytes. The high bit marks a heading relative to the previous confirmed input.
  const prior = references(base);
  // At 30 Hz a seat normally changes on alternate 60 Hz ticks.
  const masks: number[] = [],
    positions: number[] = [];
  steps.forEach(({ inputs, control }, offset) => {
    const slots = Object.keys(inputs).map(Number);
    if (!slots.length && control == null) return;
    out[4] |= 16 << offset;
    let mask = 0;
    for (const id of slots) {
      valid(Number.isInteger(id) && id >= 0 && id < 10);
      mask |= 1 << id;
    }
    if (control == null && mask === masks[offset - 2]) {
      out[positions[offset - 2]] |= 8;
    } else {
      positions[offset] = out.length;
      if (control == null) masks[offset] = mask;
      word(mask | (control == null ? 0 : 1024));
    }
    if (control != null) {
      valid(Number.isInteger(control) && control >= 0 && control < 1024);
      word(control);
      prior.clear();
    }
    for (const id of slots) {
      const bytes = packed(inputs[id]);
      valid(bytes.length <= 255);
      const old = prior.get(id);
      const prefix = bytes[0] >>> 4 === 9 ? 3 : 1;
      if (
        old &&
        inputs[id].heading != null &&
        bytes.length === prefix + 2 &&
        old.length === bytes.length &&
        old.subarray(0, prefix).every((v, i) => bytes[i] === v)
      ) {
        out.push(bytes[prefix], bytes[prefix + 1]);
      } else {
        // 128+ is reserved for direction-only changes. Larger commands
        // use a zero escape followed by their original unsigned length.
        if (bytes.length >= 128) out.push(0);
        out.push(bytes.length, ...bytes);
      }
      prior.set(id, bytes);
    }
  });
  if (digest != null) {
    word(digest >>> 16);
    word(digest);
  }
  return Uint8Array.from(out);
}
export function decodeBatch(data: Uint8Array, count: number, base: Inputs = {}): Batch {
  valid(
    data.length >= 5 &&
      data.length <= 10305 &&
      data[0] === batchID &&
      Number.isInteger(count) &&
      count > 0 &&
      count <= 10,
  );
  const v = new DataView(data.buffer, data.byteOffset, data.length);
  const first = v.getUint32(0) & 0xffffff,
    flags = data[4],
    length = (flags & 3) + 1;
  valid(flags >> 4 < 1 << length);
  let p = 5;
  const word = () => {
    p += 2;
    return v.getUint16(p - 2);
  };
  const steps: Change[] = [];
  const repeats: number[] = [];
  const prior = references(base);
  for (let i = 0; i < length; i++) {
    const inputs: Inputs = {};
    const change: Change = { inputs };
    steps.push(change);
    if (!(flags & (16 << i))) continue;
    let mask = repeats[i] ?? word();
    if (mask & 2048) {
      valid(i < 2 && !!(flags & (16 << (i + 2))) && !(mask & 1024));
      mask ^= 2048;
      repeats[i + 2] = mask;
    }
    valid(mask > 0 && mask < 2048 && (mask & 1023) < 1 << count);
    if (mask & 1024) {
      prior.clear();
      change.control = word();
      valid(change.control < 1 << count);
    }
    for (let id = 0; id < count; id++)
      if (mask & (1 << id)) {
        let n = v.getUint8(p++);
        let bytes: Uint8Array;
        if (n >= 128) {
          const old = prior.get(id);
          valid(!!old && old.length === (old[0] >>> 4 === 9 ? 5 : 3) && !!(old[0] & 8));
          bytes = new Uint8Array(old!);
          bytes[bytes.length - 2] = n;
          bytes[bytes.length - 1] = v.getUint8(p++);
        } else {
          if (!n) {
            n = v.getUint8(p++);
            valid(n >= 128);
          }
          valid(p + n <= data.length);
          bytes = data.subarray(p, p + n);
          p += n;
        }
        inputs[id] = unpackInput(bytes);
        if (n >= 128 && bytes.length <= 5) valid(inputs[id].heading != null);
        prior.set(id, bytes);
      }
  }
  const digest = flags & 8 ? word() * 65536 + word() : undefined;
  valid(p === data.length);
  return { first, steps, final: !!(flags & 4), digest };
}

export const stop: Input = {
  mx: 0,
  my: 0,
  attack: false,
  sprint: false,
  interact: false,
  keys: [],
  casts: {},
  aim: null,
};
function held(input: Input): Input {
  return input.keys.length ? { ...input, keys: [], casts: {} } : input;
}
function same(a: Input, b: Input) {
  return (
    a.mx === b.mx &&
    a.my === b.my &&
    a.attack === b.attack &&
    a.interact === b.interact &&
    a.sprint === b.sprint &&
    a.heading === b.heading &&
    a.aim?.x === b.aim?.x &&
    a.aim?.y === b.aim?.y
  );
}
export class Commands {
  held: Inputs = {};
  constructor(public control: number) {}
  record(samples: Inputs, control: number): Change {
    const inputs: Inputs = {};
    const change: Change = { inputs };
    if (control !== this.control) change.control = control;
    for (let i = 0; i < 10; i++) {
      const current = samples[i] ?? stop;
      if (!current.keys.length && same(current, this.held[i] ?? stop)) continue;
      const bytes = packInput(current);
      const canonical = unpackInput(bytes);
      canonicalBytes.set(canonical, bytes);
      if (!canonical.keys.length && same(canonical, this.held[i] ?? stop)) continue;
      inputs[i] = canonical;
    }
    return change;
  }
  apply(change: Change) {
    if (change.control != null) this.control = change.control;
    const next = { ...this.held, ...change.inputs };
    for (const [id, input] of Object.entries(change.inputs)) this.held[+id] = held(input);
    return next;
  }
}
