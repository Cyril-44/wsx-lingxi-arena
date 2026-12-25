import { rm } from 'node:fs/promises';
import { build } from 'esbuild';

// Remove stale entry points from older builds before producing the game server.
await rm(new URL('../dist/', import.meta.url), { recursive: true, force: true });
await build({
  entryPoints: ['src/game/main.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  packages: 'external',
  outfile: 'dist/game.mjs',
});
