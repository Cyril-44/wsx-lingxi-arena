# 灵犀宇宙账号服务

[Worker 入口](worker/index.js) 负责注册、登录校验、密码找回、账号管理和个人战绩。游戏的 [账号界面](../accounts.js) 通过 [Render 网关](../gateway/server.mjs) 请求 Worker 的 `/profile`。站点管理员可从 Sites 的 `/admin` 页面进入管理界面。

## 本地测试

使用 Node.js 24，在仓库根目录运行以下命令。测试使用内存 SQLite 和虚构账号，不会访问线上数据库。

```sh
cd server
node scripts/test.mjs
```

## 构建与校验

在 `server/` 目录下运行以下命令。首次构建时复制配置模板，如需部署，请先将模板占位符换成目标 Sites 项目 ID。

```sh
cp -n .openai/hosting.example.json .openai/hosting.json
bash scripts/build.sh
node scripts/validate-artifact.mjs
```

构建脚本会重新生成 `dist/`。校验脚本检查清单格式和 Worker 的 `fetch` 导出。推送本目录不会更新线上 Sites 服务或迁移数据库。

## 运行配置

| 绑定或变量 | 用途 |
| --- | --- |
| `DB` | D1 数据库。新库按文件编号依次应用 [SQL 迁移](drizzle/)，已有库只执行尚未应用的迁移。 |
| `ADMIN_EMAIL` | 通过 Sites 登录的站点管理员邮箱。 |
| `ADMIN_PLAYER_ID`、`ADMIN_PLAYER_NAME` | 游戏内管理员的账号编号和昵称，均按字符串配置，须与同一个已注册账号匹配。 |

只在托管平台设置管理员信息。站点管理接口依赖平台验证后注入的用户身份请求头。迁移到其他平台时，应在可信网关验证身份并覆盖外部同名请求头，或关闭站点管理接口。请勿提交真实部署配置、账号数据、密码或找回码。
