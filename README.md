# 教具智配 · 教室选型与配置平台

面向学校装备配置场景的全栈演示平台：**教研组长按教室出配置方案 → 保存版本并提交 → 供应商逐项报价 → 总务主任并排对比、定标通过 → 导出带明细的配置清单**。
前端 React 18 + Ant Design 5 + Vite，后端为 Python 标准库实现的本地模拟接口服务，数据持久化在 SQLite。无需任何第三方 Python 依赖。

---

## 一、快速开始

### 方式 A：Windows 一键启动（推荐）

双击项目根目录的 **`启动平台.bat`**：首次会自动 `npm install`，随后并行启动 API 服务（8787）与 Vite 开发服务器（5173），浏览器打开 <http://127.0.0.1:5173>。

### 方式 B：两条命令（任意平台）

```bash
# 终端 1：本地模拟接口 + SQLite（首次自动建库并播种演示数据）
npm run server          # 等价于 python server/server.py

# 终端 2：前端开发服务器（/api 自动代理到 8787）
npm run dev             # http://127.0.0.1:5173
```

或一条命令同时拉起两者：

```bash
npm run dev:all
```

### 方式 C：构建后由 Python 单服务托管（最接近部署）

```bash
npm run build
python server/server.py          # 打开 http://127.0.0.1:8787
```

`server/server.py` 检测到 `dist/` 后会同时提供 API 与前端静态资源（含 SPA 回退），即单端口运行。

> 环境要求：Node.js 18+（开发机为 Node 26 / npm 11 验证）、Python 3.10+（仅用标准库；开发机 Python 3.15 + SQLite 3.53 验证）。

---

## 二、演示身份与预置剧本

右上角头像处的**身份切换器**可在 5 个演示账号间切换（选择会持久化到 localStorage，并按角色跳转工作台）；菜单底部可**重置演示数据**。

| 身份 | 账号 | 角色 | 说明 |
| --- | --- | --- | --- |
| 林岚 | `u_leader` | 教研组长（数学教研组长） | 选型工作台、编制/编辑方案、保存版本、提交审核 |
| 周正 | `u_director` | 总务主任 | 审核队列、三供应商并排对比、定标/退回、审核意见 |
| 王启航 | `u_s1` | 华东教具供应有限公司 | 已对 P1/P2 报价，P4 待报价 |
| 陈立 | `u_s2` | 启明教学设备厂 | 已对 P1/P2/P4 报价 |
| 赵敏 | `u_s3` | 博睿教育装备有限公司 | 仅 P1 已报价，P2/P4 待报价（可现场走报价流程） |

预置 4 间教室、26 件器材、4 个方案，覆盖完整状态：

| 方案 | 状态 | 演示看点 |
| --- | --- | --- |
| **FA2026-1120-01 三年级（2）班数学教室** `pl-2026-001` | v2 已通过 | v1 被退回（附审核意见）→ v2 三家报价 → 周正选定华东教具（¥34,350 / 12 天 / 36 月质保）→ 可导出正式清单 |
| **FA2026-1201-02 五年级科学实验室** `pl-2026-002` | v1 待审核 | 20 组双人实验台恰好达到容量上限；华东、启明已报价，博睿待报价；主任留有材质意见 |
| **FA2026-1204-03 一年级（1）班语文教室** `pl-2026-003` | v1 草稿 | **故意配置 45 套标准单人桌，教室容量上限仅 36 → 卡片与表单实时标红**；低年级本应选用小号升降桌 |
| **FA2026-1203-04 六年级信息技术教室** `pl-2026-004` | v1 待审核 | 24 机位；仅启明报价（¥122,760），其余供应商可继续报价 |

建议演示路线：

1. 组长身份看选型页（桌面多列卡片 / 手机横滑）→ 打开 P3 看红卡 → 进入编辑把 `标准单人桌 45` 换成 `低年级升降桌 45`（或点“载入课程推荐模板”）观察容量转绿 → 可新建方案并提交。
2. 切换**赵敏（博睿）**→ 报价任务 → 打开 P2 逐项填价（单价默认带入目录参考价）→ 提交。
3. 切换**周正（总务主任）**→ 审核台 → P2 并排对比三家总价/交期/质保/逐项明细 → 选择最低价华东 → 填写审核意见并通过 → 进入导出页 → 导出 CSV 或打印/另存 PDF。
4. 顶栏切换**亮/暗主题**与**明德蓝/树人红**两套品牌色，观察无刷新、无跳动；导出清单抬头校名会随品牌变化。
5. 浏览器窗口拖到 <768px / 768–1199px / ≥1200px 三档，观察 Flex 横滑轨道与 Grid 多列重排。

---

## 三、需求实现对照

| 需求 | 实现 |
| --- | --- |
| React + Ant Design 前端 | React 18 + AntD 5（ConfigProvider 主题 token、Table/Select/Modal/Tabs/Steps 等） |
| 本地模拟接口 + SQLite | `server/server.py`（`http.server` + `sqlite3`），REST/JSON，数据库 `server/data/edufit.db`，首启自动建表播种，`--reset` 重建 |
| 教研组长按教室出方案 | 选型工作台 + 配置编辑器：选教室类型（自动填尺寸）、套用已有教室、课程、年级（低/中/高/初中分级）、人数 |
| 从目录挑桌椅/多媒体/实验台 | 26 件器材分 5 个模块（桌椅、多媒体、实验台/实训、收纳柜、安全防护），目录卡片按课程相关性排序、“课程推荐”标记、一键添加 |
| 按模块设数量与摆放位置 | 每个配置行可改数量（步进器）、选择 10 种摆放位置、删除；模块分区按课程分级排序（L1 桌椅 → L2 多媒体 → L3 实验台 → L4 收纳 → L5 安全） |
| 按面积与通道算可容纳数量 | 前后端同构容量引擎（`src/utils/capacity.js` 与 `server/capacity.py` 规则一致）：grid 阵列（面宽扣主通道算列数、进深扣前后净空算排数、面积折算取 min）、wall 前墙/侧墙壁挂、linear 沿墙柜架、none 吊装设备；另核算座位数 vs 人数 |
| 超了在当前方案卡片标红 | 编辑器实时红行 + 容量徽标；选型卡片红色描边/红色警报条 `数量/上限`；详情表红底；版本 chip 带超容标记；提交超容版本需二次确认 |
| 方案保存为版本并提交审核 | 每次保存生成不可变版本（v1、v2…），状态 `草稿/待审核/已通过/已退回`；草稿可提交/删除；退回后可“基于此版新建版本”；版本时间线与备注完整保留 |
| 供应商另一身份逐项报价 | 供应商工作台（待报价/已报价/中标统计）；报价页按方案明细逐项填单价（默认目录价）、交期、质保、说明，实时合计；支持草稿与提交、重复提交覆盖更新 |
| 总务并排对比多供应商总价交期 | 对比页三家供应商列（含“尚未报价”占位列）：总价、交期（最低价/最快徽标）、质保、可展开逐项报价明细与小计、报价说明；移动端横滑轨道 |
| 选一个通过 | 点列内按钮或底部定标条 → 确认弹窗（预填审核意见）→ 通过并记录 `chosenQuoteId`；也可必填意见后退回 |
| 审核意见挂在方案版本上 | `comments` 表按版本挂载（意见/通过/退回三类标签），详情页与对比页均可查看与发布；通过/退回意见同时写入版本 `reviewComment` 并在清单中呈现 |
| 通过方案导出带明细清单 | 导出页为正式 A4 清单版式（校名抬头、方案/教室/条件元信息、按模块分组明细、定标单价与合计、审核意见、三方签署栏）；支持**导出 UTF-8 BOM CSV**（Excel 直接打开）与**打印/另存 PDF**（专用打印样式，A4 横向） |
| 桌面/平板/手机三档断点 + Flex/Grid 重排 | ≥1200px 方案卡 Grid 三列；768–1199px Grid 两列 + 编辑器双栏；<768px 卡片变 Flex  scroll-snap 单列横滑轨道、表单单列堆叠、报价行/对比列重排、移动端导航与安全区适配 |
| 亮暗主题 + 两套学校品牌色、同一套变量、切换不闪不跳 | `src/theme/tokens.js` 为唯一 token 源：写入 CSS 自定义属性驱动全部自定义样式，同时映射为 AntD token；`index.html` 内联引导脚本在 React 挂载前设置 `data-theme/data-brand` 与底色；切换只改变量与 token，不动布局属性，无刷新无跳动；选择持久化 |

---

## 四、目录结构

```
workspace/
├─ index.html                # 入口 + 主题引导脚本（防闪屏）
├─ vite.config.js            # Vite + /api 代理 8787
├─ package.json
├─ 启动平台.bat               # Windows 一键启动
├─ public/favicon.svg
├─ src/
│  ├─ main.jsx / App.jsx     # 入口与路由（按角色落地）
│  ├─ theme/tokens.js        # 亮暗 × 双品牌主题变量唯一来源 + AntD token 映射
│  ├─ theme/ThemeContext.jsx # 主题 Provider（ConfigProvider + CSS 变量）
│  ├─ styles/global.css      # 设计系统、三档响应式、卡片/编辑器/对比/打印样式
│  ├─ api/client.js           # fetch 封装（X-User-Id）
│  ├─ store/AppDataContext.jsx# 引导数据、当前身份、写操作后状态刷新
│  ├─ data/constants.js       # 模块/课程/年级分级/摆放/状态字典 + 课程推荐模板
│  ├─ utils/capacity.js      # 前端容量引擎（实时）
│  ├─ components/             # AppLayout、PlanCard、CapacityPanel、ConfigDetail、
│  │                         # QuoteCards、CommentThread、Common
│  └─ pages/                 # LeaderBoard、PlanEditor、PlanDetail、
│                            # SupplierTasks、QuoteEditor、ReviewQueue、
│                            # CompareReview、ExportPage
├─ server/
│  ├─ server.py               # HTTP 路由、静态托管、CSV 导出
│  ├─ db.py                  # SQLite 表结构 + 26 器材/4 方案种子
│  └─ capacity.py            # 容量引擎（服务端镜像）
└─ scripts/
   ├─ dev-all.mjs            # 并行启动 API + Vite
   ├─ smoke_api.py           # 19 项接口冒烟（建方案/报价/审核/CSV/重置）
   ├─ browser_check.mjs       # 全流程 Playwright 验证 + 截图（需 playwright-core）
   ├─ browser_flow.mjs      # 三角色关键业务流 12 项断言
   ├─ dark_check.mjs        # 深色主题组件底色核查
   └─ dev_check.mjs         # Vite 开发模式浏览器冒烟
```

---

## 五、接口概览（均为 `/api` 前缀）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/bootstrap` | 一次性返回 users/rooms/catalog/plans（含 versions、quotes、comments、capacity 报告） |
| GET | `/health` | 健康检查 |
| POST | `/plans` | 新建方案（含首版本，`submit` 决定草稿/待审核） |
| POST | `/plans/:id/versions` | 为方案追加新版本（快照 + 服务端容量复算） |
| POST | `/versions/:vid/submit` | 草稿版本提交审核 |
| DELETE | `/versions/:vid` | 删除草稿版本 |
| POST | `/versions/:vid/quotes` | 供应商 upsert 逐项报价（服务端按明细重算总价） |
| POST | `/versions/:vid/comments` | 发布版本意见 |
| POST | `/versions/:vid/review` | 总务主任 `approved`（需 quoteId）/ `rejected`（需意见） |
| POST | `/capacity/evaluate` | 容量试算 |
| GET | `/plans/:id/export.csv?versionId=` | 服务端生成带 BOM 的 CSV 清单 |
| POST | `/admin/reset` | 重置为初始演示数据 |

写操作成功后返回最新 `state`，前端直接刷新聚合状态；所有变更持久化在 SQLite。

---

## 六、验证

- 接口冒烟：`python -I scripts/smoke_api.py`（服务运行中；19/19 通过）。
- 浏览器端到端：`npm install --no-save playwright-core` 后 `node scripts/browser_flow.mjs`（驱动系统 Chrome，截图输出到 `shots/`；最近一次 **12/12 通过、零控制台错误**）。
- 生产构建：`npm run build` 通过（664 模块，无类型/编译错误）。

---

## 七、常见问题

- **8787 端口被占用**：关闭已有 `python server/server.py` 进程，或改 `server/server.py` 中 `PORT`，同时修改 `vite.config.js` 代理目标。
- **想恢复初始演示数据**：右上角身份菜单 →“重置演示数据”，或 `python server/server.py --reset`，或 `POST /api/admin/reset`。
- **数据库位置**：`server/data/edufit.db`（已被 .gitignore 忽略）；删除该文件后重启服务也会重新播种。
- **主题/品牌选择**：存于 localStorage 的 `edufit-theme`（light/dark）与 `edufit-brand`（blue/red）；清除浏览器存储即恢复默认明德蓝浅色。
- **打印清单**：导出页“打印 / 另存 PDF”已配 A4 横向与隐藏导航样式；CSV 用 Excel 打开中文不乱码（UTF-8 BOM）。
