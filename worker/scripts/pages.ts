import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';

const out = new URL('../dist/pages/', import.meta.url);
await mkdir(out, { recursive: true });
for (const name of ['index.html', 'config.json']) {
  await copyFile(new URL('../../gh-pages/' + name, import.meta.url), new URL(name, out));
}
await build({
  entryPoints: ['pages/index.ts'],
  bundle: true,
  format: 'esm',
  outfile: 'dist/pages/_worker.js',
});
