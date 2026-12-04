import { describe, expect, it } from 'vitest';
import { DEFAULT_PARAMS } from './types';
import { AppStore } from './store';

describe('AppStore 状态与整顶重排', () => {
  it('改砖长触发整顶重排，底层砖数变化', () => {
    const store = new AppStore({ ...DEFAULT_PARAMS });
    const before = store.model.courses[0].brickCount;
    store.update({ brickLength: 0.24 });
    const after = store.model.courses[0].brickCount;
    expect(after).toBeGreaterThan(before);
  });

  it('抬高起券高度 20cm：α0 与层数不变、总高随之上抬', () => {
    const store = new AppStore({ ...DEFAULT_PARAMS });
    const crown0 = store.model.crownZ;
    const layers0 = store.model.courseCount;
    store.update({ springHeight: DEFAULT_PARAMS.springHeight + 0.2 });
    expect(store.model.courseCount).toBe(layers0);
    expect(store.model.crownZ).toBeCloseTo(crown0 + 0.2, 9);
  });

  it('setCutPosition 只重建剖切且钳制在起展圆内', () => {
    const store = new AppStore({ ...DEFAULT_PARAMS });
    const modelRef = store.model;
    store.setCutPosition(0.9);
    expect(store.params.cutPosition).toBeCloseTo(0.9, 9);
    expect(store.model).toBe(modelRef); // 模型对象未重建
    // 超出范围被钳制
    store.setCutPosition(999);
    expect(store.params.cutPosition).toBeCloseTo(store.model.springRadius, 9);
    store.setCutPosition(-999);
    expect(store.params.cutPosition).toBeCloseTo(-store.model.springRadius, 9);
  });

  it('拖动切口后截断砖数变化（正中与偏心不同）', () => {
    const store = new AppStore({ ...DEFAULT_PARAMS });
    store.setCutPosition(0);
    const center = store.cuts.length;
    store.setCutPosition(store.model.springRadius * 0.9);
    const edge = store.cuts.length;
    expect(center).toBeGreaterThan(0);
    expect(edge).toBeGreaterThan(0);
    expect(edge).not.toBe(center);
  });

  it('change 事件在每次更新时触发', () => {
    const store = new AppStore({ ...DEFAULT_PARAMS });
    let count = 0;
    store.subscribe(() => count++);
    store.update({ jointWidth: 0.012 });
    store.setCutPosition(0.4);
    expect(count).toBe(2);
  });

  it('调墙缝相位产生交圈报警，回零恢复对齐', () => {
    const store = new AppStore({ ...DEFAULT_PARAMS });
    expect(store.model.mismatches.length).toBe(0);
    store.update({ wallJointOffset: 4 });
    expect(store.model.mismatches.length).toBeGreaterThan(0);
    store.update({ wallJointOffset: 0 });
    expect(store.model.mismatches.length).toBe(0);
  });

  it('reset 恢复默认参数', () => {
    const store = new AppStore({ ...DEFAULT_PARAMS });
    store.update({ radius: 3.0, brickLength: 0.3 });
    store.reset();
    expect(store.params.radius).toBe(DEFAULT_PARAMS.radius);
    expect(store.params.brickLength).toBe(DEFAULT_PARAMS.brickLength);
  });
});
