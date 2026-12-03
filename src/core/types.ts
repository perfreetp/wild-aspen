/**
 * 穹窿顶券砖砌筑排布 —— 核心领域类型
 * 坐标约定（单位：米）：
 *   X 轴：沿墓道方向，墓道入口（前壁）在 -X 端，后壁在 +X 端
 *   Y 轴：墓室横向，+Y 为东壁，-Y 为西壁
 *   Z 轴：竖直向上，室内地坪 z = 0
 * 图纸二维坐标由各视图投影得到（见 scenes.ts），屏幕坐标 y 向下。
 */

export type ViewId = 'plan' | 'section' | 'elevation' | 'walls';

export type WallId = 'east' | 'west' | 'south' | 'north';

/** 全部可调参数（改任意一项 => 整顶重排） */
export interface LayoutParams {
  // —— 全站仪曲率与墓室形制 ——
  /** 穹窿曲率半径 R（全站仪顶面曲率拟合，m） */
  domeRadius: number;
  /** 起券高度 h0：室内地坪至起券线（墙顶）的高度，m */
  springHeight: number;
  /** 墓室沿墓道方向净长 L（X 向，m） */
  chamberLength: number;
  /** 墓室东西向净宽 W（Y 向，m） */
  chamberWidth: number;
  /** 四壁墙厚（m，用于壁体与平面示意） */
  wallThickness: number;

  // —— 砖模数（可调） ——
  /** 砖长（沿砖排方向 / 环向切线，m） */
  brickLen: number;
  /** 砖宽（沿券弧进深 / 环带宽度，m） */
  brickWid: number;
  /** 砖厚（标准砖厚，固定模数 0.053m，壁面皮数与剖面切脸用） */
  brickThick: number;
  /** 灰缝宽度（m） */
  mortar: number;

  // —— 排砖 / 灰缝走向控制 ——
  /** 穹窿层数（0 = 按券弧模数自动核定） */
  layerCount: number;
  /** 错缝方式：half = 每皮半砖错缝；full = 上下皮对齐（顺砌） */
  staggerMode: 'half' | 'full';
  /** 灰缝走向相位补偿（沿环周向平移，0~1，单位为一个砖长模数）——用于交圈对缝 */
  jointPhase: number;
  /** 灰缝走向偏角（度）：竖向缝相对法线方向的斜置角 */
  jointSkewDeg: number;
  /** 剖切位置 y = cutY（m），切面为平行 X–Z 的平面，沿墓道方向 */
  cutY: number;
  /** 当前查看的四壁墙面 */
  activeWall: WallId;

  // —— 标注与显示 ——
  showNumbers: boolean;
  showDims: boolean;
  showJoints: boolean;
  showCutPlane: boolean;
  showAxes: boolean;
  /** 编号起始号 */
  numberStart: number;
}

/** 砖在环上的边侧：+X 前壁侧(墓道端) / -X 后壁侧 / +Y 东壁侧 / -Y 西壁侧 */
export type RingSide = 'px' | 'nx' | 'py' | 'ny';

/** 一块穹窿券砖（平面环带中的一个砖单元） */
export interface DomeBrick {
  id: string;
  /** 全局顺序编号（从 numberStart 起） */
  no: number;
  layer: number; // 层号 0 = 起券底圈
  side: RingSide;
  indexInSide: number;
  /** 砖中心的三维坐标（环带中心线高度 zLayer） */
  cx: number;
  cy: number;
  cz: number;
  /** 平面多边形（米，XY 平面，顺时针/逆时针任意），含灰缝收缩后的砖面 */
  poly: Array<[number, number]>;
  /** 砖长方向单位向量（XY） */
  tangent: [number, number];
  /** 环带法线（径向，XY）单位向量 */
  normal: [number, number];
  /** 砖的实际尺寸（m） */
  len: number;
  wid: number;
  thick: number;
  /** 该砖两条竖缝（灰缝走向）的方向角（弧度，XY 平面） */
  jointAngle: number;
  /** 是否为角砖（环转角处） */
  corner: boolean;
}

/** 四壁砖（墙面展开中的砖） */
export interface WallBrick {
  id: string;
  wall: WallId;
  course: number; // 皮号，0 = 墙顶交圈皮（自上而下）或自下而上？统一自地坪向上
  indexInCourse: number;
  /** 墙面展开坐标：u 沿墙长方向（m），z 标高（m） */
  u: number;
  z: number;
  len: number;
  thick: number; // 皮高方向 = 砖厚
  /** 展开矩形 [u0,z0,u1,z1] */
  rect: [number, number, number, number];
  /** 墙顶交圈皮标记 */
  topCourse: boolean;
}

/** 一面墙的排砖结果 */
export interface WallLayout {
  id: WallId;
  name: string;
  /** 墙长（沿墙方向净长，m） */
  length: number;
  /** 墙高 = 起券高度 h0 */
  height: number;
  courseCount: number;
  bricks: WallBrick[];
  /** 墙顶交圈皮上的竖缝位置（沿墙 u 坐标，m） */
  topJointUs: number[];
  /** 墙顶皮的错缝相位（相对墙端网格的平移，m） */
  topPhase: number;
}

/** 交圈校核：一道接茬处墙顶缝与穹窿底圈缝的对位情况 */
export interface JunctionReport {
  wall: WallId;
  name: string;
  /** 穹窿底圈在该侧的竖缝沿墙方向坐标（映射到墙展开 u，m） */
  domeJointUs: number[];
  /** 墙顶皮竖缝 u 坐标（m） */
  wallJointUs: number[];
  /** 每组最近缝的偏差（mm） */
  deviationsMm: number[];
  /** 最大偏差（mm） */
  maxDeviationMm: number;
  /** 平均偏差（mm） */
  meanDeviationMm: number;
  /** 是否对缝合格（<= 阈值 12mm，约 1/2 灰缝模数内） */
  aligned: boolean;
  /** 建议的灰缝相位补偿（m）：把穹窿缝相位平移该值可对齐墙顶缝 */
  suggestedShiftM: number;
  /** 当前施加的相位补偿（m） */
  appliedShiftM: number;
}

/** 剖面切口处的一块截砖 */
export interface CutBrick {
  brickId: string;
  no: number;
  layer: number;
  side: RingSide;
  /** 切口在砖内还是落在灰缝上 */
  kind: 'brick' | 'joint';
  /** 剖面（X–Z 设计坐标，y 向下前的数学坐标）多边形点 */
  polyXZ: Array<[number, number]>;
  /** 切脸中心 */
  x: number;
  z: number;
  /** 是否被切口截断（平面穿过砖体） */
  truncated: boolean;
  /** 切口处灰缝线段（XZ），用于“灰缝跟着切口走” */
  jointSegments: Array<{ x1: number; z1: number; x2: number; z2: number }>;
}

/** 穹窿几何剖面参数（圆弧） */
export interface DomeProfile {
  /** 主控方向（沿墓道 X）半跨 b */
  halfSpanX: number;
  /** 横向（Y）半跨 a */
  halfSpanY: number;
  radius: number;
  /** X 向圆弧圆心 z 坐标 */
  centerZX: number;
  /** Y 向圆弧圆心 z 坐标 */
  centerZY: number;
  /** X 向矢高（起券线到顶心） */
  riseX: number;
  /** Y 向矢高 */
  riseY: number;
  /** X 向圆心角（起券点->顶心，弧度） */
  thetaMaxX: number;
  /** Y 向圆心角 */
  thetaMaxY: number;
  /** 券弧展开长（X 主控，m） */
  arcLengthX: number;
  /** 自动核定层数 */
  autoLayers: number;
  /** 实际使用层数 */
  layers: number;
  /** 每层沿弧步距（m） */
  layerPitch: number;
}

/** 完整排布模型 */
export interface LayoutModel {
  params: LayoutParams;
  profile: DomeProfile;
  /** 各层环的几何（层号 -> 环参数） */
  rings: RingGeometry[];
  domeBricks: DomeBrick[];
  walls: Record<WallId, WallLayout>;
  junctions: Record<WallId, JunctionReport>;
  /** 剖切结果（当前 cutY） */
  section: SectionResult;
  /** 统计 */
  stats: {
    domeBrickCount: number;
    wallBrickCount: number;
    totalBrickCount: number;
    layerCount: number;
    mortarTotalLengthM: number;
  };
  /** 计算说明（面板/导出标题用） */
  ruleNote: string;
}

export interface RingGeometry {
  layer: number;
  /** 沿主控弧距起券点的弧长 l（m） */
  arcDist: number;
  /** 主控角 theta */
  thetaX: number;
  thetaY: number;
  /** 环矩形半尺寸 */
  hx: number;
  hy: number;
  /** 环中心标高 z（主控 X 弧） */
  z: number;
  /** 该层沿环向的砖距模数（砖长+灰缝） */
  tangentPitch: number;
  /** 该层每边砖数（约） */
  bricksPerSide: Record<RingSide, number>;
}

export interface SectionResult {
  cutY: number;
  /** 设计券弧（X–Z）采样点（中脊主控弧） */
  designArcXZ: Array<[number, number]>;
  /** 切口位置在 Y 向对应的横向弧高（用于剖面辅助弧） */
  transverseArcAtCut: Array<[number, number]>;
  cutBricks: CutBrick[];
  /** 切口平面与各层环的交线提示 */
  cutTraces: Array<{ layer: number; x1: number; z1: number; x2: number; z2: number }>;
  /** 是否切在东/西壁交圈带 */
  atEastWall: boolean;
  atWestWall: boolean;
}

/** 场景绘图项（与渲染器无关的 2D 线图原语，坐标为视图设计坐标，y 向下） */
export type DrawItem =
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; color?: string; width?: number; dash?: number[]; opacity?: number; layer?: string }
  | { kind: 'polyline'; points: Array<[number, number]>; color?: string; width?: number; dash?: number[]; close?: boolean; fill?: string; opacity?: number; layer?: string }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; color?: string; width?: number; dash?: number[]; fill?: string; opacity?: number; layer?: string; rx?: number }
  | { kind: 'circle'; x: number; y: number; r: number; color?: string; width?: number; fill?: string; opacity?: number; layer?: string }
  | { kind: 'text'; x: number; y: number; text: string; size?: number; color?: string; anchor?: 'start' | 'middle' | 'end'; baseline?: 'top' | 'middle' | 'bottom'; weight?: number; rotate?: number; layer?: string }
  | { kind: 'marker'; x: number; y: number; r: number; color?: string; width?: number; shape?: 'dot' | 'square' | 'diamond' | 'triangle'; layer?: string };

export interface HitBrick {
  id: string;
  no: number;
  poly: Array<[number, number]>; // 视图设计坐标
  label: string;
}

export interface ViewScene {
  view: ViewId;
  items: DrawItem[];
  hits: HitBrick[];
  /** 设计坐标包围盒（含标注留边由 builder 控制） */
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  /** 推荐的初始缩放留边比例 */
  padding: number;
  title: string;
  subtitle: string;
  /** 平面视图中可拖动的切口手柄（视图设计坐标） */
  cutHandle?: { x: number; y: number; r: number };
  /** 场景内的状态徽标文本（HTML 覆盖层也会显示） */
  badges?: Array<{ x: number; y: number; text: string; tone: 'ok' | 'bad' | 'info' }>;
}
