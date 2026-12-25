import { bareHeading, encodedInput, headingChange, unpackInput } from './input-codec.ts';
import { maxSeats, type Change } from './commands.ts';
import { batchSteps } from './schedule.ts';
import type { Inputs } from '../simulation/kernel.ts';

export const startID = 4,
  batchID = 5,
  checkpointID = 6;
export type Batch = { first: number; steps: Change[]; digest?: number; final: boolean };

// [kind, first:u24, flags] followed by occupied steps and an optional digest.
const header = 5,
  finalFlag = 4,
  digestFlag = 8;
const occupied = (step: number) => 16 << step;
// Low 10 bits select seats. Unchanged masks can be shared by alternate ticks.
const controlFlag = 1 << maxSeats,
  repeatFlag = controlFlag << 1;
const seats = controlFlag - 1;
const direction = 128,
  maxInput = 255;
const maxBatch = header + batchSteps * (4 + maxSeats * (2 + maxInput)) + 4;
function valid(condition: boolean): asserts condition {
  if (!condition) throw Error('Invalid command batch');
}

function maskOf({ inputs, control }: Change) {
  let mask = 0;
  for (const slot of Object.keys(inputs)) {
    const id = Number(slot);
    valid(Number.isInteger(id) && id >= 0 && id < maxSeats);
    mask |= 1 << id;
  }
  if (control == null) return mask;
  valid(Number.isInteger(control) && control >= 0 && control <= seats);
  return mask | controlFlag;
}

// Both directions inherit only confirmed held inputs. Seat changes reset all
// references. A discrete action never supplies a direction-only baseline.
class References {
  private prior: Uint8Array[] = [];
  constructor(private base: Inputs) {}
  reset() {
    this.base = {};
    this.prior = [];
  }
  get(id: number) {
    const input = this.base[id];
    return this.prior[id] ?? (input?.heading != null ? encodedInput(input) : undefined);
  }
  set(id: number, bytes: Uint8Array) {
    this.prior[id] = bytes;
  }
}

export function encodeBatch(batch: Batch, base: Inputs = {}) {
  const { first, steps, digest, final } = batch;
  valid(
    Number.isInteger(first) &&
      first >= 0 &&
      first < 0x1000000 &&
      steps.length > 0 &&
      steps.length <= batchSteps,
  );
  const flags = (steps.length - 1) | (final ? finalFlag : 0) | (digest == null ? 0 : digestFlag);
  const out = [batchID, first >>> 16, (first >>> 8) & 255, first & 255, flags];
  const word = (n: number) => out.push((n >>> 8) & 255, n & 255);
  const prior = new References(base);
  const masks = steps.map(maskOf);
  steps.forEach(({ inputs, control }, i) => {
    const mask = masks[i];
    if (!mask) return;
    out[4] |= occupied(i);
    if (control != null) {
      word(mask);
      word(control);
      prior.reset();
    } else if (mask !== masks[i - 2]) {
      word(mask === masks[i + 2] ? mask | repeatFlag : mask);
    }
    for (let id = 0; id < maxSeats; id++) {
      if (!(mask & (1 << id))) continue;
      const bytes = encodedInput(inputs[id]);
      valid(bytes.length <= maxInput);
      if (headingChange(prior.get(id), bytes)) {
        out.push(bytes[bytes.length - 2], bytes[bytes.length - 1]);
      } else {
        // 0 escapes a long length whose high bit would signal a heading.
        if (bytes.length >= direction) out.push(0);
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

class Reader {
  offset = header;
  private readonly view: DataView;
  constructor(private data: Uint8Array) {
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  }
  word() {
    const value = this.view.getUint16(this.offset);
    this.offset += 2;
    return value;
  }
  sample(previous: Uint8Array | undefined) {
    const tag = this.view.getUint8(this.offset++);
    if (tag >= direction) {
      valid(bareHeading(previous));
      const bytes = new Uint8Array(previous);
      bytes[bytes.length - 2] = tag;
      bytes[bytes.length - 1] = this.view.getUint8(this.offset++);
      return bytes;
    }
    const size = tag || this.view.getUint8(this.offset++);
    valid((tag !== 0 || size >= direction) && this.offset + size <= this.data.length);
    const start = this.offset;
    this.offset += size;
    return this.data.subarray(start, this.offset);
  }
}

export function decodeBatch(data: Uint8Array, count: number, base: Inputs = {}): Batch {
  valid(data.length >= header && data.length <= maxBatch && data[0] === batchID);
  valid(Number.isInteger(count) && count > 0 && count <= maxSeats);
  const first = (data[1] << 16) | (data[2] << 8) | data[3],
    flags = data[4],
    length = (flags & 3) + 1;
  valid(flags >> 4 < 1 << length);
  const reader = new Reader(data);
  const prior = new References(base),
    repeats: number[] = [],
    steps: Change[] = [];
  for (let i = 0; i < length; i++) {
    const change: Change = { inputs: {} };
    steps.push(change);
    if (!(flags & occupied(i))) continue;
    let mask = repeats[i] ?? reader.word();
    if (mask & repeatFlag) {
      valid(i + 2 < length && !!(flags & occupied(i + 2)) && !(mask & controlFlag));
      mask ^= repeatFlag;
      repeats[i + 2] = mask;
    }
    valid(mask > 0 && mask < repeatFlag && (mask & seats) < 1 << count);
    if (mask & controlFlag) {
      prior.reset();
      change.control = reader.word();
      valid(change.control < 1 << count);
    }
    for (let id = 0; id < count; id++) {
      if (!(mask & (1 << id))) continue;
      const bytes = reader.sample(prior.get(id));
      change.inputs[id] = unpackInput(bytes);
      prior.set(id, bytes);
    }
  }
  const digest = flags & digestFlag ? reader.word() * 65536 + reader.word() : undefined;
  valid(reader.offset === data.length);
  return { first, steps, final: !!(flags & finalFlag), digest };
}
