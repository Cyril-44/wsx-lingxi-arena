// Only first-party protocol evidence enters these counters. Separate each
// category. One severe disconnect ages out every five minutes.
export class Levels {
  private players = new Map<number, Map<string, { value: number; at: number }>>();
  constructor(private now = Date.now) {}
  read(player: number, check: string) {
    const entry = this.players.get(player)?.get(check);
    return entry ? Math.max(0, entry.value - Math.floor((this.now() - entry.at) / 300000)) : 0;
  }
  add(player: number, check: string) {
    const scores = this.players.get(player) ?? new Map();
    const value = this.read(player, check) + 1;
    scores.set(check, { value, at: this.now() });
    this.players.set(player, scores);
    return value;
  }
  clear(player: number) {
    this.players.delete(player);
  }
  prune() {
    for (const [player, scores] of this.players) {
      for (const check of scores.keys()) if (!this.read(player, check)) scores.delete(check);
      if (!scores.size) this.clear(player);
    }
  }
}
