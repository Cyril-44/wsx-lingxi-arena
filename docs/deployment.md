# GitHub Pages 与本地常驻后端

## 部署关系

`https://tpbl543.github.io` 提供静态网页。前端从发布目录的 `config.json` 读取推荐服务器。浏览器通过花生壳映射的公网地址直连本机 Node.js 服务。账号、联机、在线人数、角色资料和建议统一使用该服务。无需额外的账号网关或网页托管服务。

## 本机后端

在仓库根目录执行 `npm ci`、`npm run build`、`npm start`。仅运行后端时可单独执行 `npm run build -w backend` 后再运行 `npm start`。配置可通过环境变量或 `backend/.env` 提供，后者参考 `backend/.env.example`。仅供正式使用时可收窄允许来源。

```dotenv
HOST=127.0.0.1
PORT=8080
FRONTEND_ORIGINS=https://tpbl543.github.io
DATABASE_PATH=data/arena.sqlite
```

- 默认也允许本地 Vite 开发来源。来源包含协议、域名及非默认端口，不带路径或末尾斜线。多项用逗号分隔。更改后重启后端生效，重启会中断对局。
- 花生壳客户端与后端运行在同一网络环境时，将 `https://13xd40rk12307.vicp.fun` 映射到 `http://127.0.0.1:8080`。跨主机、虚拟机或 WSL 使用时，先确认运行花生壳的环境能访问本地目标。公网入口需支持 HTTPS 和 WSS，保留浏览器 Origin、请求体和 WebSocket 升级头。
- 转发整个服务，包括 `GET /healthz`、`POST /profile`、`GET/POST /cards`、预检 OPTIONS 和 `/rooms/v2` 的 WebSocket 连接。无需发布数据库、源码目录或后端静态文件。
- 先确认本机 `http://127.0.0.1:8080/healthz` 返回 `{"ok":true}`。接通映射后再从外网检查 `https://13xd40rk12307.vicp.fun/healthz`，从正式网页验证登录、两个账号进房和断线重连。健康检查只验证 HTTP 路由。

## 静态前端

把 `gh-pages/index.html` 和 `gh-pages/config.json` 一起发布到实际使用的 Pages 目录。仓库推送与目标站点发布是独立步骤。工作流只能部署所在仓库获授权的 Pages 站点。脚本、字体、许可和样式均随单文件打包。

```json
{"backend":"https://13xd40rk12307.vicp.fun"}
```

配置源为 `frontend/public/config.json`。仅填服务来源，不含路径、查询参数、凭据或密钥。开发模式默认通过 Vite 代理访问本机后端。直接打开 HTML 文件只能单机练习。网页配置读取失败时仍允许单机和手动选服。

大厅的「高级设置」可覆盖推荐地址或恢复推荐。自定义选择保存在当前浏览器的站点目录下。切换时刷新页面，重新初始化 HTTP、WebSocket 和角色资料。会话、返房票据、待同步记录和在线统计按服务器隔离。凭据派生包含服务器来源，同一数据库应使用稳定的公网域名注册和登录。变更域名后需通过找回码重设密码。此次不迁移旧账号。

## 数据和运维

- 默认 SQLite 文件为 `backend/data/arena.sqlite`。启动时按编号应用 `backend/migrations/`。数据目录需要持久化，使用 SQLite 在线备份或停服后备份整个数据目录。
- 账号、战绩、角色资料、建议、限流和迁移记录直接读写 SQL。内存保留活动房间、进行中的战局、重连状态和 30 秒一次性入场票。当前只运行一个后端实例。
- 需要管理员时，先注册游戏账号，再设置匹配该账号的 `ADMIN_PLAYER_ID` 和 `ADMIN_PLAYER_NAME`。两项同时匹配才允许管理账号、查看建议和发布角色资料。

[开发与打包](development.md) · [返回文档库](README.md)
