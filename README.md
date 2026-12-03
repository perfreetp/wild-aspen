# 卫星云图亮温伪彩与三维云体贴图合成系统

原生 TypeScript + Web Components 单页应用, 二维位图绘制与图层合成用 Konva, 三维云体用 Three.js(WebGL)。
实现题面全部 9 项功能, 内置一套确定性生成的双通道示例数据(IR 亮温 + VIS 反照率, 含已知导航偏差与控制点), 打开即自动跑完整管线, 不需要后端、不需要外部数据文件。

## 启动

```bash
npm install
npm run dev          # 默认 http://127.0.0.1:5173
```

其他命令:

```bash
npm run build        # 产物到 dist/ (vite build)
npm run typecheck    # tsc --noEmit 严格类型检查
npm run preview      # 预览构建产物 (4173)
```

录屏/自动化统一用 `npm run dev -- --port 5173` 或直接 `npm run dev`(vite.config 已固定 127.0.0.1:5173)。
纯前端, 所有依赖 npm 安装后本地打包, 运行时不请求任何 CDN。

## 界面布局(1280×720 录屏分辨率下可用, 推荐 1680×1000)

- 顶栏: 系统名、数据状态、配准残差、云块数、`操作指引`(九项功能对照弹窗)、`导出会商形态图`。
- 左栏(可滚动): `1 · 通道载入与投影配准` / `2 · 亮温分段色阶` / `3 · 纹理增强与前后对比`。
- 中栏: 上为 `5 · Konva 多层合成地图`(含图层开关工具条、色阶图例), 下为 `8 · 切面 A—A′` 剖面。
- 右栏: 上为 `6 · 伪彩贴图三维云体`(Three.js, 含贴合偏差读数与冷值高亮阈值), 下为 `4 · 云体分块与编号`(阈值参数 + 分块列表)。
- 导出: 点击顶栏按钮后弹出 1680×1180 报告预览, 可下载 PNG。

## 九项功能与操作对照

| # | 需求 | 实现位置 | 页面操作 / 可观测结果 |
|---|------|----------|------------------------|
| 1 | 载入双通道并投影配准, 显示残差 | `src/core/synth.ts`(数据)、`src/core/register.ts`(仿射最小二乘+重采样+检查点残差+NCC)、`src/components/data-panel.ts` | 打开自动载入; 左上面板显示 IR/VIS 通道名、网格、温区/反照率范围, 配准 RMS(km/px)、最大残差、配准前 RMS、NCC, 控制点残差向量 SVG 与处理日志; `↻ 重新载入` 重播; `导入JSON` 读外部数据 |
| 2 | 分段色阶伪彩, 低值冷色突出, 节点可拖, 边界平滑 | `src/core/colormap.ts`(smoothstep 段过渡+1024 LUT)、`src/components/color-editor.ts`、`src/core/engine.ts` | 拖动色条上白色节点改温度边界(有邻点约束, 支持方向键); 点节点可改颜色、输温度、删除; `＋节点` 在最大间隔插入; 三个预设; 地图/Konva 位图/Three 贴图/切面/导出全部实时重映射 |
| 3 | 纹理增强, 边缘与密集区提亮, 前后对比 | `src/core/enhance.ts`(Sobel+局部方差融合 IR/VIS 纹理, 提亮+饱和)、`src/components/enhance-panel.ts`、`src/konva/map-stage.ts` | 调 `边缘提亮`/`纹理密集提亮` 滑块, 面板显示边缘/密集像元占比; `增强` 开关; `前后对比` 开关 + 分割位置滑块; 也可直接拖地图上白色 `⇔` 手柄(双向同步), 左=增强前 右=增强后 |
| 4 | 亮温阈值+纹理特征圈云块, 编号与云顶极值 | `src/core/segment.ts`(联合掩膜→闭运算→连通域→冷核分水岭→Marching Squares 轮廓→Chaikin)、`src/components/block-list.ts` | 调亮温阈值(默认246K)、纹理阈值(0.30)、最小面积实时重分割; 列表每行: 颜色块、`C01…` 编号、云顶最低亮温(K/℃)、面积(km²)、纹理峰、贴合偏差; 点击行联动选中 |
| 5 | 轮廓叠底图, 块间描边区分, 多层合成遮挡顺序 | `src/konva/map-stage.ts` | Konva Stage 六层固定顺序: base 位图 → cold 冷区高亮 → contour 块描边(每块独立色+黑晕) → label 编号徽章 → cut 切面线 → ui 对比手柄; 工具条可切换 底图/冷值高亮/分块描边/编号/切面线; 点轮廓或徽章选中 |
| 6 | 伪彩铺到三维云体, 按块边界对齐, 显示贴合偏差 | `src/three/cloud-scene.ts`(同源 240×180 高度场+UV 网格对齐 CanvasTexture; 块轮廓 Tube 与二维同坐标)、`src/components/three-view.ts` | 右栏三维: 左键旋转/滚轮缩放/触屏双指; 读数显示全部块边界贴合 RMS 与最大偏差(平滑轮廓点到原始提取线段的距离换算米)、选中块偏差; `⟳ 复位`、`旋转` 自动转 |
| 7 | 冷值低值区三维单独高亮, 随转动贴合 | `src/core/enhance.ts` `renderColdHighlightCanvas`、`cloud-scene.ts` 冷色加法混合覆盖网格(随高度场抬升 0.05) | 三维面板 `冷值高亮阈值` 滑块(默认216K); 低温区呈青色发光覆盖层, 与云体同几何, 任意视角保持贴合; 地图上也有同步冷区图层(工具条可关) |
| 8 | 沿切面看贴图与内部结构, 联动高亮同块 | `src/components/section-view.ts`(贴图采样条+云体柱体剖面+亮温廓线+块色带)、`cutChord` 共享几何、`cloud-scene.ts` 切面薄板+可选 `localClipping` | 调方向角/位置或点 `东西向/南北向/斜切35°`; 剖面随切更新; 移动鼠标显示距起点/BT/块号; 点剖面选中该块 → 地图轮廓加粗光晕、三维 Tube/精灵高亮、列表行高亮、剖面框选同步; `三维剖切` 开关让 Three 云体被切面真实裁剪 |
| 9 | 导出带分块与色阶说明的形态图 | `src/core/report.ts`、`src/components/export-dialog.ts`、顶栏按钮 | 点 `导出会商形态图` 生成 1680×1180 PNG: 标题/时间/区域、高清地图(伪彩+冷区+轮廓+编号+比例尺+指北针)、三维缩略图、色阶渐变与节点温度、配准残差、15 行内分块清单(编号/最低温/面积/偏差)、参数说明; 对话框内 `下载 PNG`(文件名带时间戳) |

## 架构与数据流

```
index.html → src/main.ts(样式 + 注册 <sat-app> + window.__satcloud 调试钩子)
src/components/sat-app.ts        三栏布局/顶栏/指引弹窗/启动遮罩
  ├─ data-panel.ts      功能1
  ├─ color-editor.ts    功能2
  ├─ enhance-panel.ts   功能3
  ├─ map-view.ts        功能5  → konva/map-stage.ts (Konva Stage/Layer)
  ├─ section-view.ts    功能8(Canvas2D 剖面)
  ├─ three-view.ts      功能6/7 → three/cloud-scene.ts (Three.js)
  ├─ block-list.ts      功能4
  └─ export-dialog.ts   功能9
src/core/engine.ts               单例 Engine: 状态、参数、画布缓存、事件订阅、管线编排
src/core/
  synth.ts     确定性示例数据(种子 20261204): 9 云系/15 分块、注入仿射导航偏差、GCP
  grid.ts      双线性采样/仿射最小二乘/重采样/Sobel/局部方差/连通域/闭运算/Marching Squares/链环/Chaikin
  register.ts  配准拟合、检查点残差、梯度 NCC
  colormap.ts  色阶节点、smoothstep 映射、LUT、伪彩画布、CSS 渐变
  enhance.ts   纹理融合、增强画布、冷区画布、对比合成、切面采样
  segment.ts   分割/分水岭/轮廓/编号/切面弦几何与块配色
  report.ts    导出报告 Canvas 合成
```

所有视图共用同一套网格真值: `DATA_W=240, DATA_H=180, PX_KM=4`(域 960×720 km)。
Konva 用 fit 变换把网格映射到舞台; Three 用 `gridToWorld` 把网格映射到 12×9 世界单位并按亮温抬升高度;
切面弦几何 `cutChord` 同时驱动地图虚线、剖面采样与 Three 切面平面。

## 外部 JSON 导入格式(可选)

点左上面板 `导入JSON`, 支持如下 schema(数组长度需与 w×h 一致; 无 `gcps` 时按投影头直接对齐并归一到 240×180):

```json
{
  "meta": { "name": "某星通道", "pxKm": 4, "lon0": 121.6, "lat0": 31.2, "irName": "IR 10.8um", "visName": "VIS 0.65um" },
  "ir":  { "w": 240, "h": 180, "bt": [291.2, 288.1, "..."] },
  "vis": { "w": 240, "h": 180, "albedo": [0.18, 0.21, "..."] },
  "gcps":       [{ "ir": [12.5, 10.2], "vis": [18.1, 5.4] }],
  "checkGcps":  [{ "ir": [200, 150], "vis": [206, 144] }]
}
```

## 自动化/评审钩子

页面暴露 `window.__satcloud`:

```js
window.__satcloud.getState()        // { status, blockCount, blockIds:[{id,minBt,area,fitRmsM}], reg, stops, compare, slice, layers, selectedId, canvases }
window.__satcloud.selectBlock('C03')
window.__satcloud.setStopT('s5', 236)
window.__satcloud.setCloudThreshold(240)
window.__satcloud.setSlice({ angleDeg: 90, pos: 0.6 })
window.__satcloud.setComparePos(0.7)
await window.__satcloud.exportReport()  // 返回 dataURL
```

关键 DOM 钩子: `[data-testid="map-card"]`、`[data-testid="three-card"]`、`[data-testid="section-canvas"]`、
`[data-testid="block-row-C01"]`、`[data-testid="export-btn"]`、`.cs-handle`(色阶节点)、
`[data-role="cmp-pos"]`(对比位置)、`[data-role="angle"]/[data-role="pos"]`(切面)、
`.export-dialog-mask.open img`(导出预览)。Konva 主画布带 `.map-canvas` 类。

## 数据说明

内置数据是按卫星通道物理特征程序化生成的确定性样例(暖背景亮温约 284–300K, 9 个对流云系冷核低至约 193K,
VIS 反照率与云量/纹理相关), VIS 通道注入了 6.4px/-4.7px 平移、0.8° 旋转与 1.008 缩放的导航偏差,
配准后检查点残差约 0.15–0.25px(约 0.6–1.0km), 配准前约 5–7px。所有数值均为真实算法计算结果, 非写死展示。
