# 夜猫德州 · 独立审阅包

[下载 2026 年 12 月 30 日审阅 ZIP](https://github.com/chenjuly13-hub/night-owls-poker/releases/download/review-20261230/Night-Owls-Poker-Review-20261230.zip) · [查看规则](01-RULES.md) · [手机秀牌修复前后对照](review/mobile-reveal/compare.png)

无限注德州扑克 · 经典与短牌 · 仅使用虚拟筹码

**先完整解压，再双击 [00-START.html](00-START.html)。** 浏览器可以离线查看规则、四套牌桌、手机界面、结算示例、源码索引和测试记录。想复制文字可直接看 [01-RULES.md](01-RULES.md)。

## 12 月 30 日更新 · 手机秀牌

「秀牌」标签移到对手底牌外侧。自己的选中和公开图标在竖屏显示于牌上方，在手机横屏显示于两侧。围观时，底部座位的标签放在牌上方，避开相邻名牌。点击区域、公开范围、结算和秀牌时长保持不变。

[手机竖屏](review/mobile-reveal/fixed-390.png) · [手机横屏](review/mobile-reveal/fixed-844.png) · [320 像素窄屏](review/mobile-reveal/fixed-320.png) · [满桌围观](review/mobile-reveal/spectator-320.png) · [样式源码](night-table/app/show-cards.css)

<p><img src="review/mobile-reveal/compare.png" alt="同一手牌的修复前后对比，标签移至底牌外侧，保留完整点数和花色" width="660"></p>

## 按审阅目的选择入口

| 要看什么 | 入口 |
| --- | --- |
| 经典与短牌、下注、边池、计时、观战与秀牌 | [中文规则及复核示例](01-RULES.md) |
| 牌型、发牌、行动合法性、退款与分池 | [rules.mjs](night-table/game/rules.mjs) · [规则测试](night-table/game/rules.test.mjs) · [短牌测试](night-table/game/short-deck.test.mjs) |
| 房间、掉线、座位、时限、私有视图 | [room.mjs](night-table/game/room.mjs) · [牌桌接口](night-table/app/api/table/route.js) |
| 本地 AI、外部 Agent | [机器人](night-table/game/bot.mjs) · [邀请](night-table/game/invite.mjs) · [客户端](night-table/public/owl-agent.mjs) |
| 视觉、声音与授权材料 | [文件清单](review/files.csv) · [音乐与筹码](night-table/public/audio/credits-music.txt) · [语音](night-table/public/audio/credits-voice.txt) · [依赖许可](review/licenses/) |
| 测试与完整性 | [258 项测试记录](review/test-results.txt) · [SHA-256 清单](SHA256SUMS.txt) |

## 在本机试玩

需要 Node.js 24.4 或更高版本，打包验证使用 24.14.0。进入解压后有本文件的目录，在终端运行以下命令。预构建版启动时不需要下载依赖。

```sh
node tools/preview.mjs
```

浏览器打开 <http://127.0.0.1:3080/>，选择「本地 AI 对战」。端口被占用时改用 `node tools/preview.mjs 3081`，访问相应端口。按 Ctrl+C 停止。服务只监听本机，首次运行会在解压目录的 `.local/` 生成新的测试库。要验证多人对局，请用两个独立浏览器配置与临时昵称打开本机好友房。使用不同端口时浏览器仍可能共用本机 Cookie。

## 复核和重建

在改动文件或重新构建前，先做完整性校验。以下两项都可以直接离线运行。

```sh
node tools/verify-review.mjs
npm run test:rules
```

快速检查覆盖 38 个用例，属于完整测试的子集。要修改源码或重跑全部 258 项，请先停止预览，安装锁文件列出的依赖。完整测试还使用系统的 `tar` 命令，测试库使用临时目录和随机的本机端口。Windows PowerShell 若限制 npm 脚本，可把 `npm` 换成 `npm.cmd`。

```sh
npm run setup
npm test
```

`npm test` 会先重建再运行测试。只重建可以运行 `npm run build`。完整安装可能需要访问 npm 软件源。不同平台重新打包的产物可能有字节差异，请用未修改的原始解压件核对清单。

## 范围与来源

- `night-table/` 完整保留工作区中的 121 份德州源文件、素材、测试、SQL 迁移、结构快照与依赖清单。应用的原始入口和历史平台兼容代码一并保留，独立版请通过上方预览命令启动。
- `friends-host/` 包含原始构建适配器、共享服务源码、德州相关联机测试和可直接启动的 `bundle/`。游戏注册表只加载德州。共享构建器与服务器里仍可看到对另一款游戏的条件分支，未打包其游戏代码或素材。
- 为独立运行，包内根目录脚本默认用 `--poker-only` 构建。本机启动提示、测试入口、访问控制与快照测试使用单游戏配置，移除了仅适用于另一款游戏的联机用例。德州游戏逻辑未改动。原平台的身份模拟只在隔离测试中启用。
- `review/` 为审阅附录。截图来自本地测试牌局。解压后可用浏览器打开 [手机秀牌对照页](review/mobile-reveal/index.html)，切换查看同一手牌的不同尺寸和满桌围观示例。原图、声音、内嵌语音、代码绘制的牌背和筹码各有源文件。音频原有署名说明与第三方依赖许可证一并保留。审阅包不附加再授权。
- 未打包实局数据库、玩家记录、会话、部署身份、环境配置、构建缓存、`node_modules` 或历史发布包。SQL 与结构快照可用于查核数据模型。本包用于离线审阅和本地测试，请勿用它覆盖双游戏运行目录。
