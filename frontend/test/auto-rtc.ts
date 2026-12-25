import { isProbe } from '../../shared/protocol.ts';
import { closeBulletin } from './bulletin';
import { chromium, type Page } from 'playwright-core';
import { createServer as staticServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { createServer } from '../../backend/src/server.ts';
import { Receiver } from '../../shared/lockstep/receiver';
import { isWorldFrame } from '../../shared/snapshot';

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
const app = createServer({ file: ':memory:', adminToken, origins: [url], adminName: '本地管理', adminId: '2' });

const errors: string[] = [];
const click = (p: Page, a: string) =>
  p
    .locator('[data-action=' + a + ']:visible')
    .first()
    .click();
async function open(address: string, mobile = false) {
  const page = await browser.newPage(mobile
    ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }
    : { viewport: { width: 1440, height: 960 } });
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

  // Two clients should find each other even when the backend is idle and AI seats remain.
  const group = await Promise.all([open(url+'?debug=1'), open(url+'?debug=1')]);
  await Promise.all(group.map(async (page,i) => {
    await page.evaluate(() => localStorage.setItem('lx.stun','0'));
    await click(page,'accounts');
    await page.fill('#gameName','casual' + i);
    await page.fill('#gamePass','smoke-' + Date.now());
    await page.click('#accountForm [type=submit]');
    await page.locator('#recoveryCode').waitFor();
    await page.locator('#modal [data-action=back]').last().click();
    await click(page,'multi');
    await click(page,'browseQuick');
    await page.click('#casual');
    await page.click('[data-format=solo]');
    const consent = page.getByRole('checkbox',{name:'允许创建/加入 RTC 直连房间'});
    assert.equal(await consent.isChecked(),false);
    await consent.check();
    await click(page,'quick');

  }));
  for (const page of group) {
    await click(page,'match');
    await page.locator('#queueStatus',{hasText:'RTC 直连'}).waitFor();
  }
  await Promise.all(group.map(async page => {
    await page.locator('.seats .seat').nth(1).waitFor();
    if (page===group[1]) await page.locator('[data-pick]:enabled').last().click();
    await click(page,'lockRole');
    await page.waitForSelector('#game');
    await page.click('#debugButton');
    await page.locator('#netDebug',{hasText:'服务器辅助直连'}).waitFor();
  }));
  await Promise.all(group.map(p => p.close()));
  console.log('casual assisted RTC with AI ok');

  for (const fallback of [true,false]) {
    const a=await open(url+'?debug=1'), b=await open(url,true);
    let upward = false;
    if (fallback) b.on('websocket', ws => {
      const decoder = new Receiver();
      ws.on('framereceived', ({payload}) => {
        if (typeof payload === 'string' || isProbe(payload)) return;
        const frame = decoder.decode(payload);
        if (frame && isWorldFrame(frame) && frame.shots.some(([, , vx, vy]) => Math.abs(vx) < 2 && vy < -500))
          upward = true;
      });
    });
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
    await click(a,'lockRole');
    await click(b,'lockRole');
    await b.locator('#game').waitFor();
    await a.click('#debugButton');
    assert.match(await a.locator('#netDebug').innerText(),fallback?/WebSocket/:/服务器辅助直连/);
    console.log(mode,'started');
    await b.waitForTimeout(3450);
    const fire = b.locator('[data-input=attack]');
    const rect = await fire.boundingBox();
    assert.ok(rect);
    const cdp = await b.context().newCDPSession(b);
    const finger = {x:rect.x+rect.width/2,y:rect.y+rect.height/2,id:1};
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[finger]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...finger,y:finger.y-55}]});
    await b.locator('[data-input=attack].aiming').waitFor();
    await b.waitForTimeout(850);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await b.locator('[data-input=attack].aiming').waitFor({state:'detached'});
    await cdp.detach();
    if (fallback) assert.ok(upward,'手动拖动方向应出现在权威快照中');
    await a.mouse.move(860,480);
    await a.keyboard.down('c');
    await a.mouse.down();
    await a.waitForTimeout(400);
    await a.mouse.up();
    await a.keyboard.up('c');
    if (fallback) {
      await a.keyboard.press('Enter');
      await a.fill('#chatInput','准备出发');
      await a.press('#chatInput','Enter');
      await a.press('#chatInput','Escape');
      await b.locator('#messageFeed',{hasText:'准备出发'}).waitFor();
      await b.locator('#messageFeed div').waitFor({state:'detached',timeout:7000});
      assert.match(await b.textContent('#chatLog') || '',/准备出发/);
    }
    await a.keyboard.down('d');
    await a.waitForTimeout(1500);
    await a.keyboard.up('d');
    await a.keyboard.down('j');
    const again = (p:Page) => p.locator('#modal.records[open] [data-action=rematch]');
    await Promise.all([a,b].map(p => again(p).waitFor({timeout:135000})));
    await a.keyboard.up('j');
    if (!fallback) {
      for (let i=0;i<20 && outcomes.length<2;i++) await a.waitForTimeout(500);
      assert.deepEqual(outcomes,[200,200]);
      assert.equal(saved.size,2);
    }
    await again(a).click();
    await again(b).filter({hasText:'1 / 2'}).waitFor();
    await again(a).click();
    await again(b).filter({hasText:'0 / 2'}).waitFor();
    await again(a).click();
    await again(b).click();
    for (const p of [a,b]) await click(p,'lockRole');
    for (const p of [a,b]) {
      await p.locator('#modal').waitFor({state:'hidden'});
      await p.locator('#battleLine .playerFace').first().waitFor();
      assert.equal(await p.locator('#battleLine .playerFace').count(),2);
    }
    await a.waitForTimeout(3600);
    assert.deepEqual(errors,[]);
    console.log(mode,'rematch ok');
    if (!fallback) {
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
  const player = await open(url);
  await click(player,'accounts');
  await player.fill('#gameName','queue');
  await player.fill('#gamePass','smoke-' + Date.now());
  await player.click('#accountForm [type=submit]');
  await player.locator('#recoveryCode').waitFor();
  await player.locator('#modal [data-action=back]').last().click();
  await click(player,'multi');
  await click(player,'browseQuick');
  await player.click('[data-format=duel]');
  await click(player,'quick');

  await click(player,'match');
  await click(player,'lockRole');
  await player.waitForSelector('#game');
  await player.keyboard.down('j');
  await player.locator('.resultActions [data-action=rematch]').waitFor({timeout:135000});
  await player.keyboard.up('j');
  await click(player,'rematch');
  await player.locator('#queueStatus').waitFor();
  await click(player,'lockRole');
  await player.waitForSelector('#game');
  assert.deepEqual(errors,[]);
  console.log('quick rematch ok');
} finally {
  await browser.close();
  await app.close();
  web.close();
}
