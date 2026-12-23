import { closeBulletin } from './bulletin';
import { chromium, type Page } from 'playwright-core';
import { createServer as staticServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { createServer } from '../../backend/src/server.ts';
import { Pressure } from '../../backend/src/pressure';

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
const adminToken=crypto.randomUUID();
const app = createServer({ file: ':memory:', adminToken, pressure:new Pressure(1), origins: [url], adminName: '本地管理', adminId: '2' });

const errors: string[] = [];
const click = (p: Page, a: string) =>
  p
    .locator('[data-action=' + a + ']:visible')
    .first()
    .click();
async function open(address: string) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(18000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(address);
  if (!new URL(address).hash) await closeBulletin(page);
  await page.locator('#lobby').waitFor();
  await page.locator('[data-action=single]').waitFor();
  assert.equal(await page.locator('#powers').isVisible(), false);
  return page;
}
try {
  backend = await app.listen({ port: 0, host: '127.0.0.1' });

  for (const fallback of [true,false]) {
    const a=await open(url+'?debug=1'), b=await open(url);
    const mode=fallback?'fallback':'direct';
    const outcomes: number[]=[];
    const saved = new Set<number>();
    for (const [i,page] of [a,b].entries()) {
      page.on('response',response=>{
        if(response.request().method()==='POST' && response.request().postDataJSON()?.action==='direct')
          { outcomes.push(response.status()); saved.add(i); }
      });
      await page.evaluate(()=>localStorage.setItem('lx.stun','0'));
      await click(page, 'accounts');
      await page.fill('#gameName', mode + i);
      await page.fill('#gamePass', 'smoke-' + Date.now());
      await page.click('#accountForm [type=submit]');
      await page.locator('#recoveryCode').waitFor();
      await page.locator('#modal [data-action=back]').last().click();
    }

    if (fallback) await b.evaluate(()=>{
      RTCPeerConnection.prototype.setRemoteDescription=async()=>{throw Error('no route');};
    });
    await click(a,'multi');
    await click(b,'multi');
    await click(a,'host');
    await a.click('[data-format=duel]');
    await a.click('[data-policy=public]');
    await a.check('#assistHost');
    await click(a,'create');
    const code=await a.locator('.invite strong').innerText();
    const card = b.locator('[data-code="'+code+'"]');
    await card.waitFor();
    assert.equal(await card.getAttribute('data-rtc'),'true');
    await b.getByLabel('房间来源').selectOption('competitive');
    assert.equal(await card.count(),0);
    await b.getByLabel('房间来源').selectOption('custom');
    await b.getByLabel('连接方式').selectOption('server');
    assert.equal(await card.count(),0);
    await b.getByLabel('连接方式').selectOption('rtc');
    await b.check('#assistJoin');
    await b.locator('[data-code="'+code+'"]').click();
    await a.click('[data-pick="0"]');
    await b.click('[data-pick="23"]');
    await click(a,'launch');
    await b.locator('#game').waitFor();
    await a.click('#debugButton');
    assert.match(await a.locator('#netDebug').innerText(),fallback?/WebSocket/:/自动分流/);
    console.log(mode,'started');
    if (fallback) {
      await a.keyboard.press('Enter');
      await a.fill('#chatInput','准备出发');
      await a.press('#chatInput','Enter');
      await a.press('#chatInput','Escape');
      await b.locator('#messageFeed',{hasText:'准备出发'}).waitFor();
      await b.locator('#messageFeed div').waitFor({state:'detached',timeout:7000});
      assert.match(await b.textContent('#chatLog') || '',/准备出发/);
    }
    if (!fallback) {
      await a.keyboard.down('d');
      await a.waitForTimeout(1500);
      await a.keyboard.up('d');
      await a.keyboard.down('j');
      for (let i=0;i<130 && outcomes.length<2;i++) await a.waitForTimeout(1000);
      assert.deepEqual(outcomes,[200,200]);
      assert.equal(saved.size,2);
      await b.reload();
      await closeBulletin(b);
      await b.locator('#accountBtn',{hasText:'direct1'}).waitFor();
      await click(b,'accounts');
      await b.getByText(/直连记录.*各方名次一致/).waitFor();
      console.log('both direct reports saved');
    }
    await a.close();
    await b.close();
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  await app.close();
  web.close();
}
