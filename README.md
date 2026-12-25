# 灵犀宇宙 · 超能力大作战

> Cloudflare 分拆版处于本地联调阶段。详见[Wrangler、D1、DO 与家庭游戏服联调说明](docs/cloud-local.md)。以下默认服务仍使用一体服。

八张常规地图，支持个人乱斗、3v3 / 5v5 爆破与推塔、5–10 人卧底、10 人亡命快递和 1v1 单挑。游客可以离线练习或好友直连。注册并登录后可以使用快速匹配和服务器房间。

游戏后端不可用时，仍可单机练习或通过「多人游戏 → 创建服务器 → 选择玩法 → WebRTC 直连」和朋友开房。房主逐一发送邀请，好友返回回执。详见[好友直连](docs/play.md#好友直连)。

网页的默认服务器为 `https://13xd40rk12307.vicp.fun`。点主页面齿轮进入「设置 → 高级设置」，可检测服务器状态、切换服务器或恢复默认服务器。账号和正式战绩按服务器隔离。单人和直连战绩只存本机，卧底不计战绩。后端在本机运行，花生壳转发 HTTP 和 WebSocket，详见[部署说明](docs/deployment.md)。

主页面可进入[新手教程](docs/play.md#新手教程与设置)或单人游戏。教程包含基础篇和六个赛制分支，支持账号同步和 AI 体验赛。多人游戏先展示公开房间，再提供快速匹配、手动连接与创建服务器三个入口。本机后端启动后，可在 [服务器管理台](http://127.0.0.1:8080/admin/) 查看对局、管理账号和调整 CORS。管理密钥默认生成在 `backend/data/admin.token`，详见[服务器管理台说明](docs/deployment.md#服务器管理台)。

## 本地开发

安装 Node.js 22.18 或更高版本，在仓库根目录运行以下命令。

```sh
npm ci
npm run dev
```

打开 <http://localhost:5173>。前端开发服务器将账号和联机请求转发至本机的 8080 端口。首次启动时后端自动创建 SQLite 数据库。使用两个独立浏览器窗口即可测试好友房。

## 构建与运行

```sh
npm run build
npm test
npm start
```

`npm start` 只启动常驻后端。将 [gh-pages/](gh-pages/) 的内容放到静态站点，跨域部署时设置 [config.json](frontend/public/config.json) 中的后端地址和后端的 `FRONTEND_ORIGINS`。直接双击 [gh-pages/index.html](gh-pages/index.html) 可离线练习或使用直连邀请文本。

| 目录 | 职责 |
| --- | --- |
| [frontend/](frontend/) | Vue 3 主页面、Canvas 渲染、浏览器输入、网络客户端 |
| [backend/](backend/) | Fastify、WebSocket 房间、服务端模拟、SQLite 账号和战绩 |
| [shared/](shared/) | TypeScript 战斗引擎、地图、能力、数据包编解码 |
| [gh-pages/](gh-pages/) | 前端发布产物，构建后更新 |

[开发规范](AGENTS.md) · [玩法指南](docs/play.md) · [架构与同步协议](docs/architecture.md) · [开发与测试](docs/development.md) · [部署与数据](docs/deployment.md) · [文档库](docs/README.md)
