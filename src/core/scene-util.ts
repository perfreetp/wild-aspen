/**
 * 场景构建共用工具：配色、DrawItem 构造、包围盒、尺寸标注。
 * 所有场景坐标为“视图设计坐标”（米，y 向下），Pixi 与 SVG 导出共用同一套 items。
 */
import type { DrawItem, ViewScene, LayoutModel, JunctionReport } from './types';

export const INK = '#26303f';
export const INK_SOFT = '#475569';
export const MORTAR = '#8a7355';
export const BRICK_STROKE = '#7a5a34';
export const BRICK_FILL_A = '#ecd9b8';
export const BRICK_FILL_B = '#e3c99f';
export const BRICK_FILL_C = '#d9bd8c';
export const WALL_STROKE = '#334155';
export const WALL_FILL = '#dde6ee';
export const WALL_FILL_TOP = '#f3d9a4';
export const CUT_RED = '#dc2626';
export const JOINT_AMBER = '#d97706';
export const OK_GREEN = '#15803d';
export const BAD_RED = '#dc2626';
export const DIM_BLUE = '#1d4ed8';
export const AXIS_GRAY = '#94a3b8';
export const ARC_TEAL = '#0f766e';
export const PAPER = '#f8f5ec';

export function layerFill(k: number): string {
  return k % 3 === 0 ? BRICK_FILL_A : k % 3 === 1 ? BRICK_FILL_B : BRICK_FILL_C;
}

export function line(
  items: DrawItem[],
  x1: number, y1: number, x2: number, y2: number,
  opt: Partial<Extract<DrawItem, { kind: 'line' }>> = {},
): void {
  items.push({ kind: 'line', x1, y1, x2, y2, color: INK, width: 0.006, ...opt });
}

export function poly(
  items: DrawItem[],
  points: Array<[number, number]>,
  opt: Partial<Extract<DrawItem, { kind: 'polyline' }>> = {},
): void {
  items.push({ kind: 'polyline', points, color: INK, width: 0.006, ...opt });
}

export function rect(
  items: DrawItem[],
  x: number, y: number, w: number, h: number,
  opt: Partial<Extract<DrawItem, { kind: 'rect' }>> = {},
): void {
  items.push({ kind: 'rect', x, y, w, h, color: INK, width: 0.006, ...opt });
}

export function circle(
  items: DrawItem[],
  x: number, y: number, r: number,
  opt: Partial<Extract<DrawItem, { kind: 'circle' }>> = {},
): void {
  items.push({ kind: 'circle', x, y, r, color: INK, width: 0.006, ...opt });
}

export function text(
  items: DrawItem[],
  x: number, y: number, t: string,
  opt: Partial<Extract<DrawItem, { kind: 'text' }>> = {},
): void {
  items.push({ kind: 'text', x, y, text: t, size: 0.12, color: INK, anchor: 'middle', baseline: 'middle', ...opt });
}

export function marker(
  items: DrawItem[],
  x: number, y: number, r: number,
  opt: Partial<Extract<DrawItem, { kind: 'marker' }>> = {},
): void {
  items.push({ kind: 'marker', x, y, r, color: JOINT_AMBER, shape: 'diamond', ...opt });
}

/** 箭头（尺寸线端部） */
function arrowHead(items: DrawItem[], x: number, y: number, ang: number, color: string, size = 0.09): void {
  const a1 = ang + Math.PI * 0.82;
  const a2 = ang - Math.PI * 0.82;
  line(items, x, y, x + Math.cos(a1) * size, y + Math.sin(a1) * size, { color, width: 0.008 });
  line(items, x, y, x + Math.cos(a2) * size, y + Math.sin(a2) * size, { color, width: 0.008 });
}

/**
 * 尺寸标注：测量点 p1->p2（设计坐标），尺寸线沿法向偏移 off（米，y 向下坐标系中的有符号法向）。
 * 自动画延伸线、尺寸线、两端箭头与居中文字。
 */
export function dimension(
  items: DrawItem[],
  p1: [number, number],
  p2: [number, number],
  off: number,
  label: string,
  opt: { color?: string; textSize?: number; ext?: number } = {},
): void {
  const color = opt.color ?? DIM_BLUE;
  const dx = p2[0] - p1[0];
  const dy = p2[1] - p1[1];
  const len = Math.hypot(dx, dy) || 1;
  // 法向（y 向下坐标中，(-dy, dx)/len 为左侧法向）
  const nx = -dy / len;
  const ny = dx / len;
  const q1: [number, number] = [p1[0] + nx * off, p1[1] + ny * off];
  const q2: [number, number] = [p2[0] + nx * off, p2[1] + ny * off];
  const ext = opt.ext ?? 0.12;
  // 延伸线
  line(items, p1[0] + nx * Math.sign(off || 1) * 0.03, p1[1] + ny * Math.sign(off || 1) * 0.03,
    q1[0] + nx * Math.sign(off) * ext, q1[1] + ny * Math.sign(off) * ext, { color, width: 0.004, opacity: 0.7 });
  line(items, p2[0] + nx * Math.sign(off || 1) * 0.03, p2[1] + ny * Math.sign(off || 1) * 0.03,
    q2[0] + nx * Math.sign(off) * ext, q2[1] + ny * Math.sign(off) * ext, { color, width: 0.004, opacity: 0.7 });
  // 尺寸线
  line(items, q1[0], q1[1], q2[0], q2[1], { color, width: 0.007 });
  const ang = Math.atan2(q2[1] - q1[1], q2[0] - q1[0]);
  arrowHead(items, q1[0], q1[1], ang + Math.PI, color);
  arrowHead(items, q2[0], q2[1], ang, color);
  // 文字（沿尺寸线方向，水平放置以保证可读；小角度时旋转）
  const mx = (q1[0] + q2[0]) / 2;
  const my = (q1[1] + q2[1]) / 2;
  let rot = (ang * 180) / Math.PI;
  if (rot > 90) rot -= 180;
  if (rot < -90) rot += 180;
  if (Math.abs(rot) > 70) rot = 0;
  text(items, mx, my - 0.02, label, {
    size: opt.textSize ?? 0.13,
    color,
    weight: 600,
    rotate: rot,
  });
}

/** 计算 items 包围盒（文本按字数估算） */
export function boundsOf(items: DrawItem[]): ViewScene['bounds'] {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const eat = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };
  for (const it of items) {
    switch (it.kind) {
      case 'line':
        eat(it.x1, it.y1); eat(it.x2, it.y2); break;
      case 'polyline':
        it.points.forEach(([x, y]) => eat(x, y)); break;
      case 'rect':
        eat(it.x, it.y); eat(it.x + it.w, it.y + it.h); break;
      case 'circle':
      case 'marker':
        eat(it.x - it.r, it.y - it.r); eat(it.x + it.r, it.y + it.r); break;
      case 'text': {
        const w = it.text.length * (it.size ?? 0.12) * 0.62;
        const h = (it.size ?? 0.12) * 1.2;
        const ax = it.anchor === 'start' ? 0 : it.anchor === 'end' ? -w : -w / 2;
        const ay = it.baseline === 'top' ? 0 : it.baseline === 'bottom' ? -h : -h / 2;
        eat(it.x + ax, it.y + ay);
        eat(it.x + ax + w, it.y + ay + h);
        break;
      }
    }
  }
  if (!isFinite(minX)) return { minX: -1, minY: -1, maxX: 1, maxY: 1 };
  return { minX, minY, maxX, maxY };
}

export function makeScene(
  view: ViewScene['view'],
  title: string,
  subtitle: string,
  items: DrawItem[],
  hits: ViewScene['hits'],
  extra?: Partial<ViewScene>,
): ViewScene {
  return {
    view, title, subtitle, items, hits,
    bounds: boundsOf(items),
    padding: 0.05,
    ...extra,
  };
}

/** 状态徽标文案 */
export function junctionBadge(model: LayoutModel, wallId: keyof LayoutModel['junctions']): { text: string; tone: 'ok' | 'bad' | 'info' } {
  const j = model.junctions[wallId];
  return j.aligned
    ? { text: `${j.name}交圈 对缝合格 Δ${j.maxDeviationMm}mm`, tone: 'ok' }
    : { text: `${j.name}交圈 错缝偏差 ${j.maxDeviationMm}mm`, tone: 'bad' };
}

/**
 * 求交圈详图中“最严重的一组相邻缝配对”：
 * 对每条墙顶缝取最近的穹窿底圈缝，再取偏差最大的一组（与报告 maxDeviationMm 同口径）。
 */
export function worstJunctionPair(j: JunctionReport): { wj: number; dj: number; dev: number } {
  let best = { wj: j.wallJointUs[0] ?? 0, dj: j.domeJointUs[0] ?? 0, dev: -1 };
  for (const wj of j.wallJointUs) {
    let nearest = j.domeJointUs[0] ?? wj;
    let bd = Infinity;
    for (const dj of j.domeJointUs) {
      const d = Math.abs(wj - dj);
      if (d < bd) { bd = d; nearest = dj; }
    }
    if (bd > best.dev) best = { wj, dj: nearest, dev: bd };
  }
  return best;
}
