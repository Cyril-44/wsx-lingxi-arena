import { chromium } from 'playwright-core';
import { createServer as http } from 'node:http';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { createServer } from '../../backend/src/server.ts';

let backend = '';
const web = http((req, res) => {
  const config = req.url === '/config.json';
  res.setHeader('Content-Type', config ? 'application/json' : 'text/html;charset=utf-8');
  res.end(
    config
      ? JSON.stringify({ backend })
      : readFileSync(new URL('../../gh-pages/index.html', import.meta.url)),
  );
});
web.listen(0, '127.0.0.1');
await once(web, 'listening');
const origin = 'http://127.0.0.1:' + (web.address() as import('node:net').AddressInfo).port;
const account = { name: '测试管理员', key: 'b'.repeat(64) };
const app = createServer({ file: ':memory:', origins: [origin], adminName: account.name, adminId: '1' });
backend = await app.listen({ port: 0, host: '127.0.0.1' });
const browser = await chromium.launch(
  process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: process.env.CHROME_CHANNEL || 'chrome' },
);
try {
  const page = await browser.newPage();
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 320;
    const c = canvas.getContext('2d')!;
    for (let i = 0; i < 320; i++) {
      c.fillStyle = 'rgb(' + (i % 256) + ',80,90)';
      c.fillRect(0, i, 320, 1);
    }
    return canvas.toDataURL('image/jpeg', 0.9);
  });
  async function post(url: string, action: string, card?: object) {
    const r = await app.inject({
      method: 'POST',
      url,
      headers: { origin },
      payload: { ...account, action, card },
    });
    assert.equal(r.statusCode, 200);
  }
  await post('/profile', 'register');
  await post('/cards', 'publish', { p: 23, revision: 0, alias: '测试', ability: '演示', image });
  let bytes = 0,
    count = 0;
  page.on('response', (r) => {
    if (r.url().startsWith(backend + '/cards?')) {
      count++;
      bytes += Number(r.headers()['content-length'] ?? 0);
    }
  });
  console.log('visit,requests,bodyBytes');
  for (const stage of ['cold', 'warm', 'rename']) {
    if (stage === 'rename')
      await post('/cards', 'publish', { p: 23, revision: 1, alias: '改名', ability: '演示', image });
    count = bytes = 0;
    if (stage === 'cold') await page.goto(origin);
    else await page.reload();
    await page.waitForTimeout(1500);
    assert.ok(count);
    console.log([stage, count, bytes].join(','));
  }
} finally {
  await browser.close();
  await app.close();
  web.close();
}
