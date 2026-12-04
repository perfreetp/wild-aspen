# 墓室剖切展示系统

基于 **TypeScript + Svelte 5 + three.js + manifold-3d** 的墓葬本体剖切展示模型。
支持沿墓道中线的纵剖与墓室内平移的横剖,剖开后白灰地仗层、券砖层、壁画残片、
随葬品各层独立显隐,断口以实心面封盖并露出券砖叠砌层次。

## 运行

```bash
npm install
npm run dev      # 开发服务器
npm run build    # 生产构建(worker 与 manifold.wasm 自动分包)
npm run test     # 几何水密性 + manifold 布尔剖切单测
npm run check    # svelte-check 全量类型检查
```

## 坐标与数据约定

- 单位:米。坐标系 X=横向(东 +),Y=竖直(上 +),Z=墓道方向(墓室 +),墓道中线为 x=0。
- 测绘参数集中在 `src/data/survey.ts` 的 `survey`(全站仪尺寸、顶面曲率、墙厚、地仗厚等),
  替换该对象即可接入真实测绘交底 JSON。
- 揭取登记在同文件 `fragments`(编号、所在壁面、定位、残损分区、归位偏差);
  随葬品登记在 `goods`(原位图编号 `planId`,空表示已揭取、原位图无号)。

## 分层(各层实体独立,绝不跨层合并)

| 图层 | 内容 | 入口 |
| --- | --- | --- |
| `pit` 墓圹土 | 墓室/墓道周围生土块,留出圹腔 | `buildPitLayer` |
| `brick` 券砖 | 墙身、门垛门额、起券筒拱、穹窿顶、墓道衬砌、墓道口封墙 | `buildBrickLayer` |
| `plaster` 地仗 | 贴内壁的白灰薄壳(直墙薄板 + 拱/穹薄壳) | `buildPlasterLayer` |
| `fragments` 残片 | 每块揭取块一个独立薄板(平面墙)或球面切向贴片(穹顶) | `buildFragmentLayer` |
| `goods` 随葬品 | 每件独立实体,按 `planId` 分组 | `buildGoodsLayer` |

## 几何与剖切为什么不会"穿帮"

1. **实体全部由 manifold 构造**(`src/geometry/solids.ts` 的 `SolidFactory`):
   筒拱用半圆环截面 `extrude`,穹窿用球差取壳再与半空间求交,坡道管壳用错切 + 顶口削平。
   每个实体从源头就是水密流形体,单测断言 `ofMesh(...).status() === 'NoError'`。
2. **剖切是实体布尔,不是材质剔除**:`src/cut/cutter.ts` 用覆盖包围盒的实体盒与目标
   `intersect`,Manifold 自动沿切面生成水密封盖;三角片按"中心是否落在剖切平面"分为
   表面组与断口组,断口单独投影券砖叠砌纹理(`makeBrickCapTexture`)。
3. 断口 UV 按世界坐标平面投影,相邻实体砖缝尺度一致。

## 实时性设计

- manifold wasm 在 **Web Worker 池**(默认 2–4 个)中初始化与运算,主线程只收发
  transferable ArrayBuffer,拖动不阻塞渲染。
- `ViewerController` 用 **rAF 合帧 + 单飞串行队列**:同帧连续通知只留最新 cut;
  上一轮布尔未完成时新 cut 排队,完成后自动补跑,不存在并发版本竞争或空表回写。
- `CutManager` 带结果缓存(默认保留最近 300 个剖切结果),回拖命中缓存时近瞬时返回。
- 实测(无头 Chrome,SwiftShader):首轮全实体剖切约 140 ms,后续交互 2–47 ms。

## 可见性的两个正交因子

- 图层总开关:`layerRoots[layer].visible`。
- 实体级:`cutAway`(被剖切移除)∧ 随葬品分组过滤(`all` / `plan-only` / `hidden`),
  由 `TombScene.refreshVisibility` 统一裁决。两者互不反推,避免"分组状态污染剖切状态"。

## 视点与 M037 工作流

- 四个登记视点(`src/render/cameraRig.ts`):墓道口正视、室内俯视、横剖侧看、穹窿顶仰视;
  切换走三次缓动平滑路径,**剖切位置随视点一起记忆并插值**。
- 第 37 块残片带登记偏差(`initialNudge`),在 `FragmentPanel` 调 u/v/n 归位:
  横剖切到 M037 发现左臂错缝 → 翻纵剖叠看 → 调归位 → 切回横剖核对;
  归位实时重建该残片 manifold 实体并使其剖切缓存失效。

## 目录

```
src/
  data/survey.ts          测绘参数 + 揭取/随葬品登记(真实数据接入点)
  geometry/solids.ts      manifold 实体工厂(盒/筒拱/穹窿/坡道/环管/随葬品/球面贴片)
  geometry/tombBuilder.ts 五图层组装、平面残片定位、整体包围盒
  cut/cutter.ts           半空间布尔剖切 + 断口分类
  cut/cutWorker.ts        Worker 内 wasm 初始化与剖切
  cut/cutManager.ts       Worker 池、原子取号、结果缓存
  render/tombScene.ts     three 场景、双材质断口、世界坐标 UV、可见性裁决
  render/cameraRig.ts     四视点 + 平滑飞行 + 切点插值
  render/textures.ts      正射影像/券砖断口/生土/地仗程序化贴图
  components/             Svelte 控制面板(剖切平面、图层、随葬品、残片、视点)
  __tests__/              水密性与剖切单测
```
