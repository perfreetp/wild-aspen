// 几何工具：矢量轮廓生成（Pixi 渲染与 SVG 导出共用同一套数据）
import type { BodySpec, InstrumentSpec, NeckSpec, Vec } from './types';

export const v = (x: number, y: number): Vec => ({ x, y });
export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k });
export const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 单位向量 */
export function unit(a: Vec): Vec {
  const l = Math.hypot(a.x, a.y) || 1;
  return { x: a.x / l, y: a.y / l };
}

/** Catmull-Rom 采样：keys 为按 t 单调的控制点 [{t, w}]，返回 t∈[0,1] 的 w 值 */
function profileWidth(keys: { t: number; w: number }[], t: number): number {
  if (t <= keys[0].t) return keys[0].w;
  if (t >= keys[keys.length - 1].t) return keys[keys.length - 1].w;
  let i = 0;
  while (i < keys.length - 1 && t > keys[i + 1].t) i++;
  const p0 = keys[Math.max(0, i - 1)];
  const p1 = keys[i];
  const p2 = keys[i + 1];
  const p3 = keys[Math.min(keys.length - 1, i + 2)];
  const tt = (t - p1.t) / (p2.t - p1.t || 1);
  const t2 = tt * tt;
  const t3 = t2 * tt;
  return 0.5 * (
    2 * p1.w +
    (-p0.w + p2.w) * tt +
    (2 * p0.w - 5 * p1.w + 4 * p2.w - p3.w) * t2 +
    (-p0.w + 3 * p1.w - 3 * p2.w + p3.w) * t3
  );
}

function symmetricBody(
  body: BodySpec,
  keys: { t: number; w: number }[],
  samples = 56,
): Vec[] {
  const y0 = body.uStart;
  const y1 = body.uStart + body.length;
  const halfW = body.width / 2;
  const right: Vec[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const wf = Math.max(0.02, profileWidth(keys, t));
    right.push({ x: wf * halfW, y: lerp(y0, y1, t) });
  }
  // 闭合：右侧自上而下，左侧自下而上
  const left = right
    .slice()
    .reverse()
    .map((p) => ({ x: -p.x, y: p.y }));
  return [...right, ...left];
}

/** 共鸣箱轮廓（闭合多边形，世界 mm 坐标） */
export function bodyOutline(body: BodySpec): Vec[] {
  const yc = body.uStart + body.length / 2;
  const rx = body.width / 2;
  const ry = body.length / 2;
  switch (body.shape) {
    case 'hexagon': {
      // 扁上下边、左右出尖的六角琴筒面
      const pts: Vec[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i; // 0°,60°...
        pts.push({ x: rx * Math.cos(a), y: yc + ry * Math.sin(a) });
      }
      return pts;
    }
    case 'round': {
      const pts: Vec[] = [];
      const n = 72;
      for (let i = 0; i < n; i++) {
        const a = (Math.PI * 2 * i) / n;
        pts.push({ x: rx * Math.cos(a), y: yc + ry * Math.sin(a) });
      }
      return pts;
    }
    case 'pear':
      // 上窄下圆的梨形
      return symmetricBody(body, [
        { t: 0, w: 0.1 },
        { t: 0.12, w: 0.24 },
        { t: 0.35, w: 0.58 },
        { t: 0.6, w: 0.92 },
        { t: 0.8, w: 1.0 },
        { t: 0.92, w: 0.72 },
        { t: 1, w: 0.06 },
      ]);
    case 'guitar':
      // 带腰的吉他形（上 bout 小、腰内收、下 bout 大）
      return symmetricBody(body, [
        { t: 0, w: 0.55 },
        { t: 0.1, w: 0.74 },
        { t: 0.3, w: 0.82 },
        { t: 0.45, w: 0.62 },
        { t: 0.55, w: 0.6 },
        { t: 0.7, w: 0.86 },
        { t: 0.85, w: 1.0 },
        { t: 0.95, w: 0.92 },
        { t: 1, w: 0.55 },
      ]);
  }
}

/** 琴杆/琴颈主体（梯形四边形） */
export function neckOutline(neck: NeckSpec): Vec[] {
  return [
    { x: -neck.wTop / 2, y: neck.uTop },
    { x: neck.wTop / 2, y: neck.uTop },
    { x: neck.wBottom / 2, y: neck.uBottom },
    { x: -neck.wBottom / 2, y: neck.uBottom },
  ];
}

/** 琴头（琴杆顶端上方的梯形） */
export function headOutline(neck: NeckSpec): Vec[] {
  const yTop = neck.uTop - neck.headLength;
  return [
    { x: -neck.headWidth / 2, y: yTop },
    { x: neck.headWidth / 2, y: yTop },
    { x: neck.wTop / 2, y: neck.uTop },
    { x: -neck.wTop / 2, y: neck.uTop },
  ];
}

export interface StringLine {
  a: Vec;
  b: Vec;
}

/** 各弦在弦枕端与琴马端的端点连线（随两个定位点的轴与跨度计算） */
export function stringLines(spec: InstrumentSpec, nut: Vec, bridge: Vec): StringLine[] {
  const axis = unit(sub(bridge, nut));
  const perp: Vec = { x: -axis.y, y: axis.x };
  const n = spec.stringCount;
  const lines: StringLine[] = [];
  for (let i = 0; i < n; i++) {
    const f = n === 1 ? 0 : i / (n - 1) - 0.5;
    const a = add(nut, scale(perp, f * spec.nutStringSpan));
    const b = add(bridge, scale(perp, f * spec.bridgeStringSpan));
    lines.push({ a, b });
  }
  return lines;
}

/** 轮廓整体包围盒 */
export function boundsOf(polys: Vec[][]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const poly of polys) {
    for (const p of poly) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
  }
  return { minX, minY, maxX, maxY };
}

/** 把多边形转成 SVG path 字符串 */
export function polygonToSvgPath(poly: Vec[], close = true): string {
  if (poly.length === 0) return '';
  const cmds = poly.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`);
  if (close) cmds.push('Z');
  return cmds.join(' ');
}

/** 两点线段的中点 */
export const midpoint = (a: Vec, b: Vec): Vec => scale(add(a, b), 0.5);

/**
 * 音位标签的交替侧布局：按序号奇偶把标签分到弦轴两侧，
 * 缓解高标记数（如 24 品）时纵向标签互相重叠。
 * anchor 为文本相对定位点的水平锚点（Pixi anchor.x / SVG text-anchor 通用）。
 */
export function sideLabelPlacement(
  pos: Vec,
  perp: Vec,
  index: number,
  offset = 21,
): { x: number; y: number; anchor: 'start' | 'end' } {
  const side = index % 2 === 0 ? 1 : -1;
  return {
    x: pos.x + perp.x * offset * side,
    y: pos.y + perp.y * offset * side,
    anchor: side === 1 ? 'end' : 'start',
  };
}
