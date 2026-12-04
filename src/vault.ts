import type {
  BrickCourse,
  MismatchMark,
  VaultBrick,
  VaultModel,
  VaultParams,
  Vec3,
  WallBrick,
  WallSide
} from './types';
import { DEG, MM_PER_M } from './types';
import { angleInRange, normalizeAngle, spherePoint, v3 } from './geometry';

/**
 * 穹窿顶券砖排布生成器。
 *
 * 几何模型：穹顶内表面为半径 R 的球面，球心在起券圆中心正上方
 * zc = springHeight + sqrt(R² - ρ0²)，起券圆半径 ρ0 取墓室较小净尺寸之半。
 * 券砖按余纬角 α 分层（每层水平环），每层沿方位角 θ 环砌；
 * 相邻层按 twistAngle 错缝，砖缝沿子午线走向。
 */

/** 起券圆取较小净尺寸之半，保证整圈落在墓室内 */
export function springRadiusOf(p: VaultParams): number {
  return Math.min(p.roomLengthX, p.roomWidthY) / 2;
}

export function alpha0Of(p: VaultParams): number {
  const r0 = springRadiusOf(p);
  return Math.asin(Math.min(0.999999, r0 / p.radius));
}

/**
 * 球心在起券圆中心下方：球面帽 α∈[0,α0] 坐落在起券线之上，
 * 起券处 z(α0) = zc + R·cosα0 = springHeight。
 */
export function zCenterOf(p: VaultParams): number {
  return p.springHeight - Math.sqrt(Math.max(0, p.radius ** 2 - springRadiusOf(p) ** 2));
}

/**
 * 按砖宽（含灰缝）确定券砖层数。
 * 球面帽自 α0（起券）到 0（顶点），每层占弧长 brickWidth + jointWidth；
 * 顶端剩余不足一层时收作封顶（模型中以最后一层收分，砖数递减至最少 4 块）。
 */
export function courseCountOf(p: VaultParams): number {
  const pitch = p.brickWidth + p.jointWidth;
  return Math.max(1, Math.floor(alpha0Of(p) / (pitch / p.radius)));
}

/** 四壁层数：地坪到起券线，按砖宽立砌/顺砌的行高（砖宽+灰缝） */
export function wallCourseCountOf(p: VaultParams): number {
  const rowH = p.brickWidth + p.jointWidth;
  return Math.max(1, Math.round(p.springHeight / rowH));
}

/** 第 i 层中心余纬角与上下边缘角：自起券 α0 向顶点 0 递减 */
function courseAngles(p: VaultParams, i: number): { alpha: number; alphaOuter: number; alphaInner: number } {
  const pitch = (p.brickWidth + p.jointWidth) / p.radius;
  // alphaOuter 为靠起券侧（α 较大）边缘，alphaInner 为靠顶点侧边缘
  const alphaOuter = Math.max(0, alpha0Of(p) - i * pitch);
  const alphaInner = Math.max(0, alphaOuter - pitch);
  return { alpha: (alphaOuter + alphaInner) / 2, alphaOuter, alphaInner };
}

/** 一层的砖数：按该层中径周长 / (砖长+灰缝) 取整 */
function brickCountAt(p: VaultParams, alpha: number): number {
  const circumference = 2 * Math.PI * p.radius * Math.sin(alpha);
  return Math.max(4, Math.round(circumference / (p.brickLength + p.jointWidth)));
}

/** 砖四角：(αOuter/αInner) × (θStart/θEnd) 的球面四点 */
function brickCorners(
  p: VaultParams,
  zc: number,
  alphaOuter: number,
  alphaInner: number,
  thetaStart: number,
  thetaEnd: number
): Vec3[] {
  return [
    spherePoint(p.radius, alphaOuter, thetaStart, zc),
    spherePoint(p.radius, alphaOuter, thetaEnd, zc),
    spherePoint(p.radius, alphaInner, thetaEnd, zc),
    spherePoint(p.radius, alphaInner, thetaStart, zc)
  ];
}

/** 灰缝走向：沿子午线指向顶点（α 减小方向）的单位向量 */
function jointDirectionOf(alpha: number, theta: number): Vec3 {
  // d/dα spherePoint 方向（取负即指向顶点）
  const d = v3(Math.cos(alpha) * Math.cos(theta), Math.cos(alpha) * Math.sin(theta), -Math.sin(alpha));
  const len = Math.hypot(d.x, d.y, d.z) || 1;
  return v3(-d.x / len, -d.y / len, -d.z / len);
}

function buildCourses(p: VaultParams, zc: number): BrickCourse[] {
  const count = courseCountOf(p);
  const courses: BrickCourse[] = [];
  let globalId = 1;

  for (let i = 0; i < count; i++) {
    const { alpha, alphaOuter, alphaInner } = courseAngles(p, i);
    const brickCount = brickCountAt(p, alpha);
    const angularPitch = (Math.PI * 2) / brickCount;
    // 错缝：每层相对下层旋转 twistAngle，奇数层再补半砖使竖缝错开
    const startAngle = normalizeAngle(
      i * p.twistAngle * DEG + (i % 2 === 1 ? angularPitch / 2 : 0)
    );

    const bricks: VaultBrick[] = [];
    for (let j = 0; j < brickCount; j++) {
      const thetaStart = normalizeAngle(startAngle + j * angularPitch);
      const thetaEnd = normalizeAngle(thetaStart + angularPitch);
      const theta = normalizeAngle(startAngle + (j + 0.5) * angularPitch);
      const corners = brickCorners(p, zc, alphaOuter, alphaInner, thetaStart, thetaEnd);
      const center = spherePoint(p.radius, alpha, theta, zc);
      bricks.push({
        id: globalId++,
        label: `${i + 1}-${j + 1}`,
        courseIndex: i,
        ringIndex: j,
        theta,
        corners,
        center,
        jointDirection: jointDirectionOf(alpha, theta)
      });
    }

    courses.push({
      index: i,
      alpha,
      rho: p.radius * Math.sin(alpha),
      z: zc + p.radius * Math.cos(alpha),
      alphaOuter,
      alphaInner,
      brickCount,
      angularPitch,
      startAngle,
      bricks
    });
  }
  return courses;
}

/** 每面墙的方位定义 */
const WALL_SIDES: { side: WallSide; theta: number }[] = [
  { side: 'east', theta: 0 },
  { side: 'north', theta: Math.PI / 2 },
  { side: 'west', theta: Math.PI },
  { side: 'south', theta: (Math.PI * 3) / 2 }
];

/**
 * 计算某面墙起券线处、穹窿最下一层子午缝落在此墙上的弦坐标（相对墙中心）。
 * 这是交圈层必须对齐的目标缝位。
 */
export function vaultJointChords(p: VaultParams, first: BrickCourse, side: WallSide): number[] {
  const r0 = springRadiusOf(p);
  const def = WALL_SIDES.find((s) => s.side === side)!;
  const length = side === 'north' || side === 'south' ? p.roomLengthX : p.roomWidthY;
  const chords: number[] = [];
  for (let j = 0; j <= first.brickCount; j++) {
    const tj = normalizeAngle(first.startAngle + j * first.angularPitch);
    const delta = normalizeAngle(tj - def.theta + Math.PI) - Math.PI;
    if (Math.abs(delta) > Math.PI / 2) continue;
    const chord = r0 * Math.sin(delta);
    if (Math.abs(chord) <= length / 2 + 1e-9) chords.push(chord);
  }
  return chords.sort((a, b) => a - b);
}

/**
 * 四壁砌筑：每面墙从地坪到起券线顺砌，跑砖错缝（奇数行半砖起头）。
 * 最顶一皮为「交圈层」，竖缝对齐穹窿子午缝的弦坐标，保证与券底接茬；
 * 以下各皮按常规砖长顺砌。u 沿墙长，v 沿高度。
 */
function buildWalls(p: VaultParams, courses: BrickCourse[]): Record<WallSide, WallBrick[]> {
  const sides: WallSide[] = ['north', 'south', 'east', 'west'];
  const rows = wallCourseCountOf(p);
  const rowH = p.springHeight / rows;
  const result = {} as Record<WallSide, WallBrick[]>;
  let id = 1;
  const first = courses[0];

  for (const side of sides) {
    const wallLength = side === 'north' || side === 'south' ? p.roomLengthX : p.roomWidthY;
    const bricks: WallBrick[] = [];

    // 交圈层目标缝位（弦坐标相对墙中心）→ 墙局部 u（自墙一端起）
    const targetChords = first ? vaultJointChords(p, first, side) : [];
    const topBounds = targetChords.map((c) => c + wallLength / 2);

    for (let r = 0; r < rows; r++) {
      const isTop = r === rows - 1;
      if (isTop && topBounds.length >= 2) {
        // 交圈层：按穹窿缝位切分
        for (let c = 0; c < topBounds.length - 1; c++) {
          const u0 = topBounds[c];
          const u1 = topBounds[c + 1];
          bricks.push({
            id: id++,
            label: `${side[0].toUpperCase()}${r + 1}-${c + 1}`,
            side,
            column: c,
            row: r,
            u: u0,
            v: r * rowH,
            w: Math.max(0, u1 - u0 - p.jointWidth),
            h: rowH - p.jointWidth
          });
        }
      } else {
        // 常规顺砌皮
        const cols = Math.max(2, Math.round(wallLength / (p.brickLength + p.jointWidth)));
        const colW = wallLength / cols;
        const offset = r % 2 === 1 ? colW / 2 : 0; // 跑砖错缝
        for (let c = -1; c <= cols; c++) {
          const u = c * colW + offset;
          if (u < -1e-9 || u + colW > wallLength + 1e-9) continue;
          bricks.push({
            id: id++,
            label: `${side[0].toUpperCase()}${r + 1}-${c + 2}`,
            side,
            column: c,
            row: r,
            u,
            v: r * rowH,
            w: colW - p.jointWidth,
            h: rowH - p.jointWidth
          });
        }
      }
    }
    result[side] = bricks;
  }
  return result;
}

/**
 * 交圈检查：在每面墙的起券线（z = springHeight）处，
 * 比较墙顶交圈层竖缝与穹窿最下一层子午缝的弦坐标。
 * 交圈层默认按券缝切分（偏差≈0）；wallJointOffset 作为人工补偿（弧度→弧长）
 * 整体平移墙缝，平移后偏差超过容差即标记，便于演练「调灰缝补错缝」。
 */
function checkMismatches(p: VaultParams, courses: BrickCourse[]): MismatchMark[] {
  if (courses.length === 0) return [];
  const marks: MismatchMark[] = [];
  const first = courses[0];
  const r0 = springRadiusOf(p);
  const tol = p.mismatchToleranceMm / MM_PER_M;
  const shift = p.wallJointOffset * DEG * r0; // 补偿位移（米）

  const allSides: WallSide[] = ['north', 'south', 'east', 'west'];
  for (const side of allSides) {
    const length = side === 'north' || side === 'south' ? p.roomLengthX : p.roomWidthY;
    // 券缝弦坐标（相对墙中心），即交圈层应对齐的目标
    const target = vaultJointChords(p, first, side);
    // 墙顶缝实际位置 = 目标 + 人工补偿
    const reported = new Set<number>();
    for (const chord of target) {
      const actual = chord + shift;
      if (Math.abs(actual) > length / 2 + 1e-9) continue;
      const deviation = Math.abs(shift);
      if (deviation > tol) {
        const key = Math.round(actual * 1e4);
        if (reported.has(key)) continue;
        reported.add(key);
        marks.push({
          side,
          u: actual + length / 2,
          z: p.springHeight,
          deviationMm: Math.round(deviation * MM_PER_M)
        });
      }
    }
  }
  return marks;
}

/** 主入口：由参数生成完整排布模型（纯函数，参数变即整顶重排） */
export function buildVaultModel(params: VaultParams): VaultModel {
  // 参数兜底，避免极端输入产生 NaN
  const p: VaultParams = {
    ...params,
    radius: Math.max(0.1, params.radius),
    brickLength: Math.max(0.05, params.brickLength),
    brickWidth: Math.max(0.05, params.brickWidth),
    jointWidth: Math.max(0, params.jointWidth)
  };

  const springRadius = springRadiusOf(p);
  const alpha0 = alpha0Of(p);
  const zCenter = zCenterOf(p);
  const crownZ = zCenter + p.radius;
  const courses = buildCourses(p, zCenter);
  const walls = buildWalls(p, courses);
  const mismatches = checkMismatches(p, courses);

  const totalVaultBricks = courses.reduce((sum, c) => sum + c.brickCount, 0);
  const totalWallBricks = Object.values(walls).reduce((sum, arr) => sum + arr.length, 0);

  return {
    params: p,
    zCenter,
    crownZ,
    springRadius,
    alpha0,
    courseCount: courses.length,
    wallCourseCount: wallCourseCountOf(p),
    courses,
    walls,
    mismatches,
    stats: { totalVaultBricks, totalWallBricks }
  };
}

/** 判断某块砖是否与剖切平面 y = cutY 相交（角点跨平面或贴平面） */
export function brickIntersectsCut(brick: VaultBrick, cutY: number): boolean {
  const ys = brick.corners.map((c) => c.y);
  return Math.min(...ys) <= cutY + 1e-9 && Math.max(...ys) >= cutY - 1e-9;
}

/** 判断砖中心在剖切平面哪一侧：true 表示 y > cutY（保留侧可由视图决定） */
export function brickCenterSide(brick: VaultBrick, cutY: number): number {
  return Math.sign(brick.center.y - cutY);
}

/** 取砖的环向方位角区间（中点、半宽），供剖切视图使用 */
export function brickThetaRange(brick: VaultBrick, course: BrickCourse): { mid: number; half: number } {
  return { mid: brick.theta, half: course.angularPitch / 2 };
}

/** 工具：判断方位角是否在某砖环向范围内 */
export function thetaWithinBrick(theta: number, brick: VaultBrick, course: BrickCourse): boolean {
  const start = normalizeAngle(course.startAngle + brick.ringIndex * course.angularPitch);
  return angleInRange(theta, start, course.angularPitch);
}
