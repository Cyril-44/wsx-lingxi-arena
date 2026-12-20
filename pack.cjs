// 将本地资源内嵌进一个可离线打开的 HTML 文件。
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const read = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8');
const uri = (name, type) =>
  'data:' + type + ';base64,' + fs.readFileSync(path.join(__dirname, name)).toString('base64');
// 根目录按文件内容更新资源地址，避免发布后新页面仍执行旧脚本。
function versionAssets(html) {
  return html.replace(/(src|href)="([\w-]+\.(?:js|css))(?:\?v=[\w-]+)?"/g, (_, attr, name) => {
    const version = createHash('sha256').update(read(name)).digest('hex').slice(0, 12);
    return attr + '="' + name + '?v=' + version + '"';
  });
}
function buildHtml() {
  const style = read('style.css').replace(
    'url(display.ttf)',
    () => 'url(' + uri('display.ttf', 'font/ttf') + ')',
  );
  return read('index.html')
    .replace('<a href="./gh-pages/">打开单文件版</a>', '<a href="">重新载入</a>')
    .replace(/<link rel="stylesheet".*?>/, () => '<style>' + style + '</style>')
    .replace(/<script src="([\w-]+\.js)(?:\?v=[\w-]+)?"><\/script>/g, (_, name) => '<script>' + read(name) + '</script>')
    .replace(
      '</body>',
      () =>
        '<template id="font-license">' +
        read('OFL.txt').replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
        '</template></body>',
    );
}

module.exports = { buildHtml, versionAssets };
if (require.main === module) {
  const source = read('index.html');
  const updated = versionAssets(source);
  if (updated !== source) fs.writeFileSync(path.join(__dirname, 'index.html'), updated);
  const dir = path.join(__dirname, 'gh-pages');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), buildHtml());
  console.log('已生成 gh-pages/index.html');
}
