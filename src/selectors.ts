import type { CameraState, Rect, Shot, SubtitleBlock, TransitionConfig } from './types';
import { KIND_TO_LAYER } from './types';
import { intersectionArea, isInsideSafe, rectsIntersect, safeRectOf } from './utils/geometry';

/**
 * 功能 4:层间避让检测
 * 拖动块与同镜头内其他块发生重叠,或间距小于阈值时给出提示
 */
export interface AvoidanceHint {
  otherId: string;
  overlaps: boolean;
  /** 建议推开的位移 */
  pushX: number;
  pushY: number;
  message: string;
}

export function computeAvoidance(
  moving: SubtitleBlock,
  movingRect: Rect,
  siblings: SubtitleBlock[],
  gapThreshold: number,
): AvoidanceHint[] {
  const hints: AvoidanceHint[] = [];
  for (const other of siblings) {
    if (other.id === moving.id) continue;
    const otherRect: Rect = { x: other.x, y: other.y, width: other.width, height: estimateBlockHeight(other) };
    const overlaps = rectsIntersect(movingRect, otherRect);
    const near = isNear(movingRect, otherRect, gapThreshold);
    if (!overlaps && !near) continue;

    const push = overlapPush(movingRect, otherRect);
    const layerTip =
      KIND_TO_LAYER[moving.kind] === KIND_TO_LAYER[other.kind]
        ? '同层'
        : `${KIND_TO_LAYER[moving.kind]} ↔ ${KIND_TO_LAYER[other.kind]}`;
    hints.push({
      otherId: other.id,
      overlaps,
      pushX: push.x,
      pushY: push.y,
      message: overlaps
        ? `与${layerTip}块「${other.text.slice(0, 8)}」重叠,建议避让`
        : `与${layerTip}块间距过近`,
    });
  }
  return hints;
}

function isNear(a: Rect, b: Rect, gap: number): boolean {
  const expanded: Rect = { x: a.x - gap, y: a.y - gap, width: a.width + gap * 2, height: a.height + gap * 2 };
  return rectsIntersect(expanded, b);
}

function overlapPush(a: Rect, b: Rect): { x: number; y: number } {
  if (!rectsIntersect(a, b)) return { x: 0, y: 0 };
  const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (overlapX < overlapY) {
    return { x: a.x < b.x ? -overlapX : overlapX, y: 0 };
  }
  return { x: 0, y: a.y < b.y ? -overlapY : overlapY };
}

/** 块的估算高度:字号 * 行距 * 行数 + 内边距 */
export function estimateBlockHeight(block: SubtitleBlock): number {
  const lines = Math.max(1, block.maxLines);
  return block.style.fontSize * block.style.lineHeight * lines + 20;
}

/**
 * 功能 7:镜头推拉状态
 * progress 为镜头内归一化进度 0~1
 */
export function cameraStateAt(shot: Shot, progress: number): CameraState {
  const p = Math.min(1, Math.max(0, progress));
  const amount = shot.cameraAmount;
  switch (shot.camera) {
    case 'push-in': {
      const scale = 1 + amount * p;
      return { scale, x: shot.width * (1 - scale) / 2, y: shot.height * (1 - scale) / 2 };
    }
    case 'pull-out': {
      const scale = 1 + amount * (1 - p);
      return { scale, x: shot.width * (1 - scale) / 2, y: shot.height * (1 - scale) / 2 };
    }
    case 'pan-left': {
      const maxShift = shot.width * amount;
      return { scale: 1, x: -maxShift * p, y: 0 };
    }
    case 'pan-right': {
      const maxShift = shot.width * amount;
      return { scale: 1, x: maxShift * p, y: 0 };
    }
    default:
      return { scale: 1, x: 0, y: 0 };
  }
}

/** 应用相机变换后的块矩形(画面坐标系) */
export function blockRectUnderCamera(block: SubtitleBlock, camera: CameraState, height: number): Rect {
  const w = block.width;
  const h = height;
  return {
    x: camera.x + block.x * camera.scale,
    y: camera.y + block.y * camera.scale,
    width: w * camera.scale,
    height: h * camera.scale,
  };
}

/** 功能 7:相机运动后块边缘是否超出安全框 */
export function isBlockOutOfSafe(block: SubtitleBlock, shot: Shot, camera: CameraState): boolean {
  const rect = blockRectUnderCamera(block, camera, estimateBlockHeight(block));
  return !isInsideSafe(rect, safeRectOf(shot));
}

/**
 * 功能 3:转场进出的透明度与位移
 * localFrame 为相对块起始(含口型偏移)的帧
 */
export function transitionProgress(
  block: SubtitleBlock,
  transition: TransitionConfig,
  effectiveFrame: number,
): { opacity: number; offsetX: number; offsetY: number; scale: number } {
  const duration = block.endFrame - block.startFrame;
  const local = effectiveFrame - block.startFrame;
  let opacity = 1;
  let offsetX = 0;
  let offsetY = 0;
  let scale = 1;
  const travel = block.style.fontSize;

  if (transition.type === 'none') {
    return { opacity, offsetX, offsetY, scale };
  }

  if (local < transition.inFrames) {
    const t = transition.inFrames === 0 ? 1 : local / transition.inFrames;
    const eased = easeInOut(t);
    opacity = eased;
    if (transition.type === 'fade-up') offsetY = travel * (1 - eased);
    if (transition.type === 'fade-down') offsetY = -travel * (1 - eased);
    if (transition.type === 'zoom') scale = 0.9 + 0.1 * eased;
  } else if (local > duration - transition.outFrames) {
    const remain = duration - local;
    const t = transition.outFrames === 0 ? 1 : remain / transition.outFrames;
    const eased = easeInOut(t);
    opacity = eased;
    if (transition.type === 'fade-up') offsetY = -travel * (1 - eased);
    if (transition.type === 'fade-down') offsetY = travel * (1 - eased);
    if (transition.type === 'zoom') scale = 0.9 + 0.1 * eased;
  }
  return { opacity, offsetX, offsetY, scale };
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

/** 当前帧块是否可见(考虑口型偏移后的实际时间) */
export function isBlockActive(block: SubtitleBlock, frame: number): boolean {
  const start = block.startFrame + block.offsetFrames;
  const end = block.endFrame + block.offsetFrames;
  return frame >= start && frame < end;
}

/** 重叠面积最大的兄弟块(拖拽冲突排序辅助) */
export function mostOverlapping(rect: Rect, blocks: SubtitleBlock[]): SubtitleBlock | undefined {
  let best: SubtitleBlock | undefined;
  let bestArea = 0;
  for (const b of blocks) {
    const area = intersectionArea(rect, { x: b.x, y: b.y, width: b.width, height: estimateBlockHeight(b) });
    if (area > bestArea) {
      bestArea = area;
      best = b;
    }
  }
  return best;
}
