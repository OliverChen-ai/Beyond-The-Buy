# Beyond the Buy 1.1 · 升级说明

## 在 Mac 上升级

1. 在原项目运行服务器的终端按 Control + C。保留旧文件夹作为备份。将新压缩包解压到另一个文件夹，在 VS Code 中打开 Beyond_The_Buy_1.1，确认能看到 package.json。
2. 在旧项目 VS Code 左栏选中 .env，复制到新版根目录，与 package.json 同级。不要复制 node_modules。Finder 可按 Command + Shift + . 查看隐藏文件。不要把 .env 发给别人或上传到 GitHub。
3. 之前的截图露出了数据库凭据。请在 MongoDB Atlas 更换对应数据库用户的密码，更新本机 .env 内 MONGODB_URI 的密码部分。保留原有 Auth0 设置、端口和 MONGODB_DB=beyond_the_buy。修改密码后，其他使用同一数据库用户的服务也要更新。不要把密码发到聊天中。
4. 用 Node.js 24，在新项目的 Terminal 依次运行以下命令。

```sh
npm ci
npm run check
npm test
npm start
```

5. 用浏览器打开 http://localhost:3000/ 。不要双击 HTML 或使用 Live Server。登录后，右上角头像菜单可以设置昵称、头像、简介、首选货币和月预算。

## 先检查原来的两个账号

用同一套 Auth0 和 Atlas 配置登录。选择 2026 和 CAD，检查两个旧账户分别显示自己的记录。旧的测试金额将计入统计。真实演示前可单独创建一个演示账号。无需清空数据库。

## 体验路径

- Before You Buy 提供 CheapShark 查询。Save game 仍然用于当前浏览器的本地比价计划。登录后，点 + Wishlist 把选中的标题保存到个人账户。已有本地收藏可在 Local plan 逐个加入。系统不会把公共电脑上的列表自动转给当前用户。
- 网络异常时，可以在 Beyond the Buy 的 Wishlist 直接输入标题，继续测试其余功能。I bought it 记录实际支付金额，不会发起付款。被转换的条目会移出个人愿望清单，本地比价计划保留。
- After You Buy 可直接新增购买。Edit & reflect 用于修改日期、时长、状态、主因、星级和感受。游玩状态需自己选择。已玩游戏请把 Not started 改成 Playing 或 Completed。
- Beyond the Buy 提供年度筛选和币种筛选。Backlog 显示所选购买年份尚未开始的游戏。Year in games 支持打印或选择 Save as PDF。保存报告前请核对是否含私人笔记。
- 预算是每月重复的一个额度，只比较当前月份的首选币种。金额不做汇率折算。旧记录缺少购买日期时使用 UTC 录入日。年度统计按购买年份归组，时长与状态取当前累计值。无时长或零时长不计算小时成本。少于三条购买时不生成画像。
- 如果要回退，注意旧版没有愿望清单过滤，可能把新愿望误显示为购买。请优先用新版访问同一数据库。上线前先备份数据库。

## 提交之前

在真实的两个账号和第二台设备上复测同步、退出、编辑与删除。线上项目要设置独立的 HTTPS 站点地址和相应 Auth0 回调、退出地址。详见 README.md。提交给教授时请只使用不带 .env、data 和 node_modules 的源代码包。
