// Run against the local production build and two independent browser contexts.
import { chromium, type Page } from 'playwright-core';
import { createServer as staticServer } from 'node:http';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createServer } from '../../backend/src/server.ts';
import { closeBulletin } from './bulletin.ts';

let backend: string;
const web = staticServer((req,res) => {
  const cfg = req.url === '/config.json';
  res.setHeader('content-type',cfg ? 'application/json' : 'text/html; charset=utf-8');
  res.end(cfg ? JSON.stringify({backend}) : readFileSync(new URL('../../gh-pages/index.html',import.meta.url)));
});
web.listen(0,'127.0.0.1');
await once(web,'listening');
const url = 'http://127.0.0.1:' + (web.address() as import('node:net').AddressInfo).port;
const app = createServer({ file: ':memory:', origins: [url] });
const browser = await chromium.launch(process.env.CHROME_PATH ?
  { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
const click = (p: Page,a: string) => p.locator('[data-action='+a+']:visible').first().click();
const errors: string[] = [];
async function player(name: string) {
  const p = await browser.newPage({viewport:{width:1360,height:860}});
  p.setDefaultTimeout(13000);
  p.on('pageerror',e => errors.push(e.message));
  await p.goto(url);
  await closeBulletin(p);
  await click(p,'accounts');
  await p.fill('#gameName',name);
  await p.fill('#gamePass','test-career-123');
  await p.click('#accountForm [type=submit]');
  await p.locator('#recoveryCode').waitFor();
  await p.locator('#modal [data-action=back]').last().click();
  return p;
}
try {
  backend=await app.listen({port:0,host:'127.0.0.1'});
  const p=await player('星河');
  await click(p,'festival');
  await p.locator('#festival [role=status]:empty').waitFor({state:'attached'});
  await p.click('[data-slot=frame][data-item="6"]');
  await p.locator('.ticket .plume').first().waitFor();
  if(process.env.FEST_PREVIEW) await p.screenshot({path:process.env.FEST_PREVIEW});
  await p.click('[data-tab="3"]');
  assert.equal(await p.locator('[data-slot]').count(),8);
  await p.click('[data-index="7"]');
  await p.click('[data-confirm]');
  await p.locator('#festival [role=status]',{hasText:'不足'}).waitFor();
  await p.click('[data-tab="5"]');
  const selector=p.locator('.festSkills .heroPicker');
  assert.equal(await selector.locator('button').count(),25);
  const prints=new Set<string>();
  for(let i=0;i<25;i++) {
    await selector.locator('[data-character="'+i+'"]').click();
    const images=await p.locator('.festSkills figure canvas').evaluateAll(nodes=>nodes.map(el=>(el as HTMLCanvasElement).toDataURL()));
    assert.equal(images.length,3);
    for(const image of images)prints.add(image);
  }
  assert.equal(prints.size,75);
  if(process.env.CAST_PREVIEW) await p.screenshot({path:process.env.CAST_PREVIEW});
  await p.click('[data-tab="4"]');
  const download=p.waitForEvent('download');
  await p.click('[data-save]');
  assert.match((await download).suggestedFilename(),/2026.png/);
  await p.click('[data-show]');
  await p.click('.trainShow button');
  await p.setViewportSize({width:390,height:844});
  await p.click('[data-tab="0"]');
  assert.equal(await p.locator('#modal').evaluate(el=>el.scrollWidth<=el.clientWidth+2),true);
  await click(p,'back');
  await p.setViewportSize({width:1360,height:860});
  await click(p,'single');
  await p.click('[data-format=gift]');
  await click(p,'start');
  await p.locator('#game').waitFor();
  await p.waitForTimeout(3700);
  await p.keyboard.down('d');
  await p.waitForTimeout(3400);
  await p.keyboard.up('d');
  if(process.env.TOWN_PREVIEW) await p.screenshot({path:process.env.TOWN_PREVIEW});
  assert.equal(await p.locator('#store').isVisible(),false);
  assert.deepEqual(errors,[]);
  console.log('双旦试穿、商店余额校验、年度卡导出、跨年动画、移动端检查通过');
} catch (e) {
  for (const p of browser.contexts().flatMap(ctx => ctx.pages()))
    console.error((await p.locator('#modal').textContent())?.slice(0,260), errors);
  throw e;
} finally {
  await browser.close();
  await app.close();
  web.close();
}
