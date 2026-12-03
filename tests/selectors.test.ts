import { describe, expect, it } from 'vitest';
import {
  cameraStateAt,
  computeAvoidance,
  isBlockActive,
  isBlockOutOfSafe,
  transitionProgress,
} from '../src/selectors';
import type { Shot, SubtitleBlock } from '../src/types';

const shot: Shot = {
  id: 's1', code: 'SC-01', name: '测试',
  startFrame: 0, endFrame: 100,
  width: 1000, height: 500,
  safeMarginX: 100, safeMarginY: 50,
  camera: 'push-in', cameraAmount: 0.2,
  transition: { type: 'fade', inFrames: 10, outFrames: 10 },
};

function block(partial: Partial<SubtitleBlock> = {}): SubtitleBlock {
  return {
    id: 'b1', shotId: 's1', kind: 'subtitle',
    text: '测试字幕', startFrame: 20, endFrame: 80,
    x: 200, y: 380, width: 300,
    style: { fontSize: 30, lineHeight: 1.4, color: '#fff', fontFamily: 'sans', bold: false },
    offsetFrames: 0, locked: false, maxLines: 2,
    ...partial,
  };
}

describe('相机运动(功能 7)', () => {
  it('推镜:进度 0 时无缩放,进度 1 时缩放到 1+amount', () => {
    const c0 = cameraStateAt({ ...shot, camera: 'push-in' }, 0);
    const c1 = cameraStateAt({ ...shot, camera: 'push-in' }, 1);
    expect(c0.scale).toBeCloseTo(1);
    expect(c1.scale).toBeCloseTo(1.2);
    expect(c1.x).toBeLessThan(0);
  });

  it('拉镜:与推镜方向相反', () => {
    const c0 = cameraStateAt({ ...shot, camera: 'pull-out' }, 0);
    const c1 = cameraStateAt({ ...shot, camera: 'pull-out' }, 1);
    expect(c0.scale).toBeCloseTo(1.2);
    expect(c1.scale).toBeCloseTo(1);
  });

  it('右摇只产生水平位移,缩放保持 1', () => {
    const c = cameraStateAt({ ...shot, camera: 'pan-right' }, 0.5);
    expect(c.scale).toBe(1);
    expect(c.x).toBeGreaterThan(0);
  });

  it('推镜后贴边块会超出安全框并被标记', () => {
    const edge = block({ x: 850, y: 400, width: 120 });
    const camera = cameraStateAt(shot, 1);
    expect(isBlockOutOfSafe(edge, shot, camera)).toBe(true);
    const camera0 = cameraStateAt(shot, 0);
    expect(isBlockOutOfSafe(block({ x: 200, y: 200, width: 300 }), shot, camera0)).toBe(false);
  });
});

describe('转场进度(功能 3)', () => {
  const b = block();
  const transition = { type: 'fade' as const, inFrames: 10, outFrames: 10 };

  it('淡入区间透明度从 0 升到 1', () => {
    const start = transitionProgress(b, transition, 20);
    const mid = transitionProgress(b, transition, 25);
    const full = transitionProgress(b, transition, 30);
    expect(start.opacity).toBeCloseTo(0);
    expect(mid.opacity).toBeGreaterThan(0);
    expect(mid.opacity).toBeLessThan(1);
    expect(full.opacity).toBe(1);
  });

  it('淡出区间透明度回落', () => {
    const fadeOut = transitionProgress(b, transition, 75);
    expect(fadeOut.opacity).toBeLessThan(1);
    expect(fadeOut.opacity).toBeGreaterThan(0);
  });

  it('fade-up 在淡入时带有向上归位的位移', () => {
    const t = transitionProgress(
      b,
      { type: 'fade-up', inFrames: 10, outFrames: 10 },
      25,
    );
    expect(t.offsetY).toBeGreaterThan(0);
  });

  it('none 类型始终完全不透明、无位移', () => {
    const t = transitionProgress(b, { type: 'none', inFrames: 0, outFrames: 0 }, 20);
    expect(t).toEqual({ opacity: 1, offsetX: 0, offsetY: 0, scale: 1 });
  });
});

describe('口型偏移与激活区间(功能 8)', () => {
  it('偏移后实际可见区间整体平移', () => {
    const b = block({ startFrame: 20, endFrame: 40, offsetFrames: 5 });
    expect(isBlockActive(b, 24)).toBe(false);
    expect(isBlockActive(b, 25)).toBe(true);
    expect(isBlockActive(b, 44)).toBe(true);
    expect(isBlockActive(b, 45)).toBe(false);
  });
});

describe('层间避让(功能 4)', () => {
  it('重叠块产生 overlaps 提示和分离向量', () => {
    const moving = block({ id: 'm', x: 100, y: 100, width: 200 });
    const other = block({ id: 'o', x: 150, y: 110, width: 200 });
    const hints = computeAvoidance(moving, { x: 100, y: 100, width: 200, height: 80 }, [other], 16);
    expect(hints).toHaveLength(1);
    expect(hints[0].overlaps).toBe(true);
    expect(hints[0].pushX !== 0 || hints[0].pushY !== 0).toBe(true);
  });

  it('远离的块不产生提示', () => {
    const moving = block({ id: 'm', x: 100, y: 100, width: 100 });
    const other = block({ id: 'o', x: 700, y: 700, width: 100 });
    const hints = computeAvoidance(moving, { x: 100, y: 100, width: 100, height: 80 }, [other], 16);
    expect(hints).toHaveLength(0);
  });
});
