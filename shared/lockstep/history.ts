import { deflateSync, inflateSync } from 'fflate';
import { batchID } from './batch.ts';

// A cold relay join has no trusted game state. Group historical batches only,
// never live inputs. Limit both packet size and decompressed work per group.
export const historyID = 7;
const limit = 32000;
export function groupHistory(batches: Uint8Array[]) {
  const packets: Uint8Array[] = [];
  for (let i = 0; i < batches.length;) {
    const first = i;
    let size = 0;
    while (i < batches.length && i - first < 180 && size + 2 + batches[i].length <= limit)
      size += 2 + batches[i++].length;
    if (first === i) throw Error('Oversized batch');
    if (i - first < 4) {
      packets.push(...batches.slice(first,i));
      continue;
    }
    const raw = new Uint8Array(size);
    const v = new DataView(raw.buffer);
    let at = 0;
    for (let j = first; j < i; j++) {
      v.setUint16(at, batches[j].length);
      raw.set(batches[j], at+2);
      at += 2 + batches[j].length;
    }
    const body = deflateSync(raw,{level:1});
    if (body.length+3 >= size-2*(i-first)) {
      packets.push(...batches.slice(first,i));
      continue;
    }
    const packet = new Uint8Array(body.length+3);
    packet.set([historyID,size>>>8,size&255]);
    packet.set(body,3);
    packets.push(packet);
  }
  return packets;
}

export function readHistory(packet: Uint8Array) {
  const size = packet[1]*256 + packet[2];
  if (packet[0]!==historyID || packet.length<4 || packet.length>limit || size<7 || size>limit)
    throw Error('Invalid history header');
  const raw = inflateSync(packet.subarray(3),{out:new Uint8Array(size+1)});
  if (raw.length!==size) throw Error('Invalid history size');
  const v = new DataView(raw.buffer,raw.byteOffset,size);
  const result: Uint8Array[] = [];
  for (let pos=0;pos<size;) {
    const n = v.getUint16(pos);
    pos += 2;
    if (n<5 || pos+n>size || raw[pos]!==batchID || result.length>=180)
      throw Error('Invalid history batch');
    result.push(raw.subarray(pos,pos+n));
    pos+=n;
  }
  return result;
}
