// Both baselines are JSON snapshots in the same field order. When that order
// changes, replace the subtree so later ordinal references remain unambiguous.
const text = new TextEncoder();
const utf8 = new TextDecoder('utf-8', { fatal: true });
const literal = 0,
  branch = 1,
  resize = 2,
  numberBase = 3;
const maxDepth = 12;

function append(out: number[], value: number) {
  while (value >= 128) {
    out.push((value & 127) | 128);
    value >>>= 7;
  }
  out.push(value);
}

function write(out: number[], before: unknown, after: unknown, depth: number): boolean {
  if (before === after) return false;
  if (typeof before === 'number' && typeof after === 'number') {
    // Only use fixed point when reconstruction is exact. Never round a snapshot twice.
    const base = Math.round(before * 100);
    const diff = Math.round(after * 100) - base;
    if (Math.abs(diff) <= 0x3fffffff && (base + diff) / 100 === after) {
      append(out, numberBase + (diff < 0 ? -2 * diff - 1 : 2 * diff));
      return true;
    }
  }
  if (depth < maxDepth && before && after && typeof before === 'object' && typeof after === 'object') {
    if (Array.isArray(before) && Array.isArray(after)) {
      return writeBranch(out, before, after, depth, after.length, before.length !== after.length);
    }
    if (!Array.isArray(before) && !Array.isArray(after)) {
      const keys = Object.keys(after),
        oldKeys = Object.keys(before);
      if (keys.length === oldKeys.length && keys.every((k, i) => oldKeys[i] === k)) {
        return writeBranch(out, before, after, depth, keys.length, false, keys);
      }
    }
  }
  const bytes = text.encode(JSON.stringify(after));
  out.push(literal);
  append(out, bytes.length);
  for (const byte of bytes) out.push(byte);
  return true;
}

// Positive gaps identify changed children. Zero ends the branch. Unchanged
// nested objects roll back their provisional gap and header.
function writeBranch(
  out: number[],
  before: object,
  after: object,
  depth: number,
  length: number,
  resized: boolean,
  keys?: string[],
) {
  const from = before as Record<string, unknown>,
    to = after as Record<string, unknown>;
  const start = out.length;
  let previous = -1;
  out.push(resized ? resize : branch);
  if (resized) append(out, length);
  for (let i = 0; i < length; i++) {
    const key = keys ? keys[i] : i;
    const a = from[key],
      b = to[key];
    if (a === b) continue;
    const mark = out.length;
    append(out, i - previous);
    if (write(out, a, b, depth + 1)) previous = i;
    else out.length = mark;
  }
  if (resized || previous >= 0) {
    out.push(0);
    return true;
  }
  out.length = start;
  return false;
}

export function encodeDelta(before: object, after: object) {
  const out: number[] = [];
  if (!write(out, before, after, 0)) out.push(branch, 0);
  return Uint8Array.from(out);
}

export function decodeDelta(base: object, bytes: Uint8Array) {
  let pos = 0;
  function readInt() {
    let value = 0;
    for (let shift = 0; shift <= 28; shift += 7) {
      if (pos === bytes.length) throw Error('Truncated integer');
      const b = bytes[pos++];
      if (shift === 28 && b > 15) throw Error('Invalid integer');
      value += (b & 127) * 2 ** shift;
      if (b < 128) return value;
    }
    throw Error('Invalid integer');
  }

  // Copy only changed branches. A rejected packet cannot corrupt the baseline.
  function read(old: unknown, depth: number): unknown {
    if (depth > maxDepth) throw Error('Deep delta');
    const tag = readInt();
    if (tag === literal) {
      const length = readInt(),
        end = pos + length;
      if (end > bytes.length) throw Error('Truncated literal');
      const value: unknown = JSON.parse(utf8.decode(bytes.subarray(pos, end)));
      pos = end;
      return value;
    }
    if (tag >= numberBase) {
      if (typeof old !== 'number') throw Error('Invalid number base');
      const n = tag - numberBase;
      return (Math.round(old * 100) + (n % 2 ? -(n + 1) / 2 : n / 2)) / 100;
    }
    if (!old || typeof old !== 'object') throw Error('Invalid branch');
    const array = Array.isArray(old);
    const keys = array ? null : Object.keys(old);
    if (tag === resize && !array) throw Error('Invalid resize');
    const size = array ? (tag === resize ? readInt() : old.length) : keys!.length;
    if (array && size > old.length + bytes.length - pos) throw Error('Oversized array');
    const copy = array ? old.slice(0, size) : { ...old };
    let index = -1;
    for (let gap = readInt(); gap; gap = readInt()) {
      index += gap;
      if (index >= size || (Array.isArray(copy) && index > copy.length)) throw Error('Invalid index');
      const key = keys ? keys[index] : index;
      if (key === '__proto__' || key === 'prototype' || key === 'constructor') throw Error('Invalid key');
      const prior = Object.hasOwn(old, key) ? Reflect.get(old, key) : undefined;
      Reflect.set(copy, key, read(prior, depth + 1));
    }
    if (Array.isArray(copy) && copy.length !== size) throw Error('Missing array entries');
    return copy;
  }
  const result = read(base, 0);
  if (pos !== bytes.length) throw Error('Trailing delta data');
  return result;
}
