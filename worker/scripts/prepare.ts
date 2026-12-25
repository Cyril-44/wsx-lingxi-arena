import { build } from 'esbuild';

await build({
  entryPoints: ['admin/panel.ts'],
  bundle: true,
  outfile: 'dist/panel.txt',
  minify: true,
});
