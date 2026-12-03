import type { Rect, Shot } from '../types';

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

/** 两矩形重叠面积 */
export function intersectionArea(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** 字幕安全框(画面内缩安全边距) */
export function safeRectOf(shot: Shot): Rect {
  return {
    x: shot.safeMarginX,
    y: shot.safeMarginY,
    width: shot.width - shot.safeMarginX * 2,
    height: shot.height - shot.safeMarginY * 2,
  };
}

/** 块是否完全处于安全框内 */
export function isInsideSafe(rect: Rect, safe: Rect): boolean {
  return (
    rect.x >= safe.x - 0.5 &&
    rect.y >= safe.y - 0.5 &&
    rect.x + rect.width <= safe.x + safe.width + 0.5 &&
    rect.y + rect.height <= safe.y + safe.height + 0.5
  );
}

export interface SnapGuide {
  /** 吸附后块左上角坐标 */
  x: number;
  y: number;
  /** 触发的参考线,用于画布绘制 */
  vertical?: number;
  horizontal?: number;
  /** 吸附来源说明 */
  reason: string;
}

/**
 * 安全框吸附(功能 1):
 * 块的左/右/垂直中线、上/下/水平中线贴近安全框对应线时,在阈值内吸附。
 */
export function snapToSafe(rect: Rect, safe: Rect, threshold: number): SnapGuide {
  let { x, y } = rect;
  let vertical: number | undefined;
  let horizontal: number | undefined;
  const reasons: string[] = [];

  const xCandidates: Array<[number, number]> = [
    // [块边线当前坐标, 目标坐标]
    [rect.x, safe.x],
    [rect.x + rect.width, safe.x + safe.width],
    [rect.x + rect.width / 2, safe.x + safe.width / 2],
  ];
  for (const [edge, target] of xCandidates) {
    const delta = target - edge;
    if (Math.abs(delta) <= threshold) {
      x = rect.x + delta;
      vertical = target;
      reasons.push('安全框垂直吸附');
      break;
    }
  }

  const yCandidates: Array<[number, number]> = [
    [rect.y, safe.y],
    [rect.y + rect.height, safe.y + safe.height],
    [rect.y + rect.height / 2, safe.y + safe.height / 2],
  ];
  for (const [edge, target] of yCandidates) {
    const delta = target - edge;
    if (Math.abs(delta) <= threshold) {
      y = rect.y + delta;
      horizontal = target;
      reasons.push('安全框水平吸附');
      break;
    }
  }

  return { x, y, vertical, horizontal, reason: reasons.join('、') || '' };
}

/** 两个矩形在拖动方向上的最小分离向量(用于层间避让提示) */
export function separationGap(moving: Rect, other: Rect): { dx: number; dy: number } {
  const overlapX = Math.min(moving.x + moving.width, other.x + other.width) -
    Math.max(moving.x, other.x);
  const overlapY = Math.min(moving.y + moving.height, other.y + other.height) -
    Math.max(moving.y, other.y);
  if (overlapX <= 0 || overlapY <= 0) return { dx: 0, dy: 0 };
  // 沿重叠更浅的轴推开
  if (overlapX < overlapY) {
    const dx = moving.x < other.x ? -overlapX : overlapX;
    return { dx, dy: 0 };
  }
  const dy = moving.y < other.y ? -overlapY : overlapY;
  return { dx: 0, dy };
}
