import type { BrickCourse, VaultBrick, VaultModel, Vec3 } from './types';
import { angleInRange, normalizeAngle, normalize, v3 } from './geometry';
import { brickIntersectsCut } from './vault';

/** 切面内被截断的一块砖 */
export interface CutBrick {
  brick: VaultBrick;
  course: BrickCourse;
  /** 切面多边形（x-z 平面点，已按绕序排列） */
  polygon: Vec3[];
  /** 灰缝走向在切面（x-z）内的投影单位向量 */
  jointDirXZ: Vec3;
  /** 砖中心在切面的投影点 */
  anchor: Vec3;
}

/** 穹顶剖切轮廓（左右两支 + 顶点） */
export interface SectionOutline {
  /** 左支 x≤0，自顶点到起券端 */
  left: Vec3[];
  /** 右支 x≥0，自顶点到起券端 */
  right: Vec3[];
  /** 起券端 x 坐标（±） */
  springX: number;
  /** 轮廓顶点（x=0） */
  crown: Vec3;
  /** 切面圆半径 sqrt(R² − cutY²) */
  sectionRadius: number;
}

const EPS = 1e-9; // 点去重容差（米）
const ON_PLANE = 1e-5; // 角点视为落在切面上的容差（米）
const SUBDIV = 6; // 砖球面面片每边细分段数

/** 线性插值两点 */
function lerp3(a: Vec3, b: Vec3, t: number): Vec3 {
  return v3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
}

/** 线段与切面 y=cutY 的交点（跨面时返回） */
function segmentPlane(a: Vec3, b: Vec3, cutY: number): Vec3 | null {
  const da = a.y - cutY;
  const db = b.y - cutY;
  if (Math.abs(da) <= ON_PLANE) return a;
  if (Math.abs(db) <= ON_PLANE) return b;
  if (Math.sign(da) === Math.sign(db)) return null;
  const t = da / (da - db);
  return lerp3(a, b, t);
}

/**
 * 砖球面面片与切面 y=cutY 的交线点集。
 * 对 (α,θ) 参数域做 SUBDIV×SUBDIV 细分，逐网格边求与切面的交点；
 * 小块券砖弧长约 0.2–0.4m，细分误差远小于 1mm，满足线图底图精度。
 * 再用四条弧边的解析交点补点，保证落在砖边界上。
 */
function patchIntersections(
  model: VaultModel,
  brick: VaultBrick,
  course: BrickCourse,
  cutY: number
): Vec3[] {
  const R = model.params.radius;
  const zc = model.zCenter;
  const pts: Vec3[] = [];
  const push = (p: Vec3 | null) => {
    if (!p) return;
    if (pts.every((q) => Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) > EPS)) pts.push(p);
  };
  const sphere = (alpha: number, theta: number): Vec3 => {
    const s = Math.sin(alpha);
    return v3(R * s * Math.cos(theta), R * s * Math.sin(theta), zc + R * Math.cos(alpha));
  };

  const thetaStart = normalizeAngle(course.startAngle + brick.ringIndex * course.angularPitch);
  const { alphaOuter, alphaInner } = course;
  const alphaLo = Math.min(alphaOuter, alphaInner);
  const alphaHi = Math.max(alphaOuter, alphaInner);

  // 细分网格点
  const grid: Vec3[][] = [];
  for (let i = 0; i <= SUBDIV; i++) {
    const alpha = alphaHi - ((alphaHi - alphaLo) * i) / SUBDIV;
    const row: Vec3[] = [];
    for (let j = 0; j <= SUBDIV; j++) {
      const theta = thetaStart + (course.angularPitch * j) / SUBDIV;
      row.push(sphere(alpha, theta));
    }
    grid.push(row);
  }
  // 网格横边与纵边求交
  for (let i = 0; i <= SUBDIV; i++) {
    for (let j = 0; j <= SUBDIV; j++) {
      if (j < SUBDIV) push(segmentPlane(grid[i][j], grid[i][j + 1], cutY));
      if (i < SUBDIV) push(segmentPlane(grid[i][j], grid[i + 1][j], cutY));
    }
  }

  // 弧边解析补点：两条环边（α 固定）sinθ = k
  for (const alpha of [alphaOuter, alphaInner]) {
    const sinAlpha = Math.sin(alpha);
    if (sinAlpha < ON_PLANE) continue;
    const k = cutY / (R * sinAlpha);
    if (k > 1 || k < -1) continue;
    const tBase = Math.asin(Math.max(-1, Math.min(1, k)));
    for (const theta of [tBase, Math.PI - tBase]) {
      if (angleInRange(theta, thetaStart, course.angularPitch)) push(sphere(alpha, theta));
    }
  }
  return pts;
}

/** 按绕质心的极角排序切面点 */
function orderPolygon(points: Vec3[]): Vec3[] {
  if (points.length <= 2) return points;
  const cx = points.reduce((s, p) => s + p.x, 0) / points.length;
  const cz = points.reduce((s, p) => s + p.z, 0) / points.length;
  return [...points].sort(
    (a, b) => Math.atan2(a.z - cz, a.x - cx) - Math.atan2(b.z - cz, b.x - cx)
  );
}

/**
 * 把内表面交线点沿径向（背离球心）偏移砖厚，得到券砖【外表面】交线。
 * 券砖是半径 R（内）到 R+t（外）的球壳，故剖面为有厚度的实心砖带。
 */
function offsetRadially(points: Vec3[], zCenter: number, thickness: number): Vec3[] {
  return points.map((p) => {
    const dx = p.x;
    const dz = p.z - zCenter;
    const len = Math.hypot(dx, dz) || 1;
    const k = (len + thickness) / len;
    return v3(p.x * k, p.y, zCenter + dz * k);
  });
}

/**
 * 由内表面交线构造实心剖面多边形：内圈与外圈（反向）首尾相接成闭合环。
 */
function solidPolygon(inner: Vec3[], outer: Vec3[]): Vec3[] {
  const ring: Vec3[] = [];
  // 内圈按顺序
  for (const p of inner) ring.push(p);
  // 外圈逆序，保证绕向一致、环闭合
  for (let i = outer.length - 1; i >= 0; i--) ring.push(outer[i]);
  return ring;
}

/** 灰缝走向（子午方向）投影到切面 x-z */
function projectJointDirXZ(brick: VaultBrick): Vec3 {
  const d = brick.jointDirection;
  return normalize(v3(d.x, 0, d.z));
}

/** 生成剖切模型：切面 y = cutY 上的截断砖与穹顶轮廓 */
export function buildSection(model: VaultModel, cutY: number): { cuts: CutBrick[]; outline: SectionOutline | null } {
  const R = model.params.radius;
  const zc = model.zCenter;
  const cuts: CutBrick[] = [];

  for (const course of model.courses) {
    for (const brick of course.bricks) {
      if (!brickIntersectsCut(brick, cutY)) continue;
      const innerPts = patchIntersections(model, brick, course, cutY);
      if (innerPts.length < 2) continue; // 相切或仅点接触，不形成切面
      // 内表面交线排序后，径向外扩砖厚，两圈合成有厚度的实心剖面
      const inner = orderPolygon(innerPts);
      const outer = offsetRadially(inner, zc, model.params.brickThickness);
      const polygon = solidPolygon(inner, outer);
      cuts.push({
        brick,
        course,
        polygon,
        jointDirXZ: projectJointDirXZ(brick),
        anchor: v3(
          polygon.reduce((s, p) => s + p.x, 0) / polygon.length,
          cutY,
          polygon.reduce((s, p) => s + p.z, 0) / polygon.length
        )
      });
    }
  }

  // 穹顶与切面的交线圆：x² + (z−zc)² = R² − cutY²
  const r2 = R * R - cutY * cutY;
  let outline: SectionOutline | null = null;
  if (r2 > 0) {
    const rSec = Math.sqrt(r2);
    const alphaMin = Math.asin(Math.min(1, Math.abs(cutY) / R));
    const alphaMax = model.alpha0;
    const N = 48;
    const left: Vec3[] = [];
    const right: Vec3[] = [];
    // 自顶点（alphaMin）向起券端（alphaMax）逐点，left/right 均为冠→起券顺序
    for (let i = 0; i <= N; i++) {
      const alpha = alphaMin + ((alphaMax - alphaMin) * i) / N;
      const x = Math.sqrt(Math.max(0, R * R * Math.sin(alpha) ** 2 - cutY * cutY));
      const z = zc + R * Math.cos(alpha);
      right.push(v3(x, cutY, z));
      left.push(v3(-x, cutY, z));
    }
    const crown = v3(0, cutY, zc + R * Math.cos(alphaMin));
    outline = {
      left,
      right,
      springX: Math.sqrt(Math.max(0, model.springRadius ** 2 - cutY * cutY)),
      crown,
      sectionRadius: rSec
    };
  }

  return { cuts, outline };
}

/** 合法剖切范围：y ∈ [−ρ0, ρ0]（起券圆内） */
export function cutRange(model: VaultModel): { min: number; max: number } {
  return { min: -model.springRadius, max: model.springRadius };
}

/** 切面方位标签（用于视图标题），0 为正中，正为北偏 */
export function cutLabel(cutY: number): string {
  if (Math.abs(cutY) < 0.02) return '正中剖切';
  return `${Math.abs(cutY * 1000).toFixed(0)} mm ${cutY > 0 ? '北' : '南'}偏剖切`;
}
