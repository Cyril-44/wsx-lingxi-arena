import { routes } from '../shared/routes.ts';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { readFileSync } from 'node:fs';
const license = readFileSync(new URL('OFL.txt', import.meta.url), 'utf8');
const api = process.env.LINGXI_LOCAL_WORKER === '1' ? 'http://127.0.0.1:8787' : 'http://127.0.0.1:8080';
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
      [routes.cards]: api,
      [routes.profile]: api,
      [routes.rooms]: { target: api.replace(/^http/, 'ws'), ws: true },
    },
  },
});
