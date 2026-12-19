# 用《超能力大作战》学 GitHub

第一次使用建议先用网页操作。你将学会保存源码、查看修改记录、发布试玩链接，以及在改坏游戏时回到之前的版本。

- **Git** 在本地记录文件的变化。
- **GitHub** 让你把项目保存在网上。一个项目通常放在一个仓库（Repository）里。
- **提交（Commit）** 相当于给一组修改存档，并写一句说明。
- **分支（Branch）** 让你单独试验改动。一般把稳定版本放在主分支 `main`。
- **GitHub Pages** 可以把仓库里的 HTML、CSS 和 JavaScript 发布成可访问的网页。

## 本项目的发布目录

源码和发布页一同提交到 [lingxi-arena](https://github.com/tpbl543/lingxi-arena) 的 `main` 分支。根目录的 `index.html` 加载各个源码文件。`gh-pages/index.html` 是独立游戏页面，包含运行所需的脚本、样式和字体。

GitHub Pages 的分支发布方式可以选择仓库根目录或 `/docs`。本项目的 `docs/` 存放文档。发布源使用 `main` 的 `/ (root)` 时，原网址继续访问根目录入口，独立版网址为 `https://tpbl543.github.io/lingxi-arena/gh-pages/`。

## 一、新建仓库保存第一版

1. 在 [GitHub](https://github.com/) 注册或登录，打开 [新建仓库](https://github.com/new)。
2. 在 **Repository name** 输入 `lingxi-arena`。只想自己保存就选 **Private**。如果准备使用免费个人账号发布 Pages，可选 **Public**，任何人都能看到源码。公开之前请确认不含私人文件、密码或令牌。
3. 源码包已经带了 README。创建仓库时跳过自动添加 README、许可证和 `.gitignore`，点 **Create repository**。
4. 在电脑上解压源码 ZIP。在新仓库首页点 **uploading an existing file**。仓库里已有文件时，从 **Add file → Upload files** 进入。
5. 打开解压出的项目文件夹，把里面的文件全部拖进去。检查 `index.html`、`powers.js`、`portraits.js` 等是否并排出现在仓库最外层。如果页面只列出 ZIP，或文件名前多了一层文件夹，请重新选取文件。
6. 在 **Commit changes** 写上「第一版，加入十八种能力和四档难度」，提交到 `main`。回到 **Code** 标签就可以看到文件了。以后每提交一次，**Commits** 历史里就多一条记录。

也可以只上传打包好的单文件版，文件名应为 `index.html`。想练习第 3 节的改代码操作时，请选择上传解压后的源码。两种版本选其一即可。

## 二、获得可以发给朋友的试玩链接

这一步会发布网站。只想备份源码时可以跳过。

1. 在仓库顶部点 **Settings**，左侧选 **Pages**。
2. 在 **Build and deployment** 下找到 **Source**，选 **Deploy from a branch**。
3. 选择 `main`，目录选择 `/ (root)`，点 **Save**。
4. 等 **Actions** 中的部署任务完成，回到 **Settings → Pages**，点击 **Visit site**。实际链接以该页面为准，通常形如 `https://你的用户名.github.io/lingxi-arena/`。

朋友点开后可以练习或按[玩法指南](play.md)加入联机房间。

**遇到 404** 时，先等几分钟，然后检查部署是否成功、分支是否选对，`index.html` 是否为小写且在仓库根目录。**页面有文字却没有图片或不能开始** 时，核对 `portraits.js`、`style.css` 和所有脚本（包括 `online.js` 和 `peerjs.js`）是否完整上传，大小写也要一致。

## 三、练习一次小修改

目标是把重力 Q「重压」的冷却从 4 秒改成 3 秒。

1. 在仓库点开 `powers.js`，点右上角的铅笔图标。搜索「重压」。
2. 找到下方这一行，把最后的数字 4 改成 3，保留英文引号、方括号和逗号。

```js
['重压', '范围减速伤害', 22, 4],
```

3. 点 **Commit changes**，填写「重压冷却缩短到 3 秒」。可以直接提交到 main。想先练习分支，也可以选新建分支，命名为 `balance-gravity`，再点 **Propose changes**。
4. 如果选择了分支，通过 **Create pull request** 发起合并请求。在 **Files changed** 核对只有一行变更，点 **Merge pull request → Confirm merge**。合并到 main 后 Pages 会自动更新根目录入口。独立版还需要按第 4 节重新构建并提交。
5. 到游戏中选重力，鼠标停在 Q 技能上检查冷却提示，再开一局施放验证。修改后仍看到旧数字时，等待部署完成并强制刷新页面。

**想撤销这次修改**，可以把 3 改回 4 再提交。若改动较多，打开文件的 **History**，找到改动前的版本，复制旧内容到当前文件并提交。这样能保留前后两次的修改记录。

## 四、以后用电脑更新项目（选学）

安装 [Git](https://git-scm.com/downloads) 后，在想保存项目的目录打开终端。以下命令适用于刚才通过网页建立的仓库。把「你的用户名」替换成你的 GitHub 用户名。克隆只需要做一次。

```bash
git clone https://github.com/你的用户名/lingxi-arena.git
cd lingxi-arena
git log --oneline -5
```

每次要改之前，先在项目目录运行 `git pull --ff-only` 拉取更新。用编辑器修改、保存 `powers.js`，在本地试玩后依次执行下面的命令。

```bash
node pack.cjs
node --test test.cjs
git status
git diff --stat
git add powers.js gh-pages/index.html
git commit -m "调整重压技能冷却并更新发布页"
git push origin main
```

在本地生成发布页并通过测试后，检查文件列表，选择改动的源码和发布页一同提交，最后推送到 GitHub。若 Git 提示缺少身份，请按提示配置提交姓名和邮箱，可以使用 GitHub 在 **Settings → Emails** 提供的隐私邮箱。首次推送跟随系统提示在浏览器登录即可。

刚开始记住这个习惯就够了。每次只改一件事，试玩成功就提交一次，说明写清楚改了什么。

更多操作可参阅 [上传文件](https://docs.github.com/zh/repositories/working-with-files/managing-files/adding-a-file-to-a-repository) · [设置 Pages 发布源](https://docs.github.com/zh/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) · [Hello World 教程](https://docs.github.com/zh/get-started/start-your-journey/hello-world)

[返回文档库](README.md)
