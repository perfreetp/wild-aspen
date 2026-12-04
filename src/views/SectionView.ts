import type { AppStore } from '../store';
import { THEME, BaseView } from './BaseView';
import { projectSection, type P2 } from '../projection';
import { MM_PER_M } from '../types';
import { cutLabel } from '../section';

/**
 * 剖切视图：切面 y = cutPosition 上的 x-z 投影。
 * 画穹顶剖面轮廓、被截断砖的切面多边形、随切口对齐的灰缝走向，
 * 以及地坪、起券线、墓室壁与交圈错缝标记。
 */
export class SectionView extends BaseView {
  constructor(host: HTMLElement, store: AppStore) {
    super(host, store);
  }

  redraw(): void {
    this.clear();
    const { model, cuts, outline, params } = this.store;
    const halfX = params.roomLengthX / 2;

    // 自适应包围盒：覆盖整顶高度与净跨，留足标注空间
    const fit: P2[] = [];
    fit.push({ x: halfX * 1.15, y: 0 }, { x: -halfX * 1.15, y: model.crownZ * 1.12 });
    if (outline) fit.push(projectSection(outline.crown));
    this.fitTo(fit, 64);
    const t = this.transform;
    const sp = (wx: number, wz: number) => t.to(wx, wz);

    // 地坪线
    const g0 = sp(-halfX * 1.12, 0);
    const g1 = sp(halfX * 1.12, 0);
    this.gfx.moveTo(g0.x, g0.y).lineTo(g1.x, g1.y).stroke({ color: THEME.ground, width: 2 });
    for (let i = -6; i <= 6; i++) {
      const x = (halfX * 1.12 * i) / 6;
      const p = sp(x, 0);
      this.gfx
        .moveTo(p.x, p.y)
        .lineTo(p.x - 8, p.y + 10)
        .stroke({ color: THEME.ground, width: 0.8, alpha: 0.7 });
    }

    // 东西壁（剖面两端墙体，自地坪到起券线）
    const wallTop = params.springHeight;
    for (const wx of [-halfX, halfX]) {
      const p0 = sp(wx, 0);
      const p1 = sp(wx, wallTop);
      this.gfx.moveTo(p0.x, p0.y).lineTo(p1.x, p1.y).stroke({ color: THEME.wall, width: 2.4 });
    }

    // 起券线（水平虚线感：分段）
    const s0 = sp(-halfX, wallTop);
    const s1 = sp(halfX, wallTop);
    this.gfx.moveTo(s0.x, s0.y).lineTo(s1.x, s1.y).stroke({ color: THEME.spring, width: 1, alpha: 0.8 });

    // 穹顶剖面轮廓
    if (outline) {
      const left = outline.left.map((q) => sp(q.x, q.z));
      const right = outline.right.map((q) => sp(q.x, q.z));
      this.polyline(left, THEME.joint, 1.8);
      this.polyline(right, THEME.joint, 1.8);
      const crown = sp(outline.crown.x, outline.crown.z);
      this.gfx.circle(crown.x, crown.y, 3).fill({ color: THEME.crown });
    }

    // 被截断砖：切面多边形（明显填充+描边）+ 灰缝走向 + 编号
    for (const c of cuts) {
      const poly = c.polygon.map((q) => sp(q.x, q.z));
      this.polygon(poly, THEME.brickCut, 0.32, THEME.brickCut, 1.3);

      // 砖体内部 45° 斜线填充，强化「被截断的砖」的工程图示语义
      this.hatch(poly, THEME.brickCut, 0.5, 7);

      // 灰缝走向：过锚点沿 jointDirXZ 画方向线，长度取砖宽量级（世界单位）
      if (params.showJointDirection) {
        const len = params.brickWidth * 0.9;
        const d = c.jointDirXZ;
        const a = sp(c.anchor.x - d.x * len * 0.5, c.anchor.z - d.z * len * 0.5);
        const b = sp(c.anchor.x + d.x * len * 0.5, c.anchor.z + d.z * len * 0.5);
        this.gfx
          .moveTo(a.x, a.y)
          .lineTo(b.x, b.y)
          .stroke({ color: 0x0e7490, width: 1.2, alpha: 0.95 });
      }

      if (params.showNumbers) {
        this.label(c.brick.label, sp(c.anchor.x, c.anchor.z), THEME.text, 8);
      }
    }

    // 交圈错缝标记：东西壁起券处
    for (const m of model.mismatches) {
      if (m.side !== 'east' && m.side !== 'west') continue;
      const wx = m.side === 'east' ? halfX : -halfX;
      const p = sp(wx, m.z);
      this.gfx.circle(p.x, p.y, 4).fill({ color: THEME.warn });
      this.label(`${m.deviationMm}`, { x: p.x + (wx > 0 ? 16 : -16), y: p.y - 10 }, THEME.warn, 9);
    }

    // 尺寸标注
    if (params.showDimensions) {
      // 起券高度
      const z0 = sp(-halfX, 0);
      const z1 = sp(-halfX, wallTop);
      this.dimensionLine({ x: z0.x - 26, y: z0.y }, { x: z1.x - 26, y: z1.y }, `起券高 ${(wallTop * MM_PER_M).toFixed(0)}`);
      // 总高
      const top = sp(0, model.crownZ);
      this.dimensionLine({ x: top.x + 20, y: sp(0, 0).y }, { x: top.x + 20, y: top.y }, `总高 ${(model.crownZ * MM_PER_M).toFixed(0)}`);
      // 跨度
      const span0 = sp(-halfX, 0);
      const span1 = sp(halfX, 0);
      this.dimensionLine({ x: span0.x, y: span0.y + 26 }, { x: span1.x, y: span1.y + 26 }, `净跨 ${(params.roomLengthX * MM_PER_M).toFixed(0)}`);
    }

    // 标题
    this.label(cutLabel(params.cutPosition), sp(0, model.crownZ * 1.02 + 0.06), THEME.cut, 13);
    this.label(`截断砖 ${cuts.length} 块`, sp(-halfX, model.crownZ * 1.02 + 0.06), THEME.dim, 10);
  }
}
