import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';
import { closeBulletin } from './bulletin.ts';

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
    await closeBulletin(page);
    await page.click('[data-action=tutorialPracticeStart]');
    assert.ok(await page.isDisabled('[data-chapter=bomb]'));
    await page.click('[data-chapter=basics]');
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
    await page.click('#courseDone [data-action=courseTree]');
    assert.match(await page.innerText('[data-chapter=basics]'), /已完成/);
    await page.click('[data-chapter=bomb]');
    await page.click('[data-answer="0"]');
    assert.ok(await page.isDisabled('[data-action=courseNext]'));
    await page.click('[data-answer="1"]');
    await page.click('[data-action=courseNext]');
    await page.keyboard.press('g');
    await next();
    await page.keyboard.down('f');
    await next();
    await page.keyboard.up('f');
    assert.match(await page.innerText('#modal'), /训练完成/);
    assert.equal(await page.locator('#trainingHalo,#tutorialCoach,.trainingHidden').count(), 0);
    await page.click('#courseDone [data-action=courseTree]');
    await page.click('[data-chapter=solo]');
    await page.click('[data-answer="0"]');
    await page.click('[data-action=courseNext]');
    await page.reload();
    await closeBulletin(page);
    await page.click('[data-action=tutorialPracticeStart]');
    await page.click('[data-chapter=solo]');
    assert.match(await page.innerText('#courseScene'), /寻找补给/);
    await page.click('[data-action=courseSkip]');
    assert.match(await page.innerText('[data-chapter=solo]'), /已跳过/);
    for (const [id, answers] of Object.entries({
      solo: [1, 1],
      tower: [1, 0, 0],
      spy: [1, 0, 1],
      freight: [0, 1, 0],
      duel: [0, 1, 0],
    })) {
      await page.click('[data-chapter=' + id + ']');
      for (const answer of answers) {
        await page.click('[data-answer="' + answer + '"]');
        await page.click('[data-action=courseNext]');
      }
      await page.click('#courseDone [data-action=courseTree]');
      assert.match(await page.innerText('[data-chapter=' + id + ']'), /已完成/);
    }
    assert.match(await page.innerText('.courseInfo'), /7 \/ 7/);
    for (const mode of ['solo', 'tower', 'bomb', 'spy', 'freight', 'duel']) {
      await page.click('[data-trial=' + mode + ']');
      await page.waitForSelector('#game[data-trial=' + mode + ']');
      assert.equal(await page.locator('#tutorialCoach').count(), 0);
      await page.click('[data-action=pause]');
      await page.click('#pauseMenu [data-action=courseTree]');
      assert.match(await page.innerText('[data-trial=' + mode + ']'), /体验一局/);
    }
    assert.deepEqual(errors, []);
  } catch (error) {
    if (await coach.count()) console.error(await coach.innerText());
    throw error;
  } finally {
    await page.close();
  }
}
