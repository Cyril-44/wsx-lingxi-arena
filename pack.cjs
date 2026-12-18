// 将本地资源内嵌进一个可离线打开的 HTML 文件。
const fs = require('node:fs');
const path = require('node:path');
const read = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8');
const uri = (name, type) =>
  'data:' + type + ';base64,' + fs.readFileSync(path.join(__dirname, name)).toString('base64');
function buildHtml() {
  const style = read('style.css').replace(
    'url(display.ttf)',
    () => 'url(' + uri('display.ttf', 'font/ttf') + ')',
  );
  return read('index.html')
    .replace(/<link rel="stylesheet".*?>/, () => '<style>' + style + '</style>')
    .replace(/<script src="(\w+\.js)"><\/script>/g, (_, name) => '<script>' + read(name) + '</script>')
    .replace(
      '</body>',
      () =>
        '<template id="font-license">' +
        read('OFL.txt').replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
        '</template></body>',
    );
}

module.exports = { buildHtml };
if (require.main === module) {
  const dir = path.join(__dirname, 'gh-pages');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), buildHtml());
  console.log('已生成 gh-pages/index.html');
}
