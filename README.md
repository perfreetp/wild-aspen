# 乐器面板 · 弦位与音孔排布系统

基于 **Svelte 5 (runes) + Vite + PixiJS v8 + TypeScript** 的乐器面板弦位 / 音孔排布工具。
全部几何以 **毫米 (mm)** 为坐标单位，支持导入实物照片与厂商结构图纸作为对位底图，
按图纸尺寸铺出琴筒 / 琴杆矢量轮廓，拖动两个弦枕定位点定出有效弦长，
按音阶调式与律制自动铺排音位标记，音孔按共鸣箱比例与音阶关系排布，
所有自动点可单独拖动校正（留虚影、可锁定），并按部件分组导出可叠加到结构讲解镜头的标记层。

## 运行

```bash
npm install
npm run dev        # 开发服务器（默认 http://127.0.0.1:5173）
npm run build      # 生产构建到 dist/
npm run preview    # 预览生产构建（默认 4173，被占用时自动顺延）
```

> 本机构建与无头浏览器验证使用 Node 26 / npm 11；依赖：svelte 5、pixi.js 8、vite 7。

## 九大功能与实现位置

| # | 需求 | 实现 |
|---|------|------|
| 1 | 导入照片 / 图纸，按尺寸铺琴筒琴杆轮廓底图 | `src/lib/image.ts`（导入、mm/px 变换、像素↔世界坐标）、`src/lib/geometry.ts`（六角/梨形/圆形/吉他形轮廓 + 琴杆琴头）、`src/pixi/StageView.ts`（底图精灵层、mm 网格、比例尺标定）；左栏可编辑全部图纸尺寸 |
| 2 | 拖两个弦枕定位点定有效弦长，实时显示数值 | `state.nut / state.bridge`（青色上弦枕、橙色琴马，顶层手柄）；`layout.ts::axisInfo`；状态栏与画布尺寸线实时显示 `有效弦长 L mm` |
| 3 | 选音阶调式后按弦长比例铺品位 / 音位，随 L 重算 | `src/lib/music.ts`（十二半音、五声五调式、七声七调式；平均律 / 纯律 / 五度相生律；公式 `x = L·(1−1/r)`）；`layout.ts::stringDescriptors` |
| 4 | 音孔按共鸣箱比例与音阶关系自动排布，相对关系可调 | `layout.ts::holeDescriptors`（单孔 / 对称双孔 / 三孔 / 五孔；轴向比例、横向展开、半径、间距系数；可对齐到任一音位） |
| 5 | 每个自动点可单独拖动，拖走留原位置虚影 | Pixi 命中层 + 指针拖拽；`MarkerPoint.ghost` 冻结拖动前标准位置，粉色虚线圆渲染于 `ghostLayer` |
| 6 | 手工校正点打锁定标记，改弦长 / 音阶不被覆盖 | 拖放结束自动锁定；`layout.ts::mergePoints` 对 `locked` 点保留 `pos/ghost`，仅刷新标准值；右栏可逐点锁定 / 解锁 / 复位 / 删除，或全部解锁重排 |
| 7 | 弦位 / 孔位分图层开关，可只看音位检查均匀度 | 7 个图层（底图 / 轮廓 / 弦线 / 弦位 / 音孔 / 虚影 / 标注）各自显隐与透明度；「只看音位标记」solo；间距数值标签；右栏均匀性条形图（相邻间距 mm + 极差比） |
| 8 | 按部件分组导出可叠加的标记层 | `src/lib/exporter.ts`：SVG（`layer-structure-outline / layer-strings / layer-string-positions / layer-sound-holes / layer-deviation-ghosts / layer-dimensions` 分组、mm viewBox、data 属性、交替标签）、透明 PNG（4 px/mm 栅格化）、分组 JSON；另支持工程 JSON 导出 / 导入与 localStorage 自动保存 |
| 9 | 换同族乐器保留音阶设置、只重定弦长快速铺新排布 | `src/lib/instruments.ts`（二胡族：标准二胡 / 高胡；琵琶族：四弦琵琶 / 中阮；吉他族：古典 / 民谣）；`store.switchInstrument` 保留 `music` 音阶设置，重置弦长与音孔模板并重排；各琴底图按乐器 id 分别保存 |

## 目录结构

```
src/
  main.ts                  入口 + 调试钩子 window.__store / __exporter
  App.svelte               三栏工作台布局
  app.css                  深色工作台主题
  lib/
    types.ts               全部数据模型（单位 mm）
    music.ts               音阶 / 调式 / 律制 / 弦长比例
    instruments.ts         同族乐器预设（尺寸为示例值，可在面板按图纸修改）
    geometry.ts            轮廓 / 弦线 / 包围盒 / SVG path / 交替标签
    layout.ts              布局重算、锁定合并、间距均匀性
    image.ts               底图导入与坐标变换、比例尺标定
    exporter.ts            SVG / PNG / 分组 JSON / 工程导出
    theme.ts               Pixi 与 SVG 共用色板
    store.svelte.ts        Svelte 5 runes 全局状态与全部动作
    viewApi.ts             工具栏 → Pixi 视图命令桥
  pixi/StageView.ts        Pixi v8 舞台：渲染、相机（滚轮缩放/平移/适应）、交互
  components/              TopBar / LeftPanel / RightPanel / CanvasStage / StatusBar / ExportDialog
public/favicon.svg
```

## 交互说明

- 工具条：`✥ 选择`（拖点位；空白处拖动平移）、`🖼 底图对位`（直接拖照片/图纸）、`📏 标定`（在底图上点两个已知距离位置并输入 mm，自动求 mm/px）。
- 滚轮以光标为中心缩放；右下缩放簇可放大 / 缩小 / 适应窗口。
- 拖动任意自动标记：原位留粉色虚影，松手自动加 🔒；锁定点在弦长 / 音阶 / 尺寸变化时保持不动。
- 右栏「校正点」列表可选中（画布白环高亮）、锁定切换、复位、删除。
- 导出对话框可勾选分组，输出 SVG（推荐用于剪辑 / 设计软件按组叠加）、透明 PNG、分组 JSON；工程 JSON 含底图与全部校正，可跨会话导入。

## 验证情况

- `npm run build` 通过（Svelte 编译 + Rollup 打包，无错误）。
- 真实 Headless Chrome（WebGL/SwiftShader）CDP 自动化断言 13 项全部通过：初始 13 点、
  同族切换保留音阶、24 半音铺 25 点、拖动产生虚影并自动锁定、改弦长后锁定点坐标不变且
  未锁定点符合 `L(1−2^(−k/12))` 公式、图层 solo、SVG 六组齐全、分组 JSON、零页面异常。
- 已用生成的测试图纸验证：图片导入 → Pixi 纹理渲染 → 图层面板控件 → 标定标记与流程。
