import type { AppStore } from '../store';
import { THEME, BaseView } from './BaseView';
import { projectPlan, type P2 } from '../projection';
import { MM_PER_M } from '../types';

interface ScreenPoint {
  x: number;
  y: number;
}

/**
 * 平面图（俯视）：从顶点向下看，画各券砖层环、子午灰缝与错缝，
 * 叠加墓室轮廓与剖切迹线 y = cutPosition，迹线可上下拖动改切口。
 */
export class PlanView extends BaseView {
  private dragging = false;

  constructor(host: HTMLElement, store: AppStore) {
    super(host, store);
  }

  override async init(): Promise<void> {
    await super.init();
    this.bindDrag();
  }

  private bindDrag(): void {
    const canvas = this.app!.canvas;
    canvas.style.cursor = 'grab';
    const toLocal = (ev: PointerEvent): ScreenPoint => {
      const rect = canvas.getBoundingClientRect();
      return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
    };
    canvas.addEventListener('pointerdown', (ev) => {
      this.dragging = true;
      canvas.setPointerCapture(ev.pointerId);
      canvas.style.cursor = 'grabbing';
      this.applyPointer(toLocal(ev));
    });
    canvas.addEventListener('pointermove', (ev) => {
      if (this.dragging) this.applyPointer(toLocal(ev));
    });
    const end = (ev: PointerEvent) => {
      this.dragging = false;
      canvas.style.cursor = 'grab';
      try {
        canvas.releasePointerCapture(ev.pointerId);
      } catch {
        /* ignore */
      }
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  private applyPointer(screen: ScreenPoint): void {
    // 投影坐标 py = (oy − screenY)/scale；plan 中世界 y = −py
    const planY = (this.transform.oy - screen.y) / this.transform.scale;
    this.store.setCutPosition(-planY);
  }

  redraw(): void {
    this.clear();
    const { model, params } = this.store;

    // 收集投影点以自适应（统一用 plan 投影坐标）
    const fit: P2[] = [];
    for (const c of model.courses) {
      fit.push(projectPlan({ x: c.rho, y: 0, z: 0 }), projectPlan({ x: 0, y: c.rho, z: 0 }));
    }
    fit.push(
      projectPlan({ x: params.roomLengthX / 2, y: params.roomWidthY / 2, z: 0 }),
      projectPlan({ x: -params.roomLengthX / 2, y: -params.roomWidthY / 2, z: 0 })
    );
    this.fitTo(fit, 56);
    const t = this.transform;
    const sp = (wx: number, wy: number) => t.to(wx, -wy);

    // 墓室平面轮廓（矩形）
    const hx = params.roomLengthX / 2;
    const hy = params.roomWidthY / 2;
    this.polyline(
      [sp(-hx, -hy), sp(hx, -hy), sp(hx, hy), sp(-hx, hy)],
      THEME.wall,
      1.4,
      true
    );

    // 各层砖：环边 + 子午缝
    for (const course of model.courses) {
      const ring: P2[] = [];
      const N = 96;
      for (let i = 0; i <= N; i++) {
        const th = (Math.PI * 2 * i) / N;
        ring.push(sp(course.rho * Math.cos(th), course.rho * Math.sin(th)));
      }
      this.polyline(ring, THEME.joint, 0.9, false, 0.85);

      // 子午灰缝（砖边界径向线）
      for (let j = 0; j < course.brickCount; j++) {
        const th = course.startAngle + j * course.angularPitch;
        const rOut = model.params.radius * Math.sin(course.alphaOuter);
        const rIn = model.params.radius * Math.sin(course.alphaInner);
        this.polyline(
          [sp(rOut * Math.cos(th), rOut * Math.sin(th)), sp(rIn * Math.cos(th), rIn * Math.sin(th))],
          THEME.brick,
          0.7,
          false,
          0.7
        );
      }
    }

    // 起券圆
    const springRing: P2[] = [];
    for (let i = 0; i <= 96; i++) {
      const th = (Math.PI * 2 * i) / 96;
      springRing.push(sp(model.springRadius * Math.cos(th), model.springRadius * Math.sin(th)));
    }
    this.polyline(springRing, THEME.spring, 1.6, true);

    // 砖编号（仅最下层与当前开关）
    if (params.showNumbers) {
      const bottom = model.courses[0];
      for (const b of bottom.bricks) {
        const p = sp(b.center.x, b.center.y);
        this.label(b.ringIndex + 1 + '', p, THEME.text, 8);
      }
    }

    // 剖切迹线 y = cutPosition（贯穿墓室的红线 + 拖动手柄）
    const cutY = params.cutPosition;
    const a = sp(-hx * 1.05, cutY);
    const b = sp(hx * 1.05, cutY);
    this.gfx.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ color: THEME.cut, width: 2, alpha: 0.95 });
    const handle = sp(0, cutY);
    this.gfx.circle(handle.x, handle.y, 7).fill({ color: THEME.cut }).stroke({ color: 0xffffff, width: 1.5 });
    this.label(`切口 ${(cutY * MM_PER_M).toFixed(0)}`, { x: handle.x, y: handle.y - 16 }, THEME.cut, 10);

    // 尺寸标注：墓室净宽
    if (params.showDimensions) {
      const d0 = sp(-hx, -hy);
      const d1 = sp(hx, -hy);
      this.dimensionLine({ x: d0.x, y: d0.y + 22 }, { x: d1.x, y: d1.y + 22 }, `${(params.roomLengthX * MM_PER_M).toFixed(0)}`);
    }

    // 方位标注
    this.label('北', sp(0, hy * 1.08), THEME.dim, 12);
    this.label('南', sp(0, -hy * 1.08), THEME.dim, 12);
    this.label('东（墓道）', sp(hx * 1.12, 0), THEME.dim, 11);
    this.label('西', sp(-hx * 1.12, 0), THEME.dim, 11);
  }
}
