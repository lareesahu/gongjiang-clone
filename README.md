# 工匠小能手 · 私人复刻版（无限闪电）

一个按原版表格数据重建的同款游戏：1980 年代杂货铺、7×9 合成盘、二合一、生产器点击、顾客订单、XP/等级、苏雪剧情、第一章「重启杂货铺」的 15 项房间翻修任务。
唯一的改动是 **闪电无限**（`src/core/config.js` → `INFINITE_ENERGY: true`）。

- 线上 H5：https://lareesahu.github.io/gongjiang-clone/
- 小程序工程：`shells/miniprogram/`（用微信开发者工具打开这个目录，AppID 用测试号 `touristappid`）
- 原始数据来源（只读参考）：`D:/projects/gongjiang-teardown/`

## 目录

```
src/core/config.js     开关：INFINITE_ENERGY
src/core/engine.js     游戏规则（棋盘、合成、生产器、订单、等级、房间任务、存档）
src/ui/renderer.js     Canvas 2D 渲染 + 触摸/指针输入（H5 和小程序共用）
src/data/*.js          由 scripts/build_data.py 从原版 ScriptableObject 表生成
assets/                从原版 bundle 抽出的美术（图标图集、表情图集、HUD 元件、章节插画、房间图层）
scripts/               数据/资源构建脚本 + 无头测试 + 真实浏览器试玩脚本
shells/h5/             H5 外壳（index.html + shell.js）
shells/miniprogram/    小程序工程（project.config.json / app.json / pages/index/index.*）
dist/                  scripts/build_h5.py 的产物（部署到 gh-pages）
```

## 重建

```bash
python scripts/build_data.py          # 读 D:/projects/gongjiang-teardown/configs + scripts/source/dialogs_ch1.json
python scripts/build_mini.py <python> # 复制 src/ 到 shells/miniprogram + 打包小程序资源（需 Pillow）
python scripts/build_h5.py            # 生成 dist/
node scripts/test_core.js             # 无头验证核心规则
node scripts/test_mini_page.js        # 用桩模拟 wx/canvas API，真实加载小程序页跑一遍
python scripts/play_h5.py             # Playwright + Chrome 真实拖拽试玩（需 python playwright）
```

资源提取见 `scripts/build_assets.py` 的说明：输入是 `D:/projects/gongjiang-teardown/pkg` 解包 + 运行时缓存 bundle 用 UnityPy 导出的 PNG（`gj-ex/`，属于原始采集工作目录，未提交进仓库）。

## 数值来源（全部取自原版表）

| 内容 | 原表 | 字段 |
|---|---|---|
| 553 个物品、171 条合成链、下一级 | `ItemSO__item.json` | `Ownchain/Lv/Name/Describe/IconRes/IsCreator/CreateData/EnergyUse/OutPut/StoreMax/StoreNum/CdTime/StoreTime/SellPrice` |
| 生产器掉落权重 | `ItemSO.CreateData` | `目标id_权重_标志|…`（例 10004 → 10011 权重 100） |
| 230 级经验与升级奖励 | `LevelSO__level.json` | `NeedXp/Reward` |
| 订单物品池、单价、权重、解锁等级 | `ItemValueSO__itemValue.json` | `PlayerLv/Price/Prob/ItemValue/NeedItem` |
| 固定订单 | `FixedOrderSO__fixedOrder.json` | `Item1..3/UnlockLevel` |
| 订单物品个数概率 | `ItemNumProbSO__itemNumProb.json` | `Level/Item1Prob..` |
| 棋盘 7×9、2 个订单位、能量上限 100 / 恢复 120 秒 | `BoardSO__board.json`、`GlobalConfigSO__globals.json` | — |
| 第一章 15 项翻修任务（钞票消耗、经验、前/后对话 id、去掉/加上的图层） | `DnRoomDressTaskSO` / `DnRoomDressItemSO`（ByRoomId=1002） | `Cost/ExpReward/Before/AfterDialogueId/dnDressItemList` |
| 房间布局（每个图层的位置、尺寸、叠放顺序） | `dnroomdress2` bundle 里的 Room1002 预制体 RectTransform | `m_AnchoredPosition/m_SizeDelta` |
| 苏雪等人物表情 + 章节插画 + 对话文本 | `chatdialog_assets_*`、`dialogpic_assets_*`、`dialogchunk_assets_*` | — |
| 商城 6 个钻石礼包（人民币分） | `OfferSO__offers.json`（Group=GemOffer） | `BuyValue/RewardStr` |

## 剧情对话与跳过（按原版取证后对齐）

取证来源是原版 `data.unityweb` 里的 `Playflock.Game.dll` 元数据与 `DialogUI` 图集（原版 UGUI/FGUI 包本体不在已下载的 bundle 里）：

- 原版结构：`DialogueController`（`_phraseIndex` / `_textIndex` 逐字打、`CanSkip` / `_canSkip`、`ShowSkipAlert`、`SkipBySkipper`、`CompleteDialogue`）；`BubbleDialogueController`（`_nextButton`、`_skip`、`TryContinueDialogue`、`NextDialogue`、`CheckSkipFlag`、`SkipDialog`、`OnAvailable_SkipCutscene`）；`CurtainController`（`ShowSkipButton` / `HideSkipButton` / `showSkipBtn` / `OnSkip` / `SyncSkipperWidget`，对话时盖一层幕布）。
- 原版 DialogUI 图集 7 件已抽出：奶油色气泡底板、带左下小尾巴的白色描边、圆形头像底盘、白环、快进按钮（▶▶|，104×65）。
- 本版做法（`src/ui/renderer.js` 的 `drawDialog` / `advanceDialog` / `dialogShown`）：
  - 对话是幕布模式，开对话时 HUD 与底部导航不画（对应原版 `CurtainController.ShowCurtain`）；
  - 气泡 = `dl_bubble` + `dl_rect`（原版底板 + 描边尾巴），头像 = `dl_circle` + 表情图 + `dl_ring`（原版 `DialogUI/Npc`）；
  - 逐字打字 34 字/秒，点一下把这一句打完，再点一下才进下一句（对应 `_textIndex`）；
  - 右上角是原版快进按钮 `dl_fast`，点一下整段直接结束并照常触发对话结束后的逻辑（对应 `SkipDialog()` → `CompleteDialogue`）；
  - 对话所有句子（开场 101、任务前/后对话、剧情回放）都走同一套 UI。
- 未对齐的地方：原版 FGUI 包二进制没拿到，跳过按钮的精确坐标、以及 `ShowSkipAlert`（不可跳过时的提示）挂的是什么文案无法逐像素核对；本版剧情一律可跳过，所以没有加提示弹窗。

## 推断的部分（原表未直接给出，已在代码里注明）

- 生成订单里每种物品的要数：按单价分三档取 1–3 / 1–2 / 1（原表只有固定订单和物品池）。
- 订单物品等级上限：`min(12, 等级+3)`（防止 1 级就刷出满级物品）。
- 开局棋盘摆件：2 个生产器（10004 普通货柜、10034 小冰盒）+ 3 个 10011（可立刻合并）。
- 生产器可点冷却：`ItemSO.CdTime` 秒；`StoreTime/StoreNum/StoreMax` 的存货恢复按表实现，但无限闪电模式下不再扣存货。

## 已知差异 / 缺口

- 幻影广告、活动、战令、邮件、签到、付费、排行榜、装扮、其他 87 个房间都不在范围内。
- 宝石没有任何可花的地方（原版靠付费获得，本版不接支付）；商城页只展示原价的钻石礼包。
- 离线收益、推送、分享未做。
- 小程序的真机/模拟器表现未在微信开发者工具里验证（本机未装，且模拟器需要微信扫码登录）；页面代码用 `test_mini_page.js` 在 Node 里以桩模拟 wx/canvas API 跑通。
- 发布到微信公网需要自己的 AppID（小游戏类目还要版号），本项目没有发布。
