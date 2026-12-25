import type { Browser } from 'playwright-core';
import assert from 'node:assert/strict';
export async function checkPanel(browser: Browser, address: string, token: string) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
  page.setDefaultTimeout(5000);
  try {
    await page.goto(address + '/admin/');
    await page.fill('#token', token);
    await page.click('#login button');
    await page.waitForSelector('#total');
    assert.ok(Number(await page.innerText('#dau')) >= 1);
    await page.click('[data-tab=history]');
    await page.waitForSelector('#historyFilters');
    await page.selectOption('#historyFilters [name=mode]', 'duel');
    await page.fill('#historyFilters [name=q]','未参战玩家');
    await page.click('#historyFilters [type=submit]');
    await page.locator('#historyRows',{hasText:'暂无符合条件的对局'}).waitFor();
    await page.click('#historyFilters [type=reset]');
    assert.equal(await page.inputValue('#historyFilters [name=mode]'),'');
    await page.click('[data-tab=network]');
    await page.waitForSelector('#rates article');
    assert.equal(await page.locator('#trafficTrend div').count(),24);
    assert.equal(await page.inputValue('#budget'),'1000');
    await page.click('[data-tab=suggestions]');
    const suggestion = page.locator('#suggestionRows tr', { hasText: '改进大厅' });
    await suggestion.waitFor();
    assert.match(await suggestion.innerText(), /本地测试.*玩法建议/s);
    assert.match(await suggestion.innerText(), /希望能直接查看地图。\n保留 <b>原文<\/b>.*主页面/s);
    assert.equal(await suggestion.locator('b').count(), 0);
    await page.click('#refreshSuggestions');
    await page.locator('#suggestionStatus', { hasText: '已显示 1 条' }).waitFor();
    assert.equal(await suggestion.count(), 1);
    await page.click('[data-tab=stats]');
    await page.waitForSelector('#modeRows tr');
    assert.equal(await page.locator('#modeRows tr').count(), 7);
    await page.click('[aria-label="仅查看爆破"]');
    assert.equal(await page.locator('#modeRows tr').count(), 1);
    await page.check('#modePicker input[value=solo]');
    await page.selectOption('#metric', 'seconds');
    assert.equal(await page.locator('#modeRows tr').count(), 2);
    assert.equal(await page.innerText('#barTitle'), '已知时长占比');
    await page.click('#allModes');
    await page.click('#daily');
    await page.waitForFunction(() => document.getElementById('point')?.textContent?.includes('活跃账号'));
    assert.match(await page.inputValue('#month'), /^\d{4}-\d{2}$/);
    assert.equal(await page.locator('#dailyActivity').count(), 0);
    await page.click('[data-tab=audit]');
    await page.waitForSelector('#incidents tr');
    await page.click('[data-tab=origins]');
    await page.waitForFunction(() => !!document.querySelector<HTMLTextAreaElement>('#list')?.value);
    const original = await page.inputValue('#list');
    page.on('dialog', (dialog) => dialog.accept());
    await page.fill('#list', original + '\nhttps://example.org');
    await page.click('#apply');
    await page.waitForSelector('#message:visible');
    await page.click('#reset');
    await page.waitForFunction(
      (v) => document.querySelector<HTMLTextAreaElement>('#list')?.value === v,
      original,
    );
    await page.click('[data-tab=players]');
    await page.waitForSelector('#users tr');
    assert.ok((await page.innerText('#users')).includes('本地测试'));
    await page.getByRole('button', {name:'本地测试的钱包'}).click();
    await page.fill('#wallet [name=coins]', '85');
    await page.fill('#wallet [name=diamonds]', '7');
    await page.fill('#wallet [name=reason]', '活动奖励');
    await page.click('#wallet button[type=submit]');
    await page.locator('#wallet output', {hasText:'发放成功'}).waitFor();
    await page.locator('#wallet tbody', {hasText:'活动奖励'}).waitFor();
    assert.match(await page.innerText('#balance'), /85 金币.*7 钻石/);
    await page.click('#closeWallet');
    assert.equal(await page.locator('#users :checked').count(), 0);
    await page.check('#all');
    assert.ok(await page.isEnabled('[data-op=rename]'));
    await page.click('[data-sort=login]');
    await page.click('#exit');
    await page.waitForSelector('#token');
    assert.equal(await page.inputValue('#token'), '');
  } finally {
    await page.close();
  }
}
