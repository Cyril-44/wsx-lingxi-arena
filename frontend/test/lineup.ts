import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import type { Mode } from '../../shared/protocol';

declare global {
  interface Window {
    lineup: typeof import('./lineup-fixture');
  }
}
const bundle = await build({
  entryPoints: ['frontend/test/lineup-fixture.ts'],
  bundle: true,
  write: false,
  format: 'iife',
  globalName: 'lineup',
  outdir: 'dist',
  loader: { '.ttf': 'dataurl' },
  define: { 'import.meta.env.DEV': 'false' },
});
const browser = await chromium.launch(
  process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: process.env.CHROME_CHANNEL || 'chrome' },
);
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  await page.route('http://localhost/**', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><meta charset="utf-8"><div id="game"><div id="battleLine"></div><div id="matchIntro" hidden></div></div>',
    }),
  );
  await page.goto('http://localhost/');
  await page.addStyleTag({ content: bundle.outputFiles.find((f) => f.path.endsWith('.css'))!.text });
  await page.addScriptTag({ content: bundle.outputFiles.find((f) => f.path.endsWith('.js'))!.text });
  const layouts: [Mode, number][] = [
    ['tower', 5],
    ['bomb', 3],
    ['solo', 3],
    ['duel', 2],
    ['spy', 5],
    ['spy', 10],
    ['freight', 5],
    ['gift', 4],
  ];
  for (const [width, height] of [
    [1440, 900],
    [844, 390],
    [390, 844],
    [568, 320],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    for (const [mode, size] of layouts)
      for (const wire of [false, true]) {
        try {
          await page.evaluate(({ mode, size, wire }) => window.lineup.intro(mode, size, wire), {
            mode,
            size,
            wire,
          });
          if (process.env.LINEUP_PREVIEW)
            await page.screenshot({
              path: process.env.LINEUP_PREVIEW + '-' + mode + '-' + size + '-' + width + '-' + wire + '.png',
            });
        } catch (cause) {
          throw Error([width, height, mode, size, wire].join(' '), { cause });
        }
      }
  }
  console.log('Lineup across seven modes, second duel seat, phone and desktop layouts OK');
} finally {
  await browser.close();
}
