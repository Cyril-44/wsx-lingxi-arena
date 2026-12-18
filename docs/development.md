# 开发与打包

## 文件分工

| 文件 | 用途 |
|---|---|
| `powers.js` | 能力与难度配置。每个技能末尾两个数字分别是体力消耗和冷却秒数 |
| `battle.js` | 伤害、碰撞、AI、技能互动、缩圈和胜负 |
| `draw.js` | 用 Canvas 绘制地图、角色、特效和状态栏 |
| `app.js` | 菜单、输入、音效、暂停和结算 |
| `index.html`、`style.css` | 页面结构与外观 |
| `portraits.js`、`display.ttf`、`OFL.txt` | 原创头像、本地图片存储、Noto Sans SC 字体子集和字体许可 |
| `test.cjs` | 战斗、技能组合、角色设定和离线包的回归测试 |
| `serve.cjs`、`pack.cjs` | 本地 HTTP 服务、离线 HTML 打包 |

## 运行与检查

在项目根目录使用 Node.js 22 或更新版本，无需安装第三方依赖。

| 命令 | 用途 |
| --- | --- |
| `node serve.cjs` | 启动开发服务器，打开 <http://localhost:3000>，按 Ctrl+C 停止 |
| `node --test test.cjs` | 运行自动测试 |
| `node pack.cjs` | 将运行资源内嵌到 `gh-pages/index.html`，可单独复制并离线打开 |

源码入口 `index.html` 依赖同目录中的脚本、样式和字体。发布页 `gh-pages/index.html` 随源码提交。改动游戏后，先运行 `node pack.cjs`，再运行 `node --test test.cjs`。测试会检查发布页与源码一致。开发服务器的 [发布页预览](http://localhost:3000/gh-pages/) 可供本地检查。

## 文档和游戏界面

项目说明、原著考据、资料出处、开发记录和发布步骤归入 `docs/`，在[文档库首页](README.md)维护索引。游戏界面保留操作、技能、对局状态和设置反馈。开发服务器只提供运行资源，离线包保留字体许可，不加载项目文档。

更新后检查角色模式与自由模式，分别在桌面和触屏尺寸下试用选人、操作说明、难度选择、对战与返回大厅。更换浏览器或站点地址后，本地保存的头像和设置不会自动同步。

[返回文档库](README.md)
