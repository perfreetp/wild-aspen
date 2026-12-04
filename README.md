# 阵地伪装网布置系统（Camouflage Net Layout Planner）

面向阵地伪装组的一体化布置工具：把现地勘察照片（带拍摄方位 / 机位高度 / 光照条件）、RTK 地形测量数据与植被清单在 three.js 场景中复原 → 从厂家产品目录选网（图案与遮光率随产品带入）→ 按支撑点挂网、拖高度、调倾角 → 校核网面与树冠/灌木的遮挡（重叠压实、离缝透空，manifold-3d 布尔量化）→ 逐层叠加加密层、错缝补缝 → 按既定朝向/高度/层数/支撑点输出工程化《阵地伪装网布置图》与植被-网面匹配结论，交伪装组照图架设、交厂家选型改进。

技术栈：**原生 TypeScript + Web Components（Custom Elements，无前端框架）+ Vite + three.js + manifold-3d（WASM 布尔几何）**。

## 快速开始

```bash
npm install
npm run dev          # 开发服务器 http://127.0.0.1:5180
npm run build        # tsc --noEmit + vite build（产物 dist/，含 manifold.wasm 资产）
npm run preview     # 预览生产构建 http://127.0.0.1:4173
npm run deliverables # 用核心模型离线生成 deliverables/ 下的 SVG 布置图 / Markdown 结论 / JSON 方案
npm run check:sim    # 无头数值与 manifold 布尔校验（剧情数值断言，全部 PASS）
```

可选的浏览器端到端验证（复用本机 Chrome，需 `puppeteer-core`，已在 devDependencies）：

```bash
npm run dev &                        # 或 npx vite --port 5180
npx tsx scripts/browser-check.ts     # 完整 E2E：加载→推演全流程→截图→12 项断言、零页面错误
npx tsx scripts/smoke-prod.ts       # 对 `npm run preview`（默认 4199）做生产包冒烟
```

## 任务书规定剧情（可一键推演复现）

点击右下角推演台的 **「▶ 一键推演」**，系统按真实状态变更播放 8 个节拍：

1. **现地勘察复原**：6 张勘察照片（方位 000/045/090/135/180/270°、机位高 1.6–1.9m、晴/多云/阴与太阳方位高度）、31 个 RTK 地形控制点（坡向 225°、坡度 5.2%）、18 个植被对象（8 乔木 + 10 灌木，五色半透明块分类）立景；场景光照跟随所选照片。
2. **厂家选型**：选定 `HD-LD85 林地数码迷彩伪装网`（遮光率 85%、数码林地图案、2m 拼缝），图案纹理与遮光率进入材质与分析模型。
3. **按 6 个支撑点挂网**：4 角杆（P-NW/NE/SE/SW）+ 南北缘中点杆（P-NM/SM），网面经 Coons 面片锚定杆顶，带悬垂。
4. **高度拖到 2.50m 发现顶褶**：东北角 **S04 荆条灌丛（E2.55/N2.72，顶高 2.62m）** 高出网面 0.138m，枝梢顶起网面形成一道褶（褶幅约 0.28m，红色褶线高亮；manifold 网-植被布尔重叠约 **57.3 L**）。
5. **翻照片方位核对**：打开 `PH-NE`（方位 045°、机位 E-10.5/N-10.5、机高 1.7m、晴 09:42、太阳 134°/44°），照片标注点由与 3D 方位对照相机完全相同的投影生成；「以此方位进入 3D 核对」把场景相机飞到同一机位/视场，右下角照片缩略图与 3D 画面互相对应。
6. **支撑点南移 0.60m**：`P-NE` 由 (E3.50, N3.00) 移至 (E3.50, **N2.40**)（可在架设面板按钮、数值输入或 3D 中直接拖拽黄色杆顶）。复核：S04 冠顶移出网面投影，顶褶消除（褶幅 0），网缘与灌丛南侧枝梢转为压实贴合（布尔重叠 46.4 L）；布置图上以红箭头 + 引出框记录位移。
7. **加密补缝**：加 L2（错缝 0.5 模数）、L3（相位 0.25/0.75）。拼缝为真实几何缝隙（5cm），错层面板互相补缝 **1.20 m²**；三层独立遮光相乘，累计遮光约 **99.7%**，残留透空由单层 3.28 m² 降至 **0.08 m²**；「透空/补缝热力」用红/黄点采样显示。
8. **定稿交付**：生成《阵地伪装网布置图》SVG（朝向主边 090°、H=2.50m、3 层、6 支撑点坐标表、南移记录、接触量化、图例与作业说明）与《植被-网面匹配结论》Markdown，可一键导出 SVG/MD/JSON，或在新窗口查看/打印。

手动操作始终可用：高度 1.4–4.2m 滑块、倾角 0–12° 与下坡方位 0–360°、支撑点坐标编辑与 3D 拖拽、图层显隐、逐层开关、照片标注切换、全景/俯视/照片方位视角。

## 目录结构

```
index.html                 应用骨架（自定义元素标签布局）
src/main.ts                入口：注册全部 Web Components、启动引擎
src/styles/app.css         全部界面/HUD/模态/推演台样式（深色作业指挥风格）
src/core/
  types.ts                 领域类型（照片/产品/支撑点/层/接触/覆盖/定稿）
  surveyData.ts            勘察数据包：地形控制点、6 照片元数据、18 植被、4 款产品、默认支撑点
  pattern.ts               迷彩图案单一事实源：确定性图案场 + 覆盖率标定 + Canvas 纹理/缩略图
  terrain/netModel 见下    地形插值、Coons 网面、拼幅面板、褶皱变形场、接触分类、覆盖采样
  netModel.ts              坐标约定(E东/N北, 世界=(e,y,-n))、RTK 双线性地形、倾角、
                           Coons 边界面片映射与反解、灌木顶褶/压实变形场、拼缝面板、
                           多层遮光/错缝补缝面积采样
  photos.ts                勘察照片生成器：按照片相机投影绘制天空/光照/山脊/地形网格/植被，
                           输出与 3D 共用相机的标注点
  analysis.ts              manifold-3d WASM 封装：网面薄实体 × 植被块布尔交（压实体积）、
                           多层 union/intersection 体积（含自检与失败回退）
  planDocument.ts          定稿方案 + 原生 SVG 布置图 + Markdown 报告 + JSON
  state.ts                 运行时状态树与初始值
  engine.ts                单例引擎：状态订阅、rAF 几何重建、防抖 manifold 分析、全部命令
  drill.ts                 8 节拍一键推演脚本（可停止，状态真实变更）
src/three/SceneController.ts  three.js 场景：地形/测量桩网、半透明植被块、支撑杆与拉线、
                           网面面板材质（图案纹理+压实顶点色+alphaTest 网孔）、褶线管、
                           接触脉冲环、热力点、照片站位、HTML 标注层、拾取拖拽、相机飞行
src/ui/                    Web Components：topbar / survey-panel / catalog-panel /
                           rig-panel / layers-panel / analysis-panel / deliver-panel /
                           right-panel / viewport-3d / photo-viewer / drill-dock / toast
scripts/
  check-sim.ts             无头剧情数值 + manifold 断言（npm run check:sim）
  gen-deliverables.ts      离线生成 deliverables/（npm run deliverables）
  browser-check.ts         Puppeteer 端到端 + 截图（scripts/shots）
  smoke-prod.ts            生产包冒烟
deliverables/              已生成的交付物：阵地伪装网布置图.svg / 植被-网面匹配结论.md / 布置方案.json
```

## 关键模型与口径

- **坐标**：平面 `(e, n)`，米，阵地中心 O=(0,0)，e 向东、n 向北；three.js 世界坐标 `(e, y, -n)`。方位角 0°=正北、顺时针。
- **地形**：31 个 RTK 控制点（5×5 网格 ±12m + 布置区加密点），双线性内插生成 150×150 地形网格与贴地测量线/标桩；主坡向 225°、平均坡度 5.2%、最大高差 0.86m。
- **网面**：6 个支撑点构成绕序边界（SW→SM→SE→NE→NM→NW），用四条折线边的 Coons 面片把 `(u,v)` 映射到布面；锚点高程 = 当地地形 + 架设高度 + 倾斜平面修正；内部加 `sin(πu)sin(πv)` 悬垂。网面按产品 `seamPitch` 与各层相位切成带 5cm 拼缝的真实面板网格。
- **图案/遮光**：`patternSample()` 用按产品 id 播种的确定性迷彩斑块 + 经纬网眼采样出覆盖度与颜色；Canvas 纹理逐像素由同一函数生成，分析采样共用，保证"所见即所算"；四款产品 tile 平均覆盖度均标定到标称遮光率（±0.12 内）。
- **接触/褶皱**：灌木以与场景一致的有色块实体参与；当灌丛顶高于网面（中心穿透 > 0.045m 且位于网面内）判定 `poke-ridge`，在布面生成贴合抬升 + 指向最近角支撑的各向异性褶线与细纹；边缘相交为 `compact-contact`/`edge-near`。
- **manifold 布尔**：每块网面面板构建闭合薄实体（顶网格 + 底偏移 + 侧壁，绕序朝外），与植被 `cube` 实体求交得重叠体积（升）；多层紧密叠放求 union/intersection。WASM 初始化含立方体布尔自检；任何布尔失败回退几何采样结果，界面不中断。
- **多层补缝**：100×84 单元面积加权采样；每层在拼缝空隙处几何不覆盖，图案 alpha 含网孔；累计透光 `T=∏(1-c_l)`，有效遮光 ≥0.6 计达标；统计 L1 拼缝被 L2/L3 覆盖的面积、三层后残留透空面积与采样点。

## 验证记录（本机实测）

- `tsc --noEmit`：0 错误；`vite build`：成功（主包 ~749KB / gzip 204KB，manifold.wasm 543KB 作为资产输出）。
- `npm run check:sim`：**ALL CHECKS PASSED**——四款图案覆盖率标定；初始 S04 `poke-ridge`（穿透 0.138m、褶幅 0.277m、布尔重叠 57.3L、褶线 1 条）；南移三层后 S04 非顶褶（褶幅 0、压实 46.4L）；补缝 1.20m²、残留透空 3.28→0.08m²；层并集 3517.7L、层间叠压 160.3L。
- 浏览器 E2E（headless Chrome + SwiftShader WebGL，dev 与 production 各一轮）：12 项断言全 PASS，**console/page error 为 0**；推演 8 节拍状态、日志、截图正常；照片模态标注与 3D 同机位一致。

## 关于勘察照片

本工作区未附带真实外业照片文件，因此 `src/core/surveyData.ts` 内置了一套自洽的现地勘察数据包（6 个拍摄站位的方位/机高/光照、植被清单与 RTK 地形），`src/core/photos.ts` 据此按与 3D 场景相同的相机投影**生成纪实风格勘察照片**并输出对齐标注——它同时是真实照片接入的参照实现：接入真实照片时，将照片放入 `public/survey/`、在 `SurveyPhoto` 上记录方位/机高/光照与标注点（或用 `ensurePhotoRendered` 的标注投影机制叠加），3D 方位对照相机与布置分析无需改动。

## 交付物

`deliverables/` 由 `npm run deliverables` 生成（与应用内「交付」页导出使用同一套模块）：

- `阵地伪装网布置图.svg`：可直接打印/发给伪装组的工程布置图（A 横向比例）；
- `植被-网面匹配结论.md`：植被台账、支撑点与南移记录、接触/补缝量化、厂家选型改进与四产品对比；
- `布置方案.json`：结构化定稿方案（朝向、高度、倾角、层数、支撑点坐标、接触与覆盖统计、结论）。
