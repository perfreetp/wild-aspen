import type { Vec3 } from './types';

export const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

export const add = (a: Vec3, b: Vec3): Vec3 => v3(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a: Vec3, b: Vec3): Vec3 => v3(a.x - b.x, a.y - b.y, a.z - b.z);
export const scale = (a: Vec3, k: number): Vec3 => v3(a.x * k, a.y * k, a.z * k);

export function normalize(a: Vec3): Vec3 {
  const len = Math.hypot(a.x, a.y, a.z);
  return len < 1e-12 ? v3(0, 0, 0) : scale(a, 1 / len);
}

/** 球面坐标 → 直角坐标。α 余纬角（自 +z 轴），θ 方位角（自 +x 轴） */
export function spherePoint(radius: number, alpha: number, theta: number, zCenter: number): Vec3 {
  const s = Math.sin(alpha);
  return v3(
    radius * s * Math.cos(theta),
    radius * s * Math.sin(theta),
    zCenter + radius * Math.cos(alpha)
  );
}

/** 归一化角度到 [0, 2π) */
export function normalizeAngle(a: number): number {
  const twoPi = Math.PI * 2;
  return ((a % twoPi) + twoPi) % twoPi;
}

/**
 * 判断 θ 是否落在环向砖区间 [start, start+width] 内（width≤2π，处理回绕）。
 * 把起点展开到 0 附近：θ 相对 start 归一化到 [0,2π) 后与 width 比较。
 */
export function angleInRange(theta: number, start: number, width: number): boolean {
  const delta = normalizeAngle(theta - start);
  return delta <= width + 1e-12;
}

/** 两点在 x-z 平面的距离 */
export function distXZ(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** 多边形面积（x-z 平面，Shoelace），带符号 */
export function polygonAreaXZ(points: Vec3[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.z - b.x * a.z;
  }
  return area / 2;
}

/** 线性插值 */
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
