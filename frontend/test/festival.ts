// Run the production UI against an isolated local Wrangler database.
import type { Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { startSite } from './site';
import { closeBulletin } from './bulletin.ts';

const site = await startSite();
const { browser, url } = site;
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
  const wallet = (body?: object) => fetch(site.backend+'/admin/api/players/1/wallet',{
    method:body?'POST':'GET',
    headers: {authorization:'Bearer '+site.adminToken},
    body:JSON.stringify(body),
  });
  const grant=await wallet({name:'星河',request:crypto.randomUUID(),coins:1500,diamonds:100,reason:'装扮兑换测试'});
  assert.equal(grant.status,200);
  await click(p,'back');
  await click(p,'festival');
  await p.locator('.purse',{hasText:'1500 金币'}).waitFor();
  await p.click('[data-tab="3"]');
  // A second submission of a successful purchase must not deduct funds again.
  async function redeem(index:number,coins:number,diamonds:number) {
    const prize=p.locator('[data-index="'+index+'"]');
    await prize.click();
    const paid=p.waitForResponse(r=>r.url().endsWith('/profile') && r.request().postDataJSON().action==='buy');
    await p.click('[data-confirm]');
    const response=await paid;
    assert.equal(response.status(),200,await response.text());
    await prize.locator('small',{hasText:'穿戴'}).waitFor();
    assert.deepEqual(await p.locator('.purse b').allTextContents(),['◉ '+coins+' 金币','◆ '+diamonds+' 钻石']);
    const replay=await fetch(site.backend+'/profile',{method:'POST',headers:{origin:url},body:response.request().postData()});
    assert.equal(replay.status,400);
    assert.match((await replay.json()).error,/已拥有/);
    const balance=await (await wallet()).json();
    assert.equal(balance.coins,coins);
    assert.equal(balance.diamonds,diamonds);
    assert.equal(await prize.getAttribute('aria-pressed'),'false');
    await p.click('[data-equip]');
    await prize.locator('small',{hasText:'已穿戴'}).waitFor();
  }
  await redeem(0,1420,100);
  await redeem(5,1420,76);
  await redeem(7,940,36);
  await p.locator('.ticket .plume').first().waitFor();
  assert.equal(await p.locator('.ticket strong').getAttribute('data-ink'),'8');
  assert.equal(await p.innerText('.ticket em'),'破晓领航员');
  await click(p,'back');
  await click(p,'settings');
  await click(p,'accountSettings');
  const frames = p.locator('.accountFrames');
  const worn = p.locator('#accountBtn .medallion .plume').first();
  await frames.locator('button').first().click();
  await frames.locator('[data-frame="9"][aria-pressed=true]').waitFor();
  assert.equal(await frames.locator('[data-frame]').count(),2);
  await frames.locator('[data-frame="0"]').click();
  await frames.locator('[data-frame="0"][aria-pressed=true]').waitFor();
  assert.equal(await worn.count(),0);
  await frames.locator('[data-frame="9"]').click();
  await frames.locator('[data-frame="9"][aria-pressed=true]').waitFor();
  await worn.waitFor({state:'attached'});
  await click(p,'logout');
  await p.locator('.accountIdentity strong',{hasText:'游客'}).waitFor();
  assert.equal(await frames.count(),0);
  assert.equal(await worn.count(),0);
  await p.click('#settingsSignup');
  await p.fill('#gameName','繁星');
  await p.fill('#gamePass','test-career-123');
  await p.click('#accountForm [type=submit]');
  await p.locator('#recoveryCode').waitFor();
  await click(p,'accountSettings');
  await frames.locator('button').first().click();
  await frames.locator('[data-frame="0"][aria-pressed=true]').waitFor();
  assert.equal(await frames.locator('[data-frame]').count(),1);
  assert.equal(await worn.count(),0);
  await click(p,'logout');
  await p.click('#settingsLogin');
  await p.fill('#gameName','星河');
  await p.fill('#gamePass','test-career-123');
  await p.click('#accountForm [type=submit]');
  await worn.waitFor({state:'attached'});
  await p.reload();
  await closeBulletin(p);
  await p.locator('#accountBtn',{hasText:'星河'}).waitFor();
  await worn.waitFor({state:'attached'});
  await click(p,'festival');
  await p.locator('.ticket .plume').first().waitFor();
  assert.equal(await p.locator('.ticket strong').getAttribute('data-ink'),'8');
  assert.equal(await p.innerText('.ticket em'),'破晓领航员');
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
  await p.locator('#matchIntro .mine .ringArt .plume').first().waitFor({state:'attached'});
  assert.equal(await p.locator('#matchIntro .mine .ename').getAttribute('data-ink'),'8');
  assert.equal(await p.locator('#matchIntro .mine .gilt').textContent(),'破晓领航员');
  await p.waitForTimeout(3700);
  await p.keyboard.down('d');
  await p.waitForTimeout(3400);
  await p.keyboard.up('d');
  if(process.env.TOWN_PREVIEW) await p.screenshot({path:process.env.TOWN_PREVIEW});
  assert.equal(await p.locator('#store').isVisible(),false);
  assert.deepEqual(errors,[]);
  console.log('装扮兑换、重复扣款保护、账号头像框切换与隔离、刷新恢复、年度卡、动画与移动端检查通过');
} catch (e) {
  for (const p of browser.contexts().flatMap(ctx => ctx.pages()))
    console.error((await p.locator('#modal').textContent())?.slice(0,260), errors);
  throw e;
} finally {
  await site.stop();
}
