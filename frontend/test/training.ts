import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';

export async function checkTraining(browser: Browser, url: string) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(6500);
  const coach = page.locator('#tutorialCoach');
  const next = () => coach.locator('[data-action=tutorialPracticeNext]').click();
  const hold = async (key: string, ms = 190) => {
    await page.keyboard.down(key);
    await page.waitForTimeout(ms);
    await page.keyboard.up(key);
  };
  try {
    await page.goto(url);
    await page.click('[data-action=tutorialPracticeStart]');
    assert.equal(await page.isVisible('#gearHud'), false);
    assert.equal(await page.isVisible('#metrics'), false);
    await next();
    await page.waitForSelector('#trainingHalo');
    await next();
    assert.match(await coach.innerText(), /小地图/);
    await next();
    assert.ok(await coach.locator('[data-action=tutorialPracticeNext]').isDisabled());
    for (const key of 'wasd') await hold(key);
    await next();
    await hold('j');
    await next();
    await page.keyboard.press('q');
    await next();
    await page.keyboard.press('e');
    await page.waitForTimeout(500);
    await page.keyboard.press('r');
    await next();
    await page.waitForTimeout(750);
    await page.keyboard.down('Shift');
    await hold('d', 350);
    await page.keyboard.up('Shift');
    await page.keyboard.press('Space');
    await next();
    await page.keyboard.press('t');
    await next();
    await page.click('#shopToggle');
    await page.click('.storeTitle [data-action=shop]');
    await next();
    await page.keyboard.press('Tab');
    await next();
    await page.keyboard.press('g');
    await next();
    await page.keyboard.down('f');
    await next();
    await page.keyboard.up('f');
    assert.match(await page.innerText('#modal'), /训练完成/);
    assert.equal(await page.locator('#trainingHalo,#tutorialCoach,.trainingHidden').count(), 0);
    assert.deepEqual(errors, []);
  } catch (error) {
    if (await coach.count()) console.error(await coach.innerText());
    throw error;
  } finally {
    await page.close();
  }
}
