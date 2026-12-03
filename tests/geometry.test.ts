import { describe, expect, it } from 'vitest';
import {
  intersectionArea,
  isInsideSafe,
  rectsIntersect,
  safeRectOf,
  separationGap,
  snapToSafe,
} from '../src/utils/geometry';
import type { Rect, Shot } from '../src/types';

const shot: Shot = {
  id: 's1', code: 'SC-01', name: '测试镜头',
  startFrame: 0, endFrame: 50,
  width: 1000, height: 500,
  safeMarginX: 100, safeMarginY: 50,
  camera: 'static', cameraAmount: 0.1,
  transition: { type: 'fade', inFrames: 5, outFrames: 5 },
};

describe('安全框与吸附(功能 1)', () => {
  it('safeRectOf 按边距内缩', () => {
    expect(safeRectOf(shot)).toEqual({ x: 100, y: 50, width: 800, height: 400 });
  });

  it('块贴近安全框左边时在阈值内吸附', () => {
    const rect: Rect = { x: 105, y: 100, width: 200, height: 80 };
    const r = snapToSafe(rect, safeRectOf(shot), 12);
    expect(r.x).toBe(100);
    expect(r.vertical).toBe(100);
  });

  it('距离超过阈值不吸附', () => {
    const rect: Rect = { x: 130, y: 100, width: 200, height: 80 };
    const r = snapToSafe(rect, safeRectOf(shot), 12);
    expect(r.x).toBe(130);
    expect(r.vertical).toBeUndefined();
  });

  it('块右边贴近安全框右边时吸附', () => {
    const rect: Rect = { x: 695, y: 100, width: 200, height: 80 }; // 右边 895,目标 900
    const r = snapToSafe(rect, safeRectOf(shot), 12);
    expect(r.x).toBe(700);
  });

  it('isInsideSafe 判定完全包含', () => {
    expect(isInsideSafe({ x: 100, y: 50, width: 100, height: 100 }, safeRectOf(shot))).toBe(true);
    expect(isInsideSafe({ x: 90, y: 50, width: 100, height: 100 }, safeRectOf(shot))).toBe(false);
  });
});

describe('矩形几何', () => {
  it('相交判定与重叠面积', () => {
    const a: Rect = { x: 0, y: 0, width: 100, height: 100 };
    const b: Rect = { x: 50, y: 50, width: 100, height: 100 };
    expect(rectsIntersect(a, b)).toBe(true);
    expect(intersectionArea(a, b)).toBe(2500);
    expect(rectsIntersect(a, { x: 200, y: 200, width: 10, height: 10 })).toBe(false);
  });

  it('separationGap 沿重叠更浅的轴给出分离向量', () => {
    const a: Rect = { x: 0, y: 0, width: 100, height: 50 };
    const b: Rect = { x: 90, y: 10, width: 100, height: 50 };
    const gap = separationGap(a, b);
    expect(gap.dx).toBe(-10);
    expect(gap.dy).toBe(0);
  });
});
