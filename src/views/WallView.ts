import type { AppStore } from '../store';
import { THEME, BaseView } from './BaseView';
import type { P2 } from '../projection';
import { MM_PER_M, type WallSide } from '../types';

const SIDE_NAME: Record<WallSide, string> = {
  north: '北壁',
  south: '南壁',
  east: '东壁（墓道）',
  west: '西壁'
};

/**
 * 四壁砌法视图：四面墙平铺展开，画顺砌跑砖错缝，
 * 墙顶（起券线）处与穹窿最下一层券砖的子午缝接茬，交圈偏差超容差标红。
 */
export class WallView extends BaseView {
  constructor(host: HTMLElement, store: AppStore) {
    super(host, store);
  }

  redraw(): void {
    this.clear();
    const { model, params } = this.store;
    const sides: WallSide[] = ['north', 'south', 'east', 'west'];

    // 2×2 排布，每格独立坐标
    const cellW = this.width / 2;
    const cellH = this.height / 2;
    const margin = 40;

    sides.forEach((side, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const originX = col * cellW + margin;
      const originY = row * cellH + cellH - margin; // 格底（地坪）
      const availW = cellW - margin * 2;
      const availH = cellH - margin * 2;

      const wallLength = side === 'north' || side === 'south' ? params.roomLengthX : params.roomWidthY;
      const scale = Math.min(availW / wallLength, availH / params.springHeight);
      const sp = (u: number, v: number): P2 => ({ x: originX + u * scale, y: originY - v * scale });

      // 墙面外框
      const p0 = sp(0, 0);
      const p1 = sp(wallLength, params.springHeight);
      this.gfx
        .rect(p0.x, p1.y, wallLength * scale, params.springHeight * scale)
        .stroke({ color: THEME.wall, width: 1.4, alpha: 0.9 });

      // 砖
      for (const b of model.walls[side]) {
        const a = sp(b.u, b.v);
        this.gfx
          .rect(a.x, a.y - b.h * scale, b.w * scale, b.h * scale)
          .stroke({ color: THEME.brick, width: 0.6, alpha: 0.7 });
      }

      // 起券线（墙顶接茬）
      const top = sp(0, params.springHeight);
      this.gfx
        .moveTo(p0.x, top.y)
        .lineTo(p0.x + wallLength * scale, top.y)
        .stroke({ color: THEME.spring, width: 1.6 });

      // 交圈错缝标记（数字放在墙内、标记点下方）
      const marks = model.mismatches.filter((m) => m.side === side);
      for (const m of marks) {
        const mp = sp(m.u, params.springHeight);
        this.gfx.circle(mp.x, mp.y, 3.5).fill({ color: THEME.warn });
        if (params.showNumbers) this.label(`${m.deviationMm}`, { x: mp.x, y: mp.y + 14 }, THEME.warn, 8);
      }

      // 标题与统计
      this.label(SIDE_NAME[side], { x: p0.x + 60, y: p1.y - 12 }, THEME.text, 12);
      const ok = marks.length === 0;
      this.label(
        ok ? '交圈对齐' : `交圈偏差 ${marks.length} 处`,
        { x: p0.x + wallLength * scale - 70, y: p1.y - 12 },
        ok ? THEME.joint : THEME.warn,
        9
      );

      if (params.showDimensions) {
        const t0 = sp(0, 0);
        this.label(`${(wallLength * MM_PER_M).toFixed(0)}`, { x: t0.x + (wallLength * scale) / 2, y: t0.y + 16 }, THEME.dim, 9);
      }
    });
  }
}
