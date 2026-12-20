import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CAST } from '../../shared/powers.ts';
test('离线包只包含游戏和必要的字体许可，项目文档留在 docs 目录', () => {
  const html = release();
  assert.match(html, /id="font-license"/);
  assert.match(html, /id="settingsPanel"/);
  assert.match(html, /操作说明/);
  assert.match(html, /键位设置/);
  assert.match(html, /高级设置/);
  assert.doesNotMatch(html, /原著对照|readingNotes|sourceList|data-action=["']source["']|读者讨论|持有者待核实/);
  assert.doesNotMatch(html, /weread\.qq\.com|tieba\.baidu\.com|search\.dangdang\.com|\bdocs\/|\.md\b/i);
  for (const card of CAST) {
    assert.ok(!('note' in card || 'book' in card), card.ability);
  }
});

test('全站角色资料不读取浏览器里的旧自定义头像', () => {
  assert.doesNotMatch(release(), /arena-portraits/);
});

function release() {
  return fs.readFileSync(new URL('../../gh-pages/index.html', import.meta.url), 'utf8');
}
test('Vite 单文件包含完整入口和离线资源', () => {
  const html = release();
  assert.ok(html.includes('id="bootStatus"'));
  assert.ok(!html.includes('/src/main.ts'));
  assert.ok(!html.includes('href="./gh-pages/"'));
  assert.doesNotMatch(html, /<script\b[^>]*\bsrc=|<link\b[^>]*rel=["']stylesheet|url\(display\.ttf\)/i);
  assert.match(html, /data:font\/ttf;base64,/);
});

test('gh-pages 与当前 Vite 构建和默认运行时配置一致', async () => {
  const { build } = await import('vite');
  const result = await build({
    root: fileURLToPath(new URL('../', import.meta.url)),
    logLevel: 'silent',
    build: { write: false },
  });
  assert.ok('output' in result);
  const page = result.output.find((asset) => asset.fileName === 'index.html');
  assert.ok(page && page.type === 'asset' && page.source === release(), '请运行 npm run build 更新发布页');

  assert.deepEqual(
    fs.readFileSync(new URL('../../gh-pages/config.json', import.meta.url)),
    fs.readFileSync(new URL('../public/config.json', import.meta.url)),
  );
});
