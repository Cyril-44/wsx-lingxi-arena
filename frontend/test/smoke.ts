import { fighterFields, isWorldFrame } from '../../shared/snapshot.ts';
// Runs against the actual gh-pages build on a separate HTTP origin.
import { chromium, type Page } from 'playwright-core';
import { createServer as staticServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { createServer } from '../../backend/src/server.ts';
import { FrameDecoder } from '../../shared/protocol.ts';

const html = new URL('../../gh-pages/index.html', import.meta.url);
let backend: string;
const web = staticServer((req, res) => {
  res.setHeader('content-type', req.url === '/config.json' ? 'application/json' : 'text/html; charset=utf-8');
  res.end(req.url === '/config.json' ? JSON.stringify({ backend }) : readFileSync(html));
});
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: process.env.CHROME_CHANNEL || 'chrome' }),
  headless: true,
});
web.listen(0, '127.0.0.1');
await once(web, 'listening');
const url = 'http://127.0.0.1:' + (web.address() as import('node:net').AddressInfo).port;
const app = createServer({ file: ':memory:', origins: [url] });
const errors: string[] = [];
const click = (p: Page, a: string) =>
  p
    .locator('[data-action=' + a + ']:visible')
    .first()
    .click();
async function open(address: string) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(address);
  await page.locator('#lobby').waitFor();
  await page.locator('#modal [data-action=back]').last().click();
  return page;
}
try {
  backend = await app.listen({ port: 0, host: '127.0.0.1' });
  const offline = await open(html.href);
  assert.equal(await offline.locator('#changePage').isVisible(), false);
  assert.equal(await offline.locator('[data-action=edit],input[type=file]').count(), 0);
  await click(offline, 'mode');
  await offline.locator('#changePage').click();
  assert.equal(await offline.locator('[data-power="8"]').isVisible(), true);
  await offline.locator('#changePage').click();
  assert.equal(await offline.locator('[data-power="0"]').isVisible(), true);
  await click(offline, 'mode');
  assert.equal(await offline.locator('#changePage').isVisible(), false);
  await click(offline, 'accounts');
  assert.match(await offline.locator('#modal').innerText(), /以游客身份练习/);
  assert.doesNotMatch(await offline.locator('#modal').innerText(), /HTTPS|服务器|后端|config.json/);
  await offline.locator('#modal [data-action=back]').last().click();
  await offline.click('[data-power="23"]');
  assert.equal(await offline.locator('#callSign').innerText(), '乌冬');
  assert.match(await offline.locator('#detail').innerText(), /千人千面/);
  await click(offline, 'start');
  await offline.locator('#game').waitFor();
  await offline.close();
  const profile = await open(url);
  await click(profile, 'accounts');
  await profile.fill('#gameName', '本地测试');
  await profile.fill('#gamePass', 'smoke-' + Date.now());
  await profile.click('#accountForm [type=submit]');
  await profile.locator('#recoveryCode').waitFor();
  await profile.reload();
  await profile.locator('#accountBtn', { hasText: '本地测试' }).waitFor();
  await profile.close();
  console.log('registration and restore ok');
  for (const mode of ['solo', 'bomb', 'tower', 'spy', 'freight']) {
    const a = await open(url + '?debug=1'),
      b = await open(url);
    let frames = 0,
      restored = false,
      latest: import('../../shared/protocol').Frame | undefined;
    b.on('websocket', (ws) => {
      const decoder = new FrameDecoder();
      ws.on('framesent', ({ payload }) => {
        if (typeof payload === 'string' && JSON.parse(payload).type === 'resume') restored = true;
      });
      ws.on('framereceived', ({ payload }) => {
        if (typeof payload === 'string') return;
        latest = decoder.decode(payload);
        if (!latest) errors.push('lost baseline');
        frames++;
      });
    });
    await a.click('[data-format=' + mode + ']');
    await click(a, 'online');
    await click(a, 'create');
    const code = await a.locator('.invite strong').innerText();
    await click(b, 'online');
    await b.fill('#roomCode', code);
    await click(b, 'join');
    await a.click('[data-pick="0"]');
    await b.click('[data-pick="23"]');
    await click(a, 'launch');
    await b.locator('#game').waitFor();
    await a.locator('#debugButton').waitFor();
    assert.equal(await b.locator('#debugButton').isVisible(), false);
    await a.click('#debugButton');
    await a.locator('#netDebug').waitFor();
    await b.reload();
    await b.locator('#game').waitFor();
    assert.ok(restored);
    await a.close();
    const start = frames;
    await b.keyboard.down('d');
    if (mode === 'freight') {
      assert.match(await b.locator('#freightPanel').innerText(), /盗贼/);
      await b.locator('#frAct').waitFor();
    }
    if (mode === 'bomb' || mode === 'tower' || mode === 'freight') await click(b, 'ready');
    const until = Date.now() + 7000;
    while (!(frames - start >= 5 && (latest?.state.time ?? 0) > 0.4) && Date.now() < until)
      await b.waitForTimeout(100);
    assert.ok(latest && latest.state.time > 0.4, 'Server clock must advance through countdown');
    assert.ok(frames - start >= 5);
    assert.equal(latest.people[0][fighterFields.indexOf('human')], false);
    assert.equal(latest.people[1][fighterFields.indexOf('human')], true);
    assert.ok(await b.locator('#game').isVisible());
    await b.keyboard.up('d');
    await b.keyboard.press('q');
    const seen = () => latest && isWorldFrame(latest) && latest.doubles.some(v => v.owner === 1);
    const deadline = Date.now() + 3000;
    while (!seen() && Date.now() < deadline) await b.waitForTimeout(50);
    assert.ok(seen(), mode + ' 同步乌冬分身');
    await b.keyboard.press('e');
    await b.waitForTimeout(200);
    assert.deepEqual(errors, []);
    console.log(mode, 'ok');
    await b.close();
  }
} finally {
  await browser.close();
  web.close();
  await app.close();
}
