import { packInput, type Input } from '../../../shared/protocol';

export class InputStream {
  private last?: Uint8Array;
  private sent = 0;
  constructor(private direct = false) {}
  next(input: Input, now: number, buffered: number, facing = false) {
    const prior = this.last,
      dt = now - this.sent;
    const action = input.keys.length > 0;
    const pressing = input.attack !== !!(prior && prior[0] & 1);
    if (this.direct && !action && !pressing && (dt < 32 || buffered > 2048)) return;
    // Summon formation and stationary dodge consume facing. Skill targets live in casts.
    const aim =
      this.direct || facing || (!input.mx && !input.my && input.keys.includes(' ')) ? input.aim : null;
    const bytes = packInput(aim === input.aim ? input : { ...input, aim });
    if (!action && !pressing) {
      const edge = !prior || ((bytes[0] ^ prior[0]) & 247) !== 0;
      if (this.direct) {
        if (
          !input.attack &&
          dt < 100 &&
          aim &&
          prior?.length === bytes.length &&
          bytes.subarray(0, bytes.length - 4).every((v, i) => prior[i] === v)
        )
          return;
      } else {
        if (bytes.length === 1 && bytes[0] === 64 && (!prior || prior[0] === 64)) return;
        if (!edge && (dt < 32 || buffered > 2048)) return;
      }
      if (
        dt < (this.direct ? 150 : 250) &&
        bytes.length === prior?.length &&
        bytes.every((v, i) => v === prior[i])
      )
        return;
    }
    this.sent = now;
    this.last = bytes;
    return bytes;
  }
}
