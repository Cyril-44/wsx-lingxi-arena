import { build } from 'esbuild';
await build({
  entryPoints: ['admin/panel.ts'],
  bundle: true,
  platform: 'browser',
  target: 'es2022',
  outfile: 'dist/panel.js',
});
