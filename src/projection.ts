import type { Vec3 } from './types';

/** 二维点 */
export interface P2 {
  x: number;
  y: number;
}

/** 世界坐标（米）→ 屏幕像素的变换，含统一缩放与平移，y 轴翻转 */
export class Transform {
  scale: number;
  ox: number;
  oy: number;

  constructor(scale = 100, ox = 0, oy = 0) {
    this.scale = scale;
    this.ox = ox;
    this.oy = oy;
  }

  to(wx: number, wz: number): P2 {
    return { x: this.ox + wx * this.scale, y: this.oy - wz * this.scale };
  }

  toScreenZ(wx: number, wz: number): P2 {
    return this.to(wx, wz);
  }

  /** 屏幕 → 世界（用于拖动切口反算），返回平面坐标 (x, yWorld) */
  toWorld(sx: number, sy: number): P2 {
    return { x: (sx - this.ox) / this.scale, y: -(sy - this.oy) / this.scale };
  }

  worldLen(w: number): number {
    return w * this.scale;
  }
}

/** 平面图投影：取 (x, y)，屏幕 y 向下对应世界 y 减小（上北下南） */
export function projectPlan(p: Vec3): P2 {
  return { x: p.x, y: -p.y };
}

/** 正立面（沿墓道 x 向看，y-z 面）投影：取 (y, z) */
export function projectElevation(p: Vec3): P2 {
  return { x: p.y, y: p.z };
}

/** 剖面（切面 x-z）投影：取 (x, z) */
export function projectSection(p: Vec3): P2 {
  return { x: p.x, y: p.z };
}

/** 计算包围盒，用于视图自适应缩放 */
export function boundsOf(points: P2[]): { minX: number; maxX: number; minY: number; maxY: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, maxX, minY, maxY };
}
