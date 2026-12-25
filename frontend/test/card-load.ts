import assert from 'node:assert/strict';
import { startSite } from './site';

const account = { name: '测试管理员', key: 'b'.repeat(64) };
const site = await startSite({ adminName: account.name, adminId: '1' });
const { browser, backend, url: origin } = site;
try {
  const page = await browser.newPage();
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 320;
    const c = canvas.getContext('2d')!;
    for (let i = 0; i < 320; i++) {
      c.fillStyle = 'rgb(' + (i % 256) + ',80,90)';
      c.fillRect(0, i, 320, 1);
    }
    return canvas.toDataURL('image/jpeg', 0.9);
  });
  async function post(url: string, action: string, card?: object) {
    const r = await fetch(new URL(url, backend), {
      method: 'POST',
      headers: { origin },
      body: JSON.stringify({ ...account, action, card }),
    });
    assert.equal(r.status, 200);
  }
  await post('/profile', 'register');
  await post('/cards', 'publish', { p: 23, revision: 0, alias: '测试', ability: '演示', image });
  const sizes: Promise<number>[] = [];
  page.on('response', (r) => {
    if (r.url().startsWith(backend + '/cards?')) {
      sizes.push(r.status() === 204 ? Promise.resolve(0) : r.body().then(body => body.byteLength));
    }
  });
  console.log('visit,requests,bodyBytes');
  for (const stage of ['cold', 'warm', 'rename']) {
    if (stage === 'rename')
      await post('/cards', 'publish', { p: 23, revision: 1, alias: '改名', ability: '演示', image });
    sizes.length = 0;
    if (stage === 'cold') await page.goto(origin);
    else await page.reload();
    await page.waitForTimeout(1500);
    const bytes = (await Promise.all(sizes)).reduce((sum, value) => sum + value, 0);
    assert.equal(sizes.length, stage === 'cold' ? 2 : 1);
    assert.equal(bytes === 0, stage === 'warm');
    console.log([stage, sizes.length, bytes].join(','));
  }
} finally {
  await site.stop();
}
