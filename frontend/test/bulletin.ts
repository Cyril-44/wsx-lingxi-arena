import type { Page } from 'playwright-core';

export async function closeBulletin(page: Page) {
  await page.locator('#modal.bulletin[open], #modal[open] #serviceNotice').waitFor();
  if (await page.locator('#serviceNotice').count()) {
    await page.getByRole('button', { name: '我知道了' }).click();
    await page.waitForFunction(() => !!localStorage.getItem('lx.serviceNotice'));
    await page.locator('#modal').waitFor({ state: 'hidden' });
    return;
  }
  if (await page.locator('.betaPages[data-welcome]').count()) {
    await page.locator('#modal .close').click();
    await page.locator('.betaPages:not([data-welcome])').waitFor();
  }
  await page.locator('#modal.bulletin[open] .close').click();
  await page.locator('#modal').waitFor({ state: 'hidden' });
}
