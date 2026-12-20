// 用 node serve.cjs 启动，仅提供游戏需要的资源。
const http = require('node:http');
const fs = require('node:fs');
const types = {
  'index.html': 'text/html; charset=utf-8',
  'gh-pages/index.html': 'text/html; charset=utf-8',
  'style.css': 'text/css',
  'display.ttf': 'font/ttf',
  'powers.js': 'text/javascript',
  'peerjs.js': 'text/javascript',
  'presence.js': 'text/javascript',
  'recovery.js': 'text/javascript',
  'online.js': 'text/javascript',
  'relay.js': 'text/javascript',
  'undercover.js': 'text/javascript',
  'case-ui.js': 'text/javascript',
  'accounts.js': 'text/javascript',
  'app.js': 'text/javascript',
  'maps.js': 'text/javascript',
  'tactics.js': 'text/javascript',
  'battle.js': 'text/javascript',
  'portraits.js': 'text/javascript',
  'draw.js': 'text/javascript',
};
http
  .createServer((req, res) => {
    const route = req.url.split('?')[0].slice(1);
    const name = route === 'gh-pages' || route === 'gh-pages/' ? 'gh-pages/index.html' : route || 'index.html';
    if (!Object.hasOwn(types, name)) return res.writeHead(name === 'favicon.ico' ? 204 : 404).end();
    fs.readFile(__dirname + '/' + name, (err, content) => {
      if (err) return res.writeHead(404).end();
      res.writeHead(200, { 'Content-Type': types[name], 'Cache-Control': 'no-store' }).end(content);
    });
  })
  .listen(Number(process.env.PORT || 3000), '0.0.0.0');
