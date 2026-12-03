import { beforeEach, describe, expect, it } from 'vitest';
import { ProjectStore } from '../src/store';
import type { ProjectData, Shot } from '../src/types';

function makeProject(): ProjectData {
  const shot: Shot = {
    id: 's1', code: 'SC-01', name: '镜头1',
    startFrame: 0, endFrame: 100,
    width: 1000, height: 500, safeMarginX: 100, safeMarginY: 50,
    camera: 'static', cameraAmount: 0.1,
    transition: { type: 'fade', inFrames: 8, outFrames: 8 },
  };
  // 先把镜头放进 store,createBlock 才能找到镜头参数
  const factory = new ProjectStore();
  factory.loadProject({ name: 'factory', fps: 25, shots: [shot], blocks: [] });
  return {
    name: 't', fps: 25,
    shots: [shot],
    blocks: [
      factory.createBlock({ shotId: 's1', kind: 'subtitle', character: '林夏', text: '第一句' }),
      factory.createBlock({ shotId: 's1', kind: 'subtitle', character: '林夏', text: '第二句' }),
      factory.createBlock({ shotId: 's1', kind: 'subtitle', character: '店员', text: '第三句' }),
      factory.createBlock({ shotId: 's1', kind: 'narration', text: '旁白内容' }),
    ],
  };
}

describe('ProjectStore', () => {
  let store: ProjectStore;

  beforeEach(() => {
    store = new ProjectStore();
    store.loadProject(makeProject());
  });

  it('trimBlock 把块限制在镜头边界内', () => {
    const b = store.project.blocks[0];
    store.trimBlock(b.id, 'start', -50);
    expect(b.startFrame).toBe(0);
    store.trimBlock(b.id, 'end', 999);
    expect(b.endFrame).toBe(100);
  });

  it('功能 6:口型偏移把块推出镜头边界时报告冲突', () => {
    const b = store.project.blocks[0];
    expect(store.hasTimelineConflict(b)).toBe(false);
    // 块区间 0-25,正偏移 80 后实际区间 80-105,块尾 105 > 镜头尾 100
    store.nudgeBlock(b.id, 80);
    expect(store.hasTimelineConflict(b)).toBe(true);
    store.nudgeBlock(b.id, -80);
    expect(store.hasTimelineConflict(b)).toBe(false);
    // 负偏移把块头推到镜头起点之前也算冲突
    store.nudgeBlock(b.id, -5);
    expect(store.hasTimelineConflict(b)).toBe(true);
  });

  it('功能 5:字号行距联动同镜头同角色字幕,不影响其他角色', () => {
    const linXia = store.project.blocks.filter((b) => b.character === '林夏');
    const clerk = store.project.blocks.find((b) => b.character === '店员')!;
    const n = store.applyCharacterStyle(linXia[0].id, { fontSize: 48, lineHeight: 1.8 });
    expect(n).toBe(2);
    expect(linXia.every((b) => b.style.fontSize === 48 && b.style.lineHeight === 1.8)).toBe(true);
    expect(clerk.style.fontSize).not.toBe(48);
  });

  it('功能 8:锁定后拒绝一切修改', () => {
    const b = store.project.blocks[0];
    store.setBlockLocked(b.id, true);
    const before = { ...b };
    store.updateBlock(b.id, { text: '改不动' });
    store.nudgeBlock(b.id, 10);
    store.trimBlock(b.id, 'start', 50);
    expect(b.text).toBe(before.text);
    expect(b.offsetFrames).toBe(0);
    expect(b.startFrame).toBe(before.startFrame);
  });

  it('块级转场缺省时回落到镜头转场', () => {
    const b = store.project.blocks[0];
    expect(store.effectiveTransition(b).type).toBe('fade');
    store.setBlockTransition(b.id, { type: 'zoom', inFrames: 4, outFrames: 4 });
    expect(store.effectiveTransition(b).type).toBe('zoom');
  });

  it('删除镜头会连带删除其文本块', () => {
    store.removeShot('s1');
    expect(store.project.shots).toHaveLength(0);
    expect(store.project.blocks).toHaveLength(0);
  });
});
