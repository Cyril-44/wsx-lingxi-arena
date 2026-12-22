import type { Page } from 'playwright-core';

export async function closeBulletin(page: Page) {
  await page.locator('#modal.bulletin[open] .close').click();
  await page.locator('#modal').waitFor({ state: 'hidden' });
}
