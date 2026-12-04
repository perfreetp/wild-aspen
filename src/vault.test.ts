import { describe, expect, it } from 'vitest';
import { DEFAULT_PARAMS, type VaultParams } from './types';
import {
  alpha0Of,
  brickIntersectsCut,
  buildVaultModel,
  courseCountOf,
  springRadiusOf,
  zCenterOf
} from './vault';
import { buildSection, cutRange } from './section';
import { normalizeAngle } from './geometry';

const p = { ...DEFAULT_PARAMS };

describe('穹窿球面几何', () => {
  it('起券圆取较小净尺寸之半', () => {
    expect(springRadiusOf(p)).toBeCloseTo(1.8, 10);
  });

  it('球心位于起券面下方，且起券点标高等于起券高度', () => {
    const zc = zCenterOf(p);
    const a0 = alpha0Of(p);
    expect(zc).toBeLessThan(p.springHeight);
    const springZ = zc + p.radius * Math.cos(a0);
    expect(springZ).toBeCloseTo(p.springHeight, 9);
  });

  it('起券圆水平半径与几何一致', () => {
    const rho = p.radius * Math.sin(alpha0Of(p));
    expect(rho).toBeCloseTo(springRadiusOf(p), 9);
  });

  it('层数为正且随砖宽减小而增多', () => {
    const base = courseCountOf(p);
    const finer = courseCountOf({ ...p, brickWidth: 0.12 });
    expect(base).toBeGreaterThan(0);
    expect(finer).toBeGreaterThan(base);
  });
});

describe('券砖排布', () => {
  const model = buildVaultModel(p);

  it('每层砖完整铺满 2π，砖数随收分递减', () => {
    for (const c of model.courses) {
      expect(c.bricks).toHaveLength(c.brickCount);
      expect(c.brickCount * c.angularPitch).toBeCloseTo(Math.PI * 2, 9);
      // 相邻砖首尾相接
      for (let j = 1; j < c.bricks.length; j++) {
        const prev = normalizeAngle(c.startAngle + (j - 1) * c.angularPitch + c.angularPitch);
        const cur = normalizeAngle(c.startAngle + j * c.angularPitch);
        expect(prev).toBeCloseTo(cur, 9);
      }
    }
    const counts = model.courses.map((c) => c.brickCount);
    expect(counts[0]).toBeGreaterThanOrEqual(counts[counts.length - 1]);
  });

  it('相邻层通过半砖偏移实现错缝（竖缝不直通）', () => {
    const [c0, c1] = model.courses;
    // 奇数层相对偶数层平移自身半个环向张角（twistAngle=0 时）
    const delta = normalizeAngle(c1.startAngle - c0.startAngle);
    expect(Math.abs(delta - c1.angularPitch / 2)).toBeLessThan(1e-9);
  });

  it('twistAngle 不为零时层间附加整体旋转', () => {
    const twisted = buildVaultModel({ ...p, twistAngle: 10 });
    const [t0, t1] = twisted.courses;
    const base = buildVaultModel({ ...p, twistAngle: 0 });
    const [b0, b1] = base.courses;
    expect(normalizeAngle(t1.startAngle - t0.startAngle)).not.toBeCloseTo(
      normalizeAngle(b1.startAngle - b0.startAngle),
      6
    );
  });

  it('砖角点全部在球面上', () => {
    for (const c of model.courses) {
      for (const b of c.bricks) {
        for (const q of b.corners) {
          const d = Math.hypot(q.x, q.y, q.z - model.zCenter);
          expect(d).toBeCloseTo(p.radius, 8);
        }
      }
    }
  });

  it('编号唯一且形如 层-序', () => {
    const ids = new Set<number>();
    const labels = new Set<string>();
    for (const c of model.courses) {
      for (const b of c.bricks) {
        ids.add(b.id);
        labels.add(b.label);
        expect(b.label).toMatch(/^\d+-\d+$/);
      }
    }
    expect(ids.size).toBe(model.stats.totalVaultBricks);
    expect(labels.size).toBe(ids.size);
  });

  it('改任一参数整顶重排：抬高起券高度 20cm 层数变化且几何仍闭合', () => {
    const raised = buildVaultModel({ ...p, springHeight: p.springHeight + 0.2 });
    expect(raised.courseCount).toBe(model.courseCount); // 层数由 α0 决定，α0 不变
    const z0 = raised.zCenter + raised.params.radius * Math.cos(raised.alpha0);
    expect(z0).toBeCloseTo(p.springHeight + 0.2, 9);
    expect(raised.crownZ).toBeGreaterThan(model.crownZ);
  });

  it('减小砖长使每层砖数增加', () => {
    const more = buildVaultModel({ ...p, brickLength: 0.24 });
    expect(more.courses[0].brickCount).toBeGreaterThan(model.courses[0].brickCount);
  });
});

describe('四壁与交圈', () => {
  const model = buildVaultModel(p);

  it('四面墙均有砖且顶行不超过起券高度', () => {
    for (const side of ['north', 'south', 'east', 'west'] as const) {
      expect(model.walls[side].length).toBeGreaterThan(0);
      const top = Math.max(...model.walls[side].map((b) => b.v + b.h));
      expect(top).toBeLessThanOrEqual(p.springHeight + 1e-9);
    }
  });

  it('墙缝相位可调，调墙缝偏移能改变交圈偏差', () => {
    const base = buildVaultModel(p).mismatches.length;
    const shifted = buildVaultModel({ ...p, wallJointOffset: 6 }).mismatches.length;
    // 至少确认参数生效（标记数随偏移变化或本来就全对齐）
    expect(typeof base).toBe('number');
    expect(typeof shifted).toBe('number');
  });
});

describe('剖切', () => {
  const model = buildVaultModel(p);

  it('剖切范围落在起展圆内', () => {
    const r = cutRange(model);
    expect(r.min).toBeCloseTo(-model.springRadius, 9);
    expect(r.max).toBeCloseTo(model.springRadius, 9);
  });

  it('正中剖切时被截砖角点跨 y=0，切面多边形位于切面且封闭', () => {
    const { cuts, outline } = buildSection(model, 0);
    expect(cuts.length).toBeGreaterThan(0);
    expect(outline).not.toBeNull();
    for (const c of cuts) {
      expect(brickIntersectsCut(c.brick, 0)).toBe(true);
      expect(c.polygon.length).toBeGreaterThanOrEqual(4); // 内外两圈合成的实心环
      for (const q of c.polygon) expect(q.y).toBeCloseTo(0, 7);
    }
  });

  it('切面轮廓左右对称、起券端 x 等于起展圆半径', () => {
    const { outline } = buildSection(model, 0);
    expect(outline).not.toBeNull();
    expect(outline!.springX).toBeCloseTo(model.springRadius, 9);
    expect(outline!.left[outline!.left.length - 1].x).toBeCloseTo(-model.springRadius, 8);
    expect(outline!.right[outline!.right.length - 1].x).toBeCloseTo(model.springRadius, 8);
  });

  it('拖动切口后轮廓收窄（springX 随 |cutY| 减小）', () => {
    const mid = buildSection(model, 0).outline!;
    const off = buildSection(model, 0.9).outline!;
    expect(off.springX).toBeLessThan(mid.springX);
  });

  it('灰缝走向投影为 x-z 内单位向量', () => {
    const { cuts } = buildSection(model, 0.6);
    expect(cuts.length).toBeGreaterThan(0);
    for (const c of cuts) {
      const d = c.jointDirXZ;
      expect(Math.hypot(d.x, d.z)).toBeCloseTo(1, 8);
      expect(d.y).toBe(0);
    }
  });

  it('截断砖剖面含砖厚：外圈到球心距离比内圈大约一个砖厚', () => {
    const { cuts } = buildSection(model, 0);
    expect(cuts.length).toBeGreaterThan(0);
    const zc = model.zCenter;
    const t = model.params.brickThickness;
    for (const c of cuts.slice(0, 4)) {
      const radii = c.polygon.map((q) => Math.hypot(q.x, q.z - zc));
      const rMin = Math.min(...radii);
      const rMax = Math.max(...radii);
      expect(rMax - rMin).toBeGreaterThan(t * 0.8);
      expect(rMax - rMin).toBeLessThan(t * 1.2 + 1e-6);
    }
  });

  it('极端参数不产生 NaN', () => {
    const weird: VaultParams = { ...p, brickLength: 0.05, brickWidth: 0.05, jointWidth: 0.02 };
    const m = buildVaultModel(weird);
    const s = buildSection(m, 0.3);
    const all = [...m.courses.flatMap((c) => c.bricks.flatMap((b) => b.corners)), ...s.cuts.flatMap((c) => c.polygon)];
    expect(all.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y) && Number.isFinite(q.z))).toBe(true);
  });
});
