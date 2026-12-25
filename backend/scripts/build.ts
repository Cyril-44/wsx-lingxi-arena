import './panel.ts';
import { build } from 'esbuild';
await build({
  entryPoints: {main:'src/main.ts',game:'src/game/main.ts'},
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  packages: 'external',
  outdir: 'dist',outExtension:{'.js':'.mjs'},
});
