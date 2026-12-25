# 用《超能力大作战》学 GitHub

本项目开发必须使用 Git，按阶段提交，验证后推送到原仓库。具体要求见 [开发规范](../AGENTS.md)。你将学会保存源码、查看修改记录、发布试玩链接，以及在改坏游戏时回到之前的版本。

- **Git** 在本地记录文件的变化。
- **GitHub** 让你把项目保存在网上。一个项目通常放在一个仓库（Repository）里。
- **提交（Commit）** 相当于给一组修改存档，并写一句说明。
- **分支（Branch）** 让你单独试验改动。一般把稳定版本放在主分支 `main`。
- **GitHub Pages** 可以把仓库里的 HTML、CSS 和 JavaScript 发布成可访问的网页。

## 本项目的发布目录

前端源码在 `frontend/`，共享规则在 `shared/`，控制服务在 `worker/`，游戏服在 `backend/`。GitHub Pages 只负责发布静态文件。发布时需要同时包含 `gh-pages/index.html` 和 `gh-pages/config.json`。后端运行和跨域配置见[部署说明](deployment.md)。

## 一、在本机保存修改

在仓库根目录执行以下命令，确认当前分支和修改范围。

```sh
git status
git log --oneline -5
npm ci
```

例如修改 `shared/powers.ts` 中某个技能的说明后，重新构建并测试，再把源码和对应发布文件放在同一次提交里。

```sh
npm run build
npm test
git diff --stat
git add shared/powers.ts gh-pages/index.html gh-pages/config.json
git diff --cached --stat
git commit -m "更新技能说明和发布页"
```

检查提交内容，确认没有 `.env`、数据库文件或个人访问凭据。在本项目的 `main` 分支上执行以下命令，推送后核对两次输出的提交哈希相同。

```sh
git push origin main
git rev-parse HEAD
git ls-remote origin refs/heads/main
git status -sb
```

## 二、发布静态前端

推送发布文件到 `main` 时，Pages 工作流构建并上传静态包。未启用 Pages 的 fork 自动跳过部署，仍可在 Actions 中下载构建产物。手动运行工作流会尝试部署到当前仓库的 Pages 站点。

部署时，工作流把 `gh-pages/` 的内容直接发布到站点根目录。访问工作流返回的站点地址即可，无需追加 `gh-pages/`。手动部署到其他站点时，也请把 `index.html` 和 `config.json` 放在同一目录。

上线前用两个独立浏览器窗口验证创建房间、加入、开战和刷新返房。若只能离线练习，先检查后端是否在运行，浏览器实际加载的配置是否正确，再检查后端允许的来源及 WebSocket 反代。

[返回文档库](README.md)
