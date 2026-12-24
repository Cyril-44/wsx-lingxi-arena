import { modes, setup, sample } from '../../shared/test/scenario.ts';
import { numberedInput, unpackInput } from '../../shared/protocol.ts';
import { createGame, stepGame, type Inputs } from '../../shared/simulation/kernel.ts';
import { Timeline, initialClock } from '../../shared/lockstep/timeline.ts';

Object.assign(globalThis, { location: new URL('file:///bench') });
const { InputStream } = await import('../../frontend/src/network.ts');
const percentile = (a: number[], q: number) =>
  a.slice().sort((x, y) => x - y)[Math.ceil(a.length * q) - 1] ?? 0;
console.log(
  'mode,humans,scenario,seconds,upKbps,downKbps,eachUpKbps,eachDownKbps,upPps,downPps,eachUpPps,eachDownPps,MBh,eachMBh,resumeBytes,stepP95ms,stepP99ms,flushWaitP95ms',
);
for (const mode of modes)
  for (const full of [false, true])
    for (const load of ['idle', 'move', 'fire15', 'fire30']) {
      const config = setup(mode, full),
        n = config.seats.filter(Boolean).length;
      const game = createGame(config, 2527),
        timeline = new Timeline(config, 2527);
      const streams = Array.from({ length: n }, () => new InputStream());
      const held: Inputs = {},
        cpu: number[] = [],
        wait: number[] = [];
      let up = 0,
        down = 0,
        rx = 0,
        tx = 0,
        steps = 0,
        clock = initialClock(game);
      const period = load === 'fire30' ? 2 : 4;
      for (let t = 0; t < 900 && !game.rank; t++) {
        for (let i = 0; i < n; i++) {
          const k = Math.floor((t + (i % period)) / period);
          const input = sample(load === 'idle' ? 'idle' : load === 'move' ? 'move' : 'fire', k, i);
          input.keys = [];
          if (!input.attack) input.aim = { x: t + i, y: 500 };
          const packet = streams[i].next(input, 1000 + (t * 1000) / 60, 0);
          if (!packet) continue;
          held[i] = unpackInput(packet);
          rx++;
          up += numberedInput(packet, rx).length + 6;
          wait.push(((3 - (t % 4)) * 1000) / 60);
        }
        const start = performance.now();
        clock = stepGame(game, clock, timeline.take(held, timeline.initial));
        steps++;
        if (steps % 4 === 0 || game.rank) {
          const b = timeline.flush(game, clock)!;
          down += n * (b.length + (b.length < 126 ? 2 : 4));
          tx += n;
        }
        cpu.push(performance.now() - start);
      }
      const seconds = steps / 60,
        a = (up * 0.008) / seconds,
        b = (down * 0.008) / seconds,
        h = (a + b) * 0.45;
      console.log(
        [
          mode,
          n,
          load,
          seconds,
          a,
          b,
          a / n,
          b / n,
          rx / seconds,
          tx / seconds,
          rx / n / seconds,
          tx / n / seconds,
          h,
          h / n,
          timeline.recover(0).reduce((v, p) => v + p.length, 0),
          percentile(cpu, 0.95),
          percentile(cpu, 0.99),
          percentile(wait, 0.95),
        ]
          .map((v) => (typeof v === 'number' ? +v.toFixed(4) : v))
          .join(','),
      );
    }
