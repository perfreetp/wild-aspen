# 分镜字幕排版系统

把**字幕、旁白、UI 提示**按镜头节奏排到画面上的可视化排版工具。
原生 TypeScript + Web Components(light DOM)+ Konva 画布,Vite 构建,无前端框架。

## 快速开始

```bash
npm install
npm run dev        # 开发,浏览器打开后点「载入示例」
npm test           # 40 个单元测试(纯算法 + store + 导入器)
npm run build      # 类型检查 + 生产构建到 dist/
```

导入试用文件:`examples/shot-list.csv`(镜头表)、`examples/project.sample.json`(完整项目)。

## 八项功能与代码位置

| # | 需求 | 实现位置 |
|---|------|----------|
| 1 | 导入分镜/镜头表,每格生成字幕安全框,拖块入框自动吸附 | `src/importers.ts`(JSON/CSV 导入)、`stage-canvas.ts` 安全框绘制、`utils/geometry.ts` 的 `snapToSafe` |
| 2 | 旁白按画面宽度断行,断点优先标点,最多三行 | `src/utils/text-wrap.ts` 的 `wrapText`(纯函数,注入 `TextMeasurer`);`block-layout.ts` 统一测量 |
| 3 | 块绑定镜头节点,转场按设置淡入淡出 | `types.ts` 块/镜头转场配置、`selectors.ts` 的 `transitionProgress`、画布按播放帧应用透明度/位移/缩放 |
| 4 | 同镜头旁白/UI/字幕分层叠放,拖动显示层间避让提示 | `KIND_TO_LAYER`/`LAYER_Z` 分层、`selectors.ts` 的 `computeAvoidance`,画布红/黄框 + 浮动提示 |
| 5 | 改一个块字号行距,同镜头同角色字幕统一 | `store.ts` 的 `applyCharacterStyle`(按 shotId + character 联动) |
| 6 | 时间标尺拖起止,越过分镜边界亮红 | `timeline-ruler.ts`(canvas 标尺、手柄拖拽)、`store.ts` 的 `trimBlock`/`hasTimelineConflict` |
| 7 | 转场预览字幕随镜头推拉位移,出安全框标黄 | `selectors.ts` 的 `cameraStateAt`/`isBlockOutOfSafe`,画布播放时对块组施加相机变换 |
| 8 | 口型对不齐时整体前后挪帧再锁住 | `store.ts` 的 `nudgeBlock`/`setBlockLocked`,检查器 ±1f/±5f 按钮与锁定开关,时间轴虚线显示偏移区间 |

## 架构

```
src/
├── types.ts            # 镜头/块/转场数据模型与分层常量
├── constants.ts        # 默认样式、吸附/避让阈值等
├── store.ts            # 单一状态源(EventTarget),CRUD/冲突/播放时钟/localStorage
├── selectors.ts        # 纯派生:相机状态、转场进度、避让、安全框判定
├── block-layout.ts     # 断行 + 块高测量(画布与避让共用单一事实源)
├── importers.ts        # JSON 项目导入、CSV 镜头表解析(带引号转义)
├── sample-data.ts      # 内置三镜头示例
├── utils/
│   ├── text-wrap.ts    # 标点优先断行算法(可单测,测量器可注入)
│   ├── geometry.ts     # 安全框、吸附、矩形相交/分离
│   ├── time.ts         # 帧 ↔ HH:MM:SS:FF 时间码
│   └── misc.ts
└── components/         # 6 个自定义元素,均继承 BaseComponent
    ├── app-shell.ts    # 三栏布局 + 快捷键
    ├── toolbar.ts      # 导入/导出/示例
    ├── shot-list.ts    # 左:镜头表
    ├── stage-canvas.ts # 中:Konva 舞台(功能 1/2/3/4/7)
    ├── timeline-ruler.ts # 底:canvas 时间标尺(功能 6/8)
    └── inspector.ts    # 右:块/镜头属性(功能 5/8/转场)
tests/                  # vitest + jsdom,覆盖全部纯逻辑
```

### 关键设计决策

- **算法与 DOM 分离**:`wrapText`、`snapToSafe`、`cameraStateAt`、`transitionProgress` 都是纯函数,
  文字宽度通过 `TextMeasurer` 接口注入(生产用 canvas 2D,测试用字符数估算),所以核心排版逻辑可在无浏览器环境单测。
- **轻量状态管理**:`ProjectStore extends EventTarget`,组件订阅 `change`/`tick`/`block-live`;
  拖拽高频更新走 `patchBlockLive`(只发事件不落盘),松手才 `endLiveEdit` 写 localStorage。
- **Konva 只负责画布**:HTML5 原生 drag-and-drop 负责从面板新建块,Konva 负责块在画面内的拖动/吸附/渲染,
  时间标尺用独立 canvas 2D 自绘,避免重型节点树。
- **帧制时间轴**:所有时间以整数帧为单位,时间码仅用于显示与 CSV 解析;口型偏移是叠加在块区间上的独立量,
  冲突检测同时考虑偏移后的实际区间。

## 数据格式

```jsonc
{
  "name": "项目名", "fps": 25,
  "shots": [{
    "id": "shot-a", "code": "SC-01", "name": "镜头名",
    "startFrame": 0, "endFrame": 75,
    "width": 1920, "height": 1080,
    "safeMarginX": 192, "safeMarginY": 108,
    "camera": "push-in", "cameraAmount": 0.1,
    "transition": { "type": "fade-up", "inFrames": 10, "outFrames": 8 }
  }],
  "blocks": [{
    "id": "blk-1", "shotId": "shot-a",
    "kind": "subtitle | narration | ui-hint",
    "character": "角色名(字幕块可选)",
    "text": "文本", "startFrame": 20, "endFrame": 55,
    "x": 560, "y": 860, "width": 800,
    "style": { "fontSize": 36, "lineHeight": 1.4, "color": "#fff", "fontFamily": "sans-serif", "bold": false },
    "offsetFrames": 0, "locked": false, "maxLines": 2
  }]
}
```

CSV 镜头表表头:`code,name,start,end,width,height,camera,text,kind,character`,
同 `code` 的多行归入同一镜头;`start/end` 填帧号或 `HH:MM:SS:FF` 时间码均可。

## 操作速查

- 顶部胶囊拖入画布 → 在落点新建块并自动吸附安全框
- 画布双击块 → 改文本;拖动块 → 安全框吸附线 + 层间避让提示
- 时间标尺:拖块中部整体移动,拖左右手柄改起止;越界整条变红、标尺闪烁
- 检查器:字号/行距改动联动同角色字幕;±1f/±5f 调口型;🔒 锁定后拒绝一切编辑
- 空格播放/暂停,←/→ 微调选中块口型帧,Delete 删除选中块
