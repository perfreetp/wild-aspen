# 野径搭配协作台 · 露营装备门店搭配协作平台

面向露营装备门店**搭配师**与**店长**的搭配协作平台：搭配师从装备库挑选帐篷 / 睡袋 / 天幕 / 炉具组成搭配单，
填写适用人数、季节档位、总重量上限与预算上限，系统实时核算整单重量与预算并明确标出超限条目；
同一装备被多张单引用时给出占用 / 超卖提示；搭配单提交后进入待审核，店长在审核页查看**版本对比快照**，
可**整单通过**或**逐项退回并写明原因**；退回后搭配师改版重提，单据保留**版本号、改动人与时间**。

技术栈：**Vue 3 + Element Plus + Vite + Pinia + Vue Router** 前端，**Node.js + Express** 接口，
**SQLite（node:sqlite，零原生编译依赖）** 落库，本地一键起模拟接口服务并托管前端构建产物。

## 快速开始（推荐：单端口 3001 同时提供 API 与页面）

```bash
# 1. 安装前后端依赖（根目录会安装 playwright-core 仅用于可选的自动化验证）
npm run install:all

# 2. 构建前端到 web/dist
npm run build:web

# 3. 启动服务（首次启动自动建库并播种演示数据）
npm start
# 打开 http://127.0.0.1:3001
```

- API 健康检查：http://127.0.0.1:3001/api/health
- 数据库文件：`server/data/camp.db`（WAL 模式）。删除该文件或使用 `node server/src/index.js --reset` 可重置为演示种子数据。
- 若 3001 端口被占用：`PORT=3101 npm start` 即可换端口（前端构建产物由同一服务托管）。

## 开发模式（热更新：Vite 5173 + API 3001，/api 已配置代理）

```bash
npm run dev
```

该命令通过 `scripts/dev.mjs` 并行启动：

- API 服务：http://127.0.0.1:3001 （`npm run server`）
- 前端 Vite：http://127.0.0.1:5173 （`/api` 代理到 3001）

也可以分别启动：`npm run server` 与 `npm run web:dev`。
若 API 端口不是 3001，可用 `API_PORT=3101 npm run web:dev`（Vite 代理跟随 `API_PORT`/`PORT`）。

## 演示账号（登录页可一键进入，无需密码）

| 角色 | 账号 | 姓名 | 说明 |
| --- | --- | --- | --- |
| 店长 | `chenmo` | 陈默 | 审核台、对比快照、整单通过 / 逐项退回 |
| 搭配师 | `linxia` | 林夏 | 工作台、装备库、搭配编辑器、改版重提 |
| 搭配师 | `zhouye` | 周野 | 另一搭配师，用于多单占用与列表展示 |

## 预置演示数据（覆盖全部关键场景）

- **24 件装备**：帐篷 6 / 睡袋 6 / 天幕 6 / 炉具 6，含重量、单价、库存、季节适配、规格与 SVG 品类插画。
- `DP-20261205-001`（林夏，待审核 v1）：四人套装，整单 **11.18 kg / 上限 10 kg、¥4,223 / 上限 ¥3,500**，
  天幕与炉具行被累计规则标记「超重 + 超预算」——审核页与搭配区均红行 + 徽章明确标出。
- `DP-20261204-002`（林夏，已退回 v1）：店长对「棉睡袋温标不足」「卡式炉过重/接口不符」两个条目逐项写明退回原因，
  搭配师打开编辑器可见顶部意见横幅与行内原因，可改版重提生成 v2。
- `DP-20261203-003`（周野，已通过 v1）：与 001 同时引用 `暖巢 -5℃ 羽绒睡袋`（合计占用 6 / 库存 5，超卖预警）。
- `DP-20261205-004`（林夏，草稿 v0）：轻量徒步单。
- `DP-20261205-005`（周野，待审核 v1）：六人冬令营，极地睡袋 ×6 超过库存 3，且整单双超限。

## 功能与需求对照

| 需求 | 实现 |
| --- | --- |
| Vue3 + Element Plus 前端 / Node 接口 / SQLite | `web/`（Vue3 SFC + EP 全量 + zh-CN）、`server/src/`（Express + `node:sqlite`） |
| 搭配师挑选四类装备加入搭配单 | 搭配编辑器左侧装备库（分类/搜索/季节/排序）+ 装备库页卡片与详情弹窗「加入搭配单」 |
| 填写人数 / 季节档位 / 重量上限 | 编辑器顶部表单：人数 1–20、三季/四季/严寒、重量上限(g)、预算上限(¥) |
| 实时算整单重量与预算并标出超限项 | `web/src/utils/calc.js` 与 `server/src/calc.js` 同规则：总量对比 + 累计越线条目链 + 单件超限；`LimitMeter` 仪表、表格红行、`FlagTag` 徽章 |
| 同一装备多单引用占用提示 | `GET /api/gear/occupancy-summary` 与 `/gear/:id/occupancy`；`OccupancyBadge` 气泡列出引用单据/状态/数量，超库存红色超卖提示；工作台占用预警栏 |
| 提交后进入待审核 | `POST /orders/:id/submit` 生成不可变版本快照（`order_versions` + `order_version_items`），状态 `pending` |
| 店长看对比快照 | 审核详情「版本对比」表：上一版 vs 本版数量、新增/移除/改量标记、双版本快照；首版对比空基线 |
| 整单通过 / 逐项退回并写明原因 | `POST /orders/:id/review`：approve 或 return + 每条目 keep/return + 必填原因（服务端校验）；审核记录落库 |
| 退回后改版重提、版本号/改动/时间 | 退回单编辑器展示原因；保存改版后提交生成 v2；详情页版本时间线（版本号、改动说明、改动人名、时间、核算值）与审核记录 |
| 按设计稿还原 | 自建设计系统：品牌渐变、品类 SVG 插画、卡片/徽章/时间线/仪表；`verify-shots/` 留存 17 张三档×主题截图 |
| 桌面/平板/手机三档断点 | `useBreakpoint`：≥1200 桌面（侧栏 236px）、768–1199 平板（侧栏收缩 76px 图标轨）、<768 手机（抽屉导航、表单单列、表格内部横滑） |
| 对比表与搭配区正常收缩 | 所有宽表包 `.cp-table-scroll` 横向滚动；审核对比表平板 1024 下 `scrollWidth 1080 > clientWidth 914`（自动化断言） |
| 亮色/暗色 + 两套门店品牌主题 | `tokens.css` 四组令牌：`data-theme=light/dark` × `data-brand=pine(松野户外)/ember(焰屿营地)`；颜色/圆角/间距/阴影全部 CSS 变量 |
| 统一变量管理 | 颜色、`--r-*` 圆角、`--sp-*` 间距、阴影、布局尺寸、表格缩放均为令牌；Element Plus 变量映射到令牌 |
| 运行中切换主题不闪烁 | 切换仅改 `<html>` 属性 + CSS 变量（无刷新）；`index.html` 内联脚本在首绘前读取 `localStorage('cp-ui-prefs')` 应用主题，并有首屏底色样式 |
| 勾选与缩放状态不丢 | 搭配区勾选 `cp:sel:builder:<orderId>`、审核对比勾选+原因 `cp:review-draft:<orderId>:v<n>`、表格缩放 `cp-ui-prefs.zoom`（缩放控件 85%–125%）均持久化，刷新后回显（E2E 断言） |
| 平板审核对比快照横向滑看 | 审核表 `min-width:1080~1180px`，容器 `overflow-x:auto`，首列 sticky/fixed；验证脚本含横滑断言与滚动后截图 |
| 超重/超预算条目表里明确标出 | 红底行 `cp-row-danger` + 行内「超重/超预算」徽章 + 数字变红；提交前风险确认弹窗再次汇总；审核页与编辑器一致 |

## 目录结构

```
workspace/
├─ package.json            # 根脚本：install:all / build:web / start / dev / verify
├─ scripts/
│  ├─ dev.mjs              # 并行启动 API + Vite
│  ├─ smoke-api.mjs        # API 全流程冒烟（28 项断言）
│  └─ verify.mjs           # Playwright + 本机 Chrome 的 30 项 E2E/视觉验证，截图到 verify-shots/
├─ server/
│  ├─ package.json
│  └─ src/
│     ├─ index.js          # Express 入口、/api、托管 web/dist、SPA 回退
│     ├─ db.js             # node:sqlite 连接、表结构、工具
│     ├─ seed.js           # 3 用户 / 24 装备 / 5 单据（含版本与审核）种子
│     ├─ calc.js           # 重量/预算核算与超限标记、版本 diff（服务端规则）
│     └─ routes.js         # 认证、装备/占用、统计、单据、提交、审核接口
└─ web/
   ├─ index.html           # 防闪烁主题预置脚本
   ├─ vite.config.js       # Vue 插件 + /api 代理 + 分包
   └─ src/
      ├─ main.js / App.vue / router/
      ├─ styles/           # tokens.css（主题令牌）、element-theme.css（EP 映射）、global.css
      ├─ api/client.js     # fetch 封装
      ├─ stores/           # ui（主题/品牌/缩放持久化）、session（登录态）
      ├─ composables/      # 断点、持久化集合/对象
      ├─ utils/            # format.js、calc.js（与服务端同规则）
      ├─ components/       # AppShell、SideNav、ThemeSwitcher、GearArt、FlagTag、
      │                    # LimitMeter、OccupancyBadge、ZoomControls、StatusTag
      └─ views/            # Login、Dashboard、Catalog、Builder、Orders、
                           # OrderDetail、ReviewQueue、ReviewDetail
```

## 自动化验证

```bash
node scripts/smoke-api.mjs     # API 全流程冒烟（28 项断言，需先启动服务）
node scripts/verify.mjs        # Playwright + 本机 Chrome：33 项浏览器断言
                               # （三档断点 / 四主题 / 超限标记 / 横滑 / 勾选缩放持久化 / 详情回归）
                               # 截图与 report.json 输出到 verify-shots/
node scripts/e2e-flow.mjs      # 真实 UI 业务闭环 20 项：店长逐项退回 → 搭配师改版换品 →
                               # 保存提交 v2 → 店长整单通过；会改动 o-1001，
                               # 之后可运行 node server/src/index.js --reset 重置种子
```

浏览器验证默认访问 `http://127.0.0.1:3001`，可用 `API_BASE=http://127.0.0.1:3101` 覆盖。

最近一次结果（本机 Chrome 158 + playwright-core 1.65）：

- **API 冒烟 28/28 通过**；
- **浏览器视觉/交互验证 33/33 通过，控制台无未处理错误**，留存 20 张关键截图（登录、审核、四主题、平板横滑、手机搭配、工作台、装备库、退回编辑器、单据详情等）；
- **真实 UI 业务闭环 20/20 通过**（退回原因落库、v2 快照换品、版本号/审核记录流转均经页面操作验证）；
- 开发模式 Vite 5173 + `/api` 代理、生产模式单端口托管 `web/dist` 均实测可用。

## 接口一览（均为本地模拟，无外部依赖）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/auth/login` | `{username}` 登录（演示账号） |
| GET | `/api/users` | 用户列表 |
| GET | `/api/gear?category=&q=&season=` | 装备库 |
| GET | `/api/gear/occupancy-summary` | 全部装备跨单占用汇总 |
| GET | `/api/gear/:id/occupancy?excludeOrderId=` | 单装备占用明细 |
| GET | `/api/stats?user_id=` | 角色化计数与占用预警 |
| GET | `/api/orders?status=&stylist_id=&q=` | 单据列表（含实时核算摘要） |
| GET | `/api/orders/:id` | 详情：工作行、核算、版本快照、审核记录、占用 |
| POST | `/api/orders` | 创建草稿单 |
| PUT | `/api/orders/:id` | 编辑草稿 / 退回单（已提交/通过锁定 409） |
| POST | `/api/orders/:id/submit` | 提交并生成下一版本快照 |
| POST | `/api/orders/:id/review` | 店长审核：`approve` / `return` + 条目原因 |

> 说明：这是本地演示环境，登录为账号选择式（无密码），数据全部保存在本机 SQLite；
> 浏览器偏好（主题、品牌、缩放、勾选、审核草稿）保存在 localStorage。
