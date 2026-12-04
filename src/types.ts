/**
 * 全局类型定义与默认参数。
 * 单位约定：内部计算全部用米（m），界面标注换算为毫米（mm）。
 * 坐标系：x 轴沿墓道方向（东为正），y 轴横墓室方向，z 轴竖直向上，室内地坪 z = 0。
 */

/** 穹窿几何的输入参数（全部可在参数面板调整，改任一参数整顶重排） */
export interface VaultParams {
  /** 墓室沿墓道方向（x 向）净尺寸 m */
  roomLengthX: number;
  /** 墓室横向（y 向）净尺寸 m */
  roomWidthY: number;
  /** 穹窿球面半径 R m（由全站仪测点拟合的曲率确定） */
  radius: number;
  /** 起券高度：地坪到起券线（水平圆）的高度 m */
  springHeight: number;
  /** 砖长（券砖沿环向的名义长度） m */
  brickLength: number;
  /** 砖宽（券砖沿子午线/径向的宽度） m */
  brickWidth: number;
  /** 砖厚 m（环向水平砖层厚度，当前排布模型中用于标注） */
  brickThickness: number;
  /** 灰缝宽度（环向与径向统一取值） m */
  jointWidth: number;
  /** 灰缝走向整体偏转（错缝角，度）：每层相对下层旋转该角度 */
  twistAngle: number;
  /** 四壁砖缝相对起券线的初始相位偏移（度），用于交圈错缝对齐 */
  wallJointOffset: number;
  /** 剖切位置：垂直于 y 轴的平面 y = cutPosition（m），可拖动 */
  cutPosition: number;
  /** 显示编号 */
  showNumbers: boolean;
  /** 显示尺寸标注 */
  showDimensions: boolean;
  /** 显示灰缝走向（子午缝方向线） */
  showJointDirection: boolean;
  /** 交圈错缝报警阈值（mm，水平偏差超过该值标红） */
  mismatchToleranceMm: number;
}

/** 三维点 */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** 一层券砖（水平环）的几何信息 */
export interface BrickCourse {
  /** 层序号，自起券线向上 0 起 */
  index: number;
  /** 该层中心所在球面余纬角 α（弧度，自 +z 轴量起） */
  alpha: number;
  /** 该层中心水平半径 ρ = R sinα */
  rho: number;
  /** 该层中心标高 z = zc + R cosα */
  z: number;
  /** 该层外（下）边缘 α */
  alphaOuter: number;
  /** 该层内（上）边缘 α */
  alphaInner: number;
  /** 该层砖数 */
  brickCount: number;
  /** 单砖含缝的实际环向张角（弧度） */
  angularPitch: number;
  /** 该层第一块砖中缝的方位角（弧度） */
  startAngle: number;
  /** 本层券砖 */
  bricks: VaultBrick[];
}

/** 单块券砖 */
export interface VaultBrick {
  /** 全局编号（从 1 起，含层号编码） */
  id: number;
  /** 文本编号，形如 3-12（第 3 层第 12 块） */
  label: string;
  courseIndex: number;
  /** 环向序号 */
  ringIndex: number;
  /** 砖中心方位角 θ（弧度） */
  theta: number;
  /** 砖四个角点（外下、外上、内上、内下），均在球面上 */
  corners: Vec3[];
  /** 砖中心（球面点） */
  center: Vec3;
  /** 灰缝走向（子午面内）单位方向向量，用于切口对齐与显示 */
  jointDirection: Vec3;
}

/** 四壁之一 */
export type WallSide = 'north' | 'south' | 'east' | 'west';

/** 墙面单砖（平铺顺砌） */
export interface WallBrick {
  id: number;
  label: string;
  side: WallSide;
  /** 沿墙长度方向的序号 */
  column: number;
  /** 层序号（自地坪起） */
  row: number;
  /** 墙面二维坐标：u 沿墙长，v 沿高度（m），及实际宽高（含灰缝扣减） */
  u: number;
  v: number;
  w: number;
  h: number;
}

/** 交圈处一处错缝检查结果 */
export interface MismatchMark {
  side: WallSide;
  /** 沿墙长度方向的位置 m */
  u: number;
  /** 标高 m */
  z: number;
  /** 实测水平偏差 mm */
  deviationMm: number;
}

/** 完整排布模型 */
export interface VaultModel {
  params: VaultParams;
  /** 球面中心 z 坐标 */
  zCenter: number;
  /** 穹顶顶点标高（总高） */
  crownZ: number;
  /** 起券圆半径（取墓室较小净尺寸之半） */
  springRadius: number;
  /** 起券处余纬角 α0 */
  alpha0: number;
  /** 穹顶券砖层数（不含封顶） */
  courseCount: number;
  /** 四壁层数 */
  wallCourseCount: number;
  courses: BrickCourse[];
  walls: Record<WallSide, WallBrick[]>;
  /** 交圈错缝标记 */
  mismatches: MismatchMark[];
  /** 模型统计摘要 */
  stats: {
    totalVaultBricks: number;
    totalWallBricks: number;
  };
}

export const DEFAULT_PARAMS: VaultParams = {
  roomLengthX: 4.2,
  roomWidthY: 3.6,
  radius: 2.6,
  springHeight: 2.1,
  brickLength: 0.36,
  brickWidth: 0.18,
  brickThickness: 0.06,
  jointWidth: 0.01,
  twistAngle: 0,
  wallJointOffset: 0,
  cutPosition: 0,
  showNumbers: true,
  showDimensions: true,
  showJointDirection: true,
  mismatchToleranceMm: 15
};

export const MM_PER_M = 1000;
export const DEG = Math.PI / 180;
