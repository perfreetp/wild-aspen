import type { AppStore } from '../store';
import { THEME, BaseView } from './BaseView';
import type { P2 } from '../projection';
import { MM_PER_M } from '../types';
import type { WallSide } from '../types';

/**
 * 正立面视图：沿墓道（x 轴）方向看 y-z 面。
 * 穹顶投影为半径 ρ0 的半圆轮廓，内部画各券砖层水平线与子午缝投影；
 * 下方画四壁中可见的南北壁砌法，起券线处标注交圈（错缝对齐/报警）。
 */
export class ElevationView extends BaseView {
  constructor(host: HTMLElement, store: AppStore) {
    super(host, store);
  }

  redraw(): void {
    this.clear();
    const { model, params } = this.store;
    const halfY = params.roomWidthY / 2;
    const zc = model.zCenter;
    const R = params.radius;
    const springZ = params.springHeight;

    const fit: P2[] = [
      { x: halfY * 1.15, y: 0 },
      { x: -halfY * 1.15, y: model.crownZ * 1.12 }
    ];
    this.fitTo(fit, 64);
    const sp = (wy: number, wz: number) => this.transform.to(wy, wz);

    // 地坪
    const g0 = sp(-halfY * 1.15, 0);
    const g1 = sp(halfY * 1.15, 0);
    this.gfx.moveTo(g0.x, g0.y).lineTo(g1.x, g1.y).stroke({ color: THEME.ground, width: 2 });

    // 南/北壁砌法（立面可见墙面），取 north 壁砖投影到 y-z
    this.drawWall('north', halfY, springZ, sp);

    // 穹顶正面半圆轮廓：x_proj=y，轮廓满足 y²+(z−zc)²=R²，取起券圆范围
    const N = 64;
    const arc: P2[] = [];
    for (let i = 0; i <= N; i++) {
      const phi = Math.PI - (Math.PI * i) / N; // 0..π 上半圆
      const y = model.springRadius * Math.cos(phi);
      const z = springZ + model.springRadius * Math.sin(phi);
      arc.push(sp(y, z));
    }
    this.polyline(arc, THEME.joint, 1.8);

    // 各券砖层：在立面投影为水平弦（α 边缘 → z 高度，半弦长 R sinα）
    for (const course of model.courses) {
      const zOut = zc + R * Math.cos(course.alphaOuter);
      const rOut = R * Math.sin(course.alphaOuter);
      const half = Math.min(rOut, halfY);
      const a = sp(-half, zOut);
      const b = sp(half, zOut);
      this.gfx.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ color: THEME.brick, width: 0.8, alpha: 0.75 });

      // 子午缝投影：每条 θ 缝落到 y = r sinθ（取可见范围内）
      for (let j = 0; j < course.brickCount; j++) {
        const th = course.startAngle + j * course.angularPitch;
        const yTop = R * Math.sin(course.alphaInner) * Math.sin(th);
        const yBot = rOut * Math.sin(th);
        if (Math.abs(yBot) > halfY || Math.abs(yTop) > halfY) continue;
        const zIn = zc + R * Math.cos(course.alphaInner);
        this.polyline([sp(yBot, zOut), sp(yTop, zIn)], THEME.joint, 0.6, false, 0.6);
      }
    }

    // 起券线与交圈标记
    const s0 = sp(-halfY, springZ);
    const s1 = sp(halfY, springZ);
    this.gfx.moveTo(s0.x, s0.y).lineTo(s1.x, s1.y).stroke({ color: THEME.spring, width: 1.4 });
    for (const m of model.mismatches) {
      if (m.side !== 'north' && m.side !== 'south') continue;
      const u = m.u - params.roomLengthX / 2; // 墙局部坐标转中心坐标（北壁沿 x）
      // 北壁沿 x 向，但本立面横轴是 y；交圈偏差统一在起券线用告警点表示
      const p = sp(Math.max(-halfY, Math.min(halfY, u)), springZ);
      this.gfx.circle(p.x, p.y, 3.5).fill({ color: THEME.warn });
    }

    // 编号：最下层砖在立面的投影（隔块显示，避免拥挤）
    if (params.showNumbers && model.courses.length > 0) {
      const bottom = model.courses[0];
      bottom.bricks.forEach((b, idx) => {
        if (idx % 2 !== 0) return;
        const y = bottom.rho * Math.sin(b.theta);
        if (Math.abs(y) > halfY) return;
        this.label(`${b.ringIndex + 1}`, sp(y, b.center.z), THEME.text, 8);
      });
    }

    // 尺寸
    if (params.showDimensions) {
      const a = sp(-halfY, 0);
      const b = sp(halfY, 0);
      this.dimensionLine({ x: a.x, y: a.y + 24 }, { x: b.x, y: b.y + 24 }, `面宽 ${(params.roomWidthY * MM_PER_M).toFixed(0)}`);
      const top = sp(0, model.crownZ);
      this.dimensionLine({ x: top.x - 18, y: sp(0, springZ).y }, { x: top.x - 18, y: top.y }, `券高 ${((model.crownZ - springZ) * MM_PER_M).toFixed(0)}`);
    }

    this.label('正立面（沿墓道方向）', sp(0, model.crownZ * 1.02 + 0.05), THEME.dim, 12);
  }

  /** 画一面墙的顺砌砖格（u 沿墙，v 沿高），投影到立面 y-z */
  private drawWall(
    side: WallSide,
    halfY: number,
    springZ: number,
    sp: (wy: number, wz: number) => P2
  ): void {
    const bricks = this.store.model.walls[side];
    // 北壁沿 x 向，立面横轴为 y，这里把墙长压缩到面宽范围作示意排布
    const wallLength = this.store.params.roomLengthX;
    for (const b of bricks) {
      const y0 = -halfY + (b.u / wallLength) * halfY * 2;
      const y1 = -halfY + ((b.u + b.w) / wallLength) * halfY * 2;
      const z0 = b.v;
      const z1 = b.v + b.h;
      if (z1 > springZ + 1e-6) continue;
      this.polyline([sp(y0, z0), sp(y1, z0), sp(y1, z1), sp(y0, z1)], THEME.wall, 0.7, true, 0.55);
    }
  }
}
