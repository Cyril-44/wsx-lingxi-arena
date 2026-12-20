# 分开部署静态前端和常驻后端

## 后端

在仓库根目录执行 `npm ci` 和 `npm run build`。参考 `backend/.env.example` 新建 `backend/.env`，也可直接设置环境变量。以下示例假设前端托管在 `https://play.example.com`，后端通过 `https://api.example.com` 对外提供服务。

```dotenv
HOST=127.0.0.1
PORT=8080
FRONTEND_ORIGINS=https://play.example.com
DATABASE_PATH=data/arena.sqlite
```

运行 `npm start`，访问本机 `http://127.0.0.1:8080/healthz` 应得到 `{"ok":true}`。用进程管理器保持后端常驻。反向代理需转发 `POST /profile`、`OPTIONS /profile` 以及 `/rooms/v2` 的 WebSocket 升级请求，保留浏览器 Origin。默认监听回环地址，若代理在另一台机器上需按网络布局调整监听地址。

`FRONTEND_ORIGINS` 支持逗号分隔的多个完整来源，包含协议和必要的端口，不含路径或末尾斜线。若页面位于 `https://example.github.io/project/gh-pages/`，填 `https://example.github.io`。添加前端地址后重启服务，注意活跃对局会中断。

## 前端

把 `gh-pages/` 中的文件部署到任何静态站点。在发布目录的 `config.json` 中写入后端来源。

```json
{"backend":"https://api.example.com"}
```

客户端据此连接 `https://api.example.com/profile` 和 `wss://api.example.com/rooms/v2`。可以在部署时单独替换配置，无需重新编译。若要让配置随每次构建保留，修改 `frontend/public/config.json`。默认空字符串表示同源，适合本地开发或已设置同源反代的站点。纯静态托管需要另配后端。不要在公开配置里写入凭据。

## 数据和运维

- 后端相对路径以 `backend/` 为工作目录。默认 SQLite 文件在 `backend/data/arena.sqlite`，启动时按编号应用 `backend/migrations/` 中尚未执行的 SQL。数据目录要持久化，使用 SQLite 在线备份或停止服务后备份完整数据目录。
- 账号注册、登录、找回、游戏内管理和战绩查询统一走 `/profile`。若需要管理员，先注册账号，再设置匹配同一用户的 `ADMIN_PLAYER_ID` 和 `ADMIN_PLAYER_NAME`。未配置时没有游戏管理员。原站点管理页面已移除。
- 只运行一个后端实例。房间、聊天转发、重连票据和进行中的战局依赖进程内存，数据库只保存账号、战绩、限流数据和迁移记录。
- 正式 Pages 通过 config.json 的 accountOrigins 按页面来源连接原账号服务，保留既有账号和战绩。房间地址仍由 backend 决定。自托管反向代理还需转发 /cards 的 GET、POST 和 OPTIONS。自托管编辑权限要求已配置的管理员为游戏账号 tpbl543。

[开发与打包](development.md) · [返回文档库](README.md)
