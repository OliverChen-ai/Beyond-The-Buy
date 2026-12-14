# Project 3 第一版：从这里开始

这是 Beyond the Buy 的第一个开发版本。它以你上传的 After You Buy 整合代码为基础，保留 Before You Buy 和 After You Buy 的页面与插图，增加个人登录和购买记录归属。

**目前状态：代码已接好，本地自动测试已执行。你的 Auth0 账号、MongoDB Atlas 和线上部署仍需要配置及实际验证。**

## 1. 解压并打开正确文件夹

将 ZIP 解压到一个新位置。在 VS Code 里选择 File → Open Folder，打开 `Project3_Beyond_The_Buy`。

正确的这一层同时包含 `server.mjs`、`package.json`、`public`、`src` 和本文件。

在 VS Code 的终端输入：

```bash
node -v
```

建议使用 Node.js 24。这个版本的登录 SDK 要求 Node 22.12 或更新的受支持版本，旧的 Node 20 无法运行它。[1]

```bash
npm ci
npm run setup
```

第二条命令会创建 `.env`，并自动写入随机的会话密钥。已有 `.env` 时不会覆盖。

## 2. 创建 Auth0 Application

打开 https://manage.auth0.com/ ，登录或注册你的 Auth0 账号。

进入 Applications → Applications → Create Application。

- Name：`Beyond the Buy`
- Application type：**Regular Web Applications**

创建后打开 Settings，找到下面三个值。它们只填到电脑上的 `.env`，不需要发到聊天里。

| Auth0 Settings 中的名称 | `.env` 中的位置 |
| --- | --- |
| Domain | `AUTH0_DOMAIN=` |
| Client ID | `AUTH0_CLIENT_ID=` |
| Client Secret | `AUTH0_CLIENT_SECRET=` |

保留 setup 自动生成的 `AUTH0_SESSION_SECRET`。它与 Client Secret 是两个不同的值。

在同一应用的 URL 设置里填写：

| Auth0 设置 | 本地开发值 |
| --- | --- |
| Allowed Callback URLs | `http://localhost:3000/auth/callback` |
| Allowed Logout URLs | `http://localhost:3000` |

保存设置。这份代码使用 `@auth0/auth0-express`，回调路径是 **`/auth/callback`**。[1]

如果 Auth0 让你选择技术示例，选 Node.js / Express 即可。代码包已经包含登录实现，不需要另外下载示例覆盖项目。

## 3. 先做本地登录测试

第一轮可以暂时让 `MONGODB_URI` 留空。购买记录会保存在这份项目的 `data/project3-purchases.json`。**这个模式仍然要求真实 Auth0 登录**，页面会注明使用本地开发存储。

```bash
npm start
```

打开：

- Before You Buy：`http://localhost:3000/`
- 个人日记：`http://localhost:3000/after-you-buy/`

点击个人日记会跳到 Auth0。使用它提供的注册或登录入口创建测试账号 A。新账号的日记为空是正常的。

先添加一条虚构游戏记录，例如 `P3 - Account A Test`。刷新页面，确认记录仍在。点击 Sign out，再登录，确认仍是 A 自己的记录。

## 4. 接上 Atlas

把你已有的 Atlas 连接串放进电脑上的 `.env`：

```dotenv
MONGODB_URI=你的连接串
MONGODB_DB=beyond_the_buy
```

`MONGODB_DB` 默认是新的 `beyond_the_buy`，集合名为 `purchases`。这与 P2 的 `after_you_buy` 数据库分开。

按 Control+C 停止服务器，再运行 `npm start`。终端应显示 `Storage: MongoDB / beyond_the_buy`。

本地 JSON 与 Atlas 是两个独立存储。切换后本地测试记录不会自动复制到 Atlas。请在 Atlas 模式重新创建虚构记录，并用 MongoDB Compass 查看 `beyond_the_buy.purchases`。

旧 P2 记录没有 `ownerId`。这版不做自动迁移，也不会把旧记录自动分给第一个登录的人。

## 5. 做两账号实测

普通窗口登录 A，另一个浏览器或无痕窗口登录 B。请使用两个不同账号。

| 操作 | 应看到的结果 |
| --- | --- |
| A 新建记录 | A 的列表出现记录 |
| B 打开日记 | 不出现 A 的记录 |
| B 直接请求 A 的记录 ID | 读取、修改、删除都被拒绝，返回 404 |
| 退出后请求购买接口 | 返回 401 |
| A 重新登录 | A 的记录还在 |
| 重启服务器后 A 再打开 | Atlas 或本地文件中的记录仍在 |

直接请求的操作方法见 `docs/testing.md`。把实际网页、请求结果和 Compass 截图留作 Process Document 证据。

## 6. 本地自动测试

```bash
npm run check
npm test
```

这些测试使用测试代码注入的虚构身份，检查访问控制和本地持久化。它们**不代表你的 Auth0 账号已配置成功，也不代表 Atlas 已完成线上验证**。程序正常运行时没有测试身份切换接口。

## 7. 后续部署

第一轮登录与数据库测试通过后，再部署独立的 Project 3 服务。不要把这份开发版直接覆盖 P2 的展示服务。

部署配置使用：

- Node：24
- Build command：`npm ci`
- Start command：`npm start`
- `NODE_ENV=production`
- `APP_BASE_URL=新的Project3网站HTTPS根地址`
- `MONGODB_URI`、`MONGODB_DB` 和四项 `AUTH0_*` 配置

同时把新网站的 `/auth/callback` 地址加入 Auth0 Allowed Callback URLs，把新网站根地址加入 Allowed Logout URLs。可以保留 localhost 值用于继续开发。

线上必须使用 MongoDB。程序会拒绝用本地 JSON 文件启动 production 模式。

## 这一版的边界

- 个人账户目前用于 After You Buy 的购买记录与反思。
- Before You Buy 的收藏和预算仍保存在浏览器，不是账户同步功能。
- 列表显示自己的最新 50 条记录，暂未制作分页。
- Auth0 管理登录账号，本项目不保存用户密码。
- 文件里的 Process 说明是开发记录和计划，需要你结合自己的理解与实际操作完善，不应把自动测试写成亲自进行的用户研究。

## Sources

[1] Auth0. Official Auth0 Express SDK documentation. https://github.com/auth0/auth0-express/tree/main/packages/auth0-express . Checked December 7, 2026. Installed SDK: 1.0.1.

Course scope: DESN31927, *Fall 2026 Project 3*, supplied course brief, pages 1–4.
