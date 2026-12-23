// The initial seed is chosen once outside the simulation. All three cursors
// are owned by a single battle and survive checkpoint/restore.
export class Streams {
  world: number;
  bot: number;
  display: number;
  constructor(seed: number) {
    this.world = seed >>> 0;
    this.bot = (seed ^ 0x51e1a1) >>> 0;
    this.display = (seed ^ 0x9e3779b9) >>> 0;
  }
  next(key: 'world' | 'bot' | 'display' = 'world') {
    const state = (Math.imul(1664525, this[key]) + 1013904223) >>> 0;
    this[key] = state;
    return state / 4294967296;
  }
}
