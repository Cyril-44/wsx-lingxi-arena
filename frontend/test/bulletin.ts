import type { Page } from 'playwright-core';

export async function closeBulletin(page: Page) {
  await page.locator('#modal.bulletin[open]').waitFor();
  if (await page.locator('.betaPages[data-welcome]').count()) {
    await page.locator('#modal .close').click();
    await page.locator('.betaPages:not([data-welcome])').waitFor();
  }
  await page.locator('#modal.bulletin[open] .close').click();
  await page.locator('#modal').waitFor({ state: 'hidden' });
}
