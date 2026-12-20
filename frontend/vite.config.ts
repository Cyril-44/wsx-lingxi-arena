import { path as roomsPath } from '../shared/protocol.ts';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { readFileSync } from 'node:fs';
const license = readFileSync(new URL('OFL.txt', import.meta.url), 'utf8');
export default defineConfig({
  base: './',
  plugins: [
    vue(),
    viteSingleFile(),
    {
      name: 'font-license',
      transformIndexHtml(html) {
        return html.replace(
          '</body>',
          () =>
            '<template id="font-license">' +
            license.replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
            '</template></body>',
        );
      },
    },
  ],
  build: { outDir: '../gh-pages', emptyOutDir: false, target: 'es2022' },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/cards': 'http://127.0.0.1:8080',
      '/profile': 'http://127.0.0.1:8080',
      [roomsPath]: { target: 'ws://127.0.0.1:8080', ws: true },
    },
  },
});
