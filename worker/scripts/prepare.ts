import { mkdir, copyFile, readdir } from 'node:fs/promises';
import { build } from 'esbuild';
const root = new URL('../', import.meta.url);
const sql = new URL('dist/sql/', root);
await mkdir(sql, { recursive: true });
for (const dir of ['../backend/migrations/', 'migrations/']) {
  const path = new URL(dir, root);
  for (const file of await readdir(path)) {
    if (file.endsWith('.sql')) await copyFile(new URL(file, path), new URL(file, sql));
  }
}
await build({
  entryPoints: ['../backend/admin/panel.ts'],
  bundle: true,
  outfile: 'dist/panel.txt',
  minify: true,
});
