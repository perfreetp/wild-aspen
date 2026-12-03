/**
 * <pixi-stage>：PixiJS v8 舞台自定义元素。
 * 消费 store 中的 ViewScene（由 core/scenes-* 构建），把 DrawItem 批量绘制到
 * 一个 Graphics + Text 层；支持滚轮缩放、空白拖动平移、平面红线切口拖动、
 * 砖块悬停高亮与点选；并提供 PNG 抓取导出。
 */
import { Application, Graphics, Container, Text } from 'pixi.js';
import { store } from '../ui/store';
import type { ViewScene, DrawItem, HitBrick } from '../core/types';
import { buildSceneFor } from '../core/scenes-index';

const PAPER = 0xf8f5ec;

interface RGB { color: number; alpha: number }

function parseColor(c?: string): RGB {
  if (!c) return { color: 0x26303f, alpha: 1 };
  const s = c.trim();
  if (s.startsWith('#')) {
    let hex = s.slice(1);
    if (hex.length === 3) hex = hex.split('').map((ch) => ch + ch).join('');
    const n = parseInt(hex.slice(0, 6), 16);
    return { color: Number.isNaN(n) ? 0x26303f : n, alpha: 1 };
  }
  const m = s.match(/rgba?\(([^)]+)\)/i);
  if (m) {
    const parts = m[1].split(',').map((v) => parseFloat(v.trim()));
    const [r, g, b] = parts;
    const a = parts[3] ?? 1;
    return { color: (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b), alpha: a };
  }
  return { color: 0x26303f, alpha: 1 };
}

function pointInPoly(x: number, y: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointToSegmentDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy || 1;
  let t = ((px - x1) * dx + (py - y1) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}

export class PixiStage extends HTMLElement {
  private app: Application | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private world = new Container();
  private vector = new Graphics();
  /** 屏幕空间文字层：不随 world 缩放，字号按当前比例换算为像素，保证中文标注清晰 */
  private screenText = new Container();
  private hoverG = new Graphics();
  private textEntries: Array<{
    t: Text; x: number; y: number; size: number;
    anchorX: number; anchorY: number; rotate: number;
  }> = [];
  private lastTextScale = -1;
  private scene: ViewScene | null = null;
  private ro: ResizeObserver | null = null;
  private unsub: (() => void) | null = null;
  private raf = 0;
  private destroyed = false;
  private lastView = '';
  private lastFitToken = 0;
  private hoverId: string | null = null;

  // 视图变换（设计坐标米 -> 屏幕像素）
  private scale = 100;
  private tx = 0;
  private ty = 0;

  // 指针交互
  private mode: 'none' | 'pan' | 'cut' | 'click' = 'none';
  private pointerStart = { x: 0, y: 0 };
  private panStart = { tx: 0, ty: 0 };
  private moved = false;
  private pointerDesign: [number, number] = [0, 0];

  connectedCallback(): void {
    if (this.canvas) return;
    this.classList.add('pixi-stage-host');
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'pixi-canvas';
    this.canvas.style.touchAction = 'none';
    this.appendChild(this.canvas);

    this.initApp();
    this.bindPointer();

    this.ro = new ResizeObserver(() => this.handleResize());
    this.ro.observe(this);

    this.unsub = store.subscribe(() => this.scheduleRender());
    this.lastFitToken = store.state.fitToken;
  }

  disconnectedCallback(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    this.unsub?.();
    this.unbindPointer();
    if (this.app) {
      try {
        this.app.destroy({ removeView: false });
      } catch {
        /* ignore */
      }
      this.app = null;
    }
  }

  private async initApp(): Promise<void> {
    if (!this.canvas) return;
    try {
      const app = new Application();
      await app.init({
        canvas: this.canvas,
        antialias: true,
        background: '#f8f5ec',
        backgroundAlpha: 1,
        resolution: Math.min(2, window.devicePixelRatio || 1),
        autoDensity: false,
        powerPreference: 'high-performance',
      });
      if (this.destroyed) {
        app.destroy({ removeView: false });
        return;
      }
      this.app = app;
      app.stage.addChild(this.world);
      this.world.addChild(this.vector);
      this.world.addChild(this.hoverG);
      app.stage.addChild(this.screenText);
      this.handleResize();
      this.scheduleRender();
    } catch (err) {
      console.error('[pixi-stage] init failed', err);
      store.toast('PixiJS 初始化失败，请检查浏览器 WebGL 支持', 'bad', 6000);
    }
  }

  private handleResize(): void {
    if (!this.app || !this.canvas) return;
    const w = Math.max(200, this.clientWidth);
    const h = Math.max(200, this.clientHeight);
    this.app.renderer.resize(w, h);
    this.fitView();
  }

  /** 计算当前场景的适应变换 */
  private fitView(): void {
    if (!this.scene || !this.app) return;
    const b = this.scene.bounds;
    const bw = Math.max(0.5, b.maxX - b.minX);
    const bh = Math.max(0.5, b.maxY - b.minY);
    const cw = this.clientWidth || 800;
    const ch = this.clientHeight || 600;
    // 底部预留 64px 给浮动切口滑块条，场景在上方区域内居中
    const availH = Math.max(280, ch - 64);
    const s = Math.min(cw / bw, availH / bh) * 0.94;
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    this.scale = s;
    this.tx = cw / 2 - cx * s;
    this.ty = availH / 2 - cy * s;
    this.applyTransform();
  }

  private applyTransform(): void {
    this.world.scale.set(this.scale);
    this.world.position.set(this.tx, this.ty);
    this.syncScreenTexts();
  }

  private scheduleRender(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.render();
    });
  }

  private currentScene(): ViewScene {
    const s = store.state;
    return buildSceneFor(s.view, store.model, s.selectedId);
  }

  private render(): void {
    if (!this.app) return;
    const scene = this.currentScene();
    this.scene = scene;
    if (scene.view !== this.lastView || store.state.fitToken !== this.lastFitToken) {
      this.lastView = scene.view;
      this.lastFitToken = store.state.fitToken;
      this.fitView();
    }
    this.drawScene(scene);
    this.drawHover();
    this.applyTransform();
  }

  private clearLayers(): void {
    this.vector.clear();
    this.hoverG.clear();
    this.screenText.removeChildren().forEach((t) => t.destroy());
    this.textEntries = [];
    this.lastTextScale = -1;
  }

  /** 设计坐标 -> 画布 CSS 像素坐标（world 变换的逆映射正向） */
  private toScreen(x: number, y: number): [number, number] {
    return [this.tx + x * this.scale, this.ty + y * this.scale];
  }

  /** 平移/缩放后同步屏幕文字位置与字号 */
  private syncScreenTexts(): void {
    const scaleChanged = Math.abs(this.scale - this.lastTextScale) > 0.5;
    for (const e of this.textEntries) {
      const [sx, sy] = this.toScreen(e.x, e.y);
      e.t.position.set(sx, sy);
      if (scaleChanged) {
        e.t.style.fontSize = Math.max(7, e.size * this.scale);
      }
    }
    if (scaleChanged) this.lastTextScale = this.scale;
  }

  private drawScene(scene: ViewScene): void {
    this.clearLayers();
    const g = this.vector;
    for (const it of scene.items) {
      switch (it.kind) {
        case 'line':
          this.drawLine(g, it.x1, it.y1, it.x2, it.y2, it);
          break;
        case 'polyline':
          this.drawPoly(g, it.points, !!it.close, it);
          break;
        case 'rect':
          this.drawRect(g, it);
          break;
        case 'circle': {
          const c = parseColor(it.color);
          g.circle(it.x, it.y, it.r);
          if (it.fill) { const f = parseColor(it.fill); g.fill({ color: f.color, alpha: f.alpha * (it.opacity ?? 1) }); }
          g.stroke({ width: it.width ?? 0.006, color: c.color, alpha: c.alpha * (it.opacity ?? 1) });
          break;
        }
        case 'marker':
          this.drawMarker(g, it);
          break;
        case 'text':
          this.drawText(it);
          break;
      }
    }
  }

  private strokeStyle(it: { color?: string; width?: number; opacity?: number }) {
    const c = parseColor(it.color);
    return { width: it.width ?? 0.006, color: c.color, alpha: c.alpha * (it.opacity ?? 1), join: 'round' as const, cap: 'round' as const };
  }

  private drawLine(g: Graphics, x1: number, y1: number, x2: number, y2: number, it: Extract<DrawItem, { kind: 'line' }>): void {
    if (it.dash && it.dash.length) {
      this.dashSegments([[x1, y1], [x2, y2]], false, it.dash).forEach((seg) => {
        g.moveTo(seg[0][0], seg[0][1]).lineTo(seg[1][0], seg[1][1]);
      });
      g.stroke(this.strokeStyle(it));
    } else {
      g.moveTo(x1, y1).lineTo(x2, y2).stroke(this.strokeStyle(it));
    }
  }

  private drawPoly(g: Graphics, pts: Array<[number, number]>, close: boolean, it: Extract<DrawItem, { kind: 'polyline' }>): void {
    if (pts.length < 2) return;
    if (it.fill && !it.dash) {
      g.poly(pts.flat(), close);
      const f = parseColor(it.fill);
      g.fill({ color: f.color, alpha: f.alpha * (it.opacity ?? 1) });
    }
    if (it.dash && it.dash.length) {
      this.dashSegments(pts, close, it.dash).forEach((seg) => {
        g.moveTo(seg[0][0], seg[0][1]).lineTo(seg[1][0], seg[1][1]);
      });
      g.stroke(this.strokeStyle(it));
    } else {
      g.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
      if (close) g.closePath();
      g.stroke(this.strokeStyle(it));
    }
  }

  private drawRect(g: Graphics, it: Extract<DrawItem, { kind: 'rect' }>): void {
    g.rect(it.x, it.y, it.w, it.h);
    if (it.fill) {
      const f = parseColor(it.fill);
      g.fill({ color: f.color, alpha: f.alpha * (it.opacity ?? 1) });
    }
    if (it.dash && it.dash.length) {
      const pts: Array<[number, number]> = [[it.x, it.y], [it.x + it.w, it.y], [it.x + it.w, it.y + it.h], [it.x, it.y + it.h]];
      this.dashSegments(pts, true, it.dash).forEach((seg) => {
        g.moveTo(seg[0][0], seg[0][1]).lineTo(seg[1][0], seg[1][1]);
      });
      g.stroke(this.strokeStyle(it));
    } else {
      g.stroke(this.strokeStyle(it));
    }
  }

  private drawMarker(g: Graphics, it: Extract<DrawItem, { kind: 'marker' }>): void {
    const c = parseColor(it.color);
    const w = it.width ?? 0.01;
    const r = it.r;
    if (it.shape === 'dot') {
      g.circle(it.x, it.y, r).fill({ color: c.color, alpha: c.alpha });
    } else if (it.shape === 'square') {
      g.rect(it.x - r, it.y - r, 2 * r, 2 * r).fill({ color: c.color, alpha: c.alpha }).stroke({ width: w, color: c.color });
    } else if (it.shape === 'triangle') {
      g.poly([it.x, it.y - r, it.x + r * 0.9, it.y + r * 0.7, it.x - r * 0.9, it.y + r * 0.7], true)
        .fill({ color: c.color, alpha: c.alpha });
    } else {
      g.poly([it.x, it.y - r, it.x + r, it.y, it.x, it.y + r, it.x - r, it.y], true)
        .fill({ color: c.color, alpha: c.alpha }).stroke({ width: w, color: 0xffffff, alpha: 0.9 });
    }
  }

  private drawText(it: Extract<DrawItem, { kind: 'text' }>): void {
    const designSize = it.size ?? 0.12;
    const pxSize = Math.max(7, designSize * this.scale);
    const t = new Text({
      text: it.text,
      style: {
        fontFamily: '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", "SimSun", sans-serif',
        fontSize: pxSize,
        fill: it.color ?? '#111827',
        // Pixi 类型把 fontWeight 限定为字面量联合；运行时接受 400/600/700/800
        fontWeight: String(it.weight ?? 400) as '400' | '600' | '700' | '800',
        lineHeight: pxSize * 1.25,
        wordWrap: false,
        // 白色光晕：文字压在砖纹/线稿上时保持可读（Pixi v8 对象式描边）
        stroke: { color: '#ffffff', width: Math.max(1.5, pxSize * 0.18), join: 'round' as const },
      },
    });
    t.anchor.set(it.anchor === 'start' ? 0 : it.anchor === 'end' ? 1 : 0.5, it.baseline === 'top' ? 0 : it.baseline === 'bottom' ? 1 : 0.5);
    if (it.rotate) t.rotation = (it.rotate * Math.PI) / 180;
    const [sx, sy] = this.toScreen(it.x, it.y);
    t.position.set(sx, sy);
    t.eventMode = 'none';
    this.screenText.addChild(t);
    this.textEntries.push({
      t, x: it.x, y: it.y, size: designSize,
      anchorX: t.anchor.x, anchorY: t.anchor.y, rotate: it.rotate ?? 0,
    });
  }

  /** 沿折线按 dash 模式切出实线段（设计坐标） */
  private dashSegments(pts: Array<[number, number]>, close: boolean, dash: number[]): Array<[ [number, number], [number, number] ]> {
    const on = dash[0] ?? 0.1;
    const off = dash[1] ?? dash[0] ?? 0.1;
    const pattern = on + off;
    const segs: Array<[[number, number], [number, number]]> = [];
    const segCount = close ? pts.length : pts.length - 1;
    let dist = 0;
    const at = (a: [number, number], b: [number, number], t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    for (let i = 0; i < segCount; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 1e-9) continue;
      let traveled = 0;
      while (traveled < L - 1e-9) {
        const pos = (dist + traveled) % pattern;
        const isOn = pos < on;
        const span = isOn ? on - pos : pattern - pos;
        const step = Math.min(L - traveled, Math.max(1e-5, span + 1e-9));
        if (isOn && step > 1e-4) {
          segs.push([at(a, b, traveled / L), at(a, b, (traveled + step) / L)]);
        }
        traveled += step;
      }
      dist += L;
    }
    return segs;
  }

  private drawHover(): void {
    this.hoverG.clear();
    if (!this.hoverId || !this.scene) return;
    const hit = this.scene.hits.find((h) => h.id === this.hoverId);
    if (!hit) return;
    const g = this.hoverG;
    g.poly(hit.poly.flat(), true).fill({ color: 0xf59e0b, alpha: 0.28 }).stroke({ width: 0.012, color: 0xb45309, alpha: 0.95 });
  }

  // —— 坐标换算 ——
  private toDesign(clientX: number, clientY: number): [number, number] {
    const r = this.canvas!.getBoundingClientRect();
    const px = clientX - r.left;
    const py = clientY - r.top;
    return [(px - this.tx) / this.scale, (py - this.ty) / this.scale];
  }

  private hitCutHandle(d: [number, number]): boolean {
    const h = this.scene?.cutHandle;
    if (!h || store.state.view !== 'plan') return false;
    if (Math.hypot(d[0] - h.x, d[1] - h.y) <= h.r) return true;
    // 红线附近（整条线）
    const b = this.scene!.bounds;
    return Math.abs(d[0] - h.x) < 0.16 && d[1] > b.minY - 0.2 && d[1] < b.maxY + 0.2;
  }

  private hitBrick(d: [number, number]): HitBrick | null {
    if (!this.scene) return null;
    for (let i = this.scene.hits.length - 1; i >= 0; i--) {
      const h = this.scene.hits[i];
      if (pointInPoly(d[0], d[1], h.poly)) return h;
    }
    return null;
  }

  // —— 指针事件 ——
  private onPointerDown = (e: PointerEvent): void => {
    if (!this.canvas) return;
    this.canvas.setPointerCapture?.(e.pointerId);
    const d = this.toDesign(e.clientX, e.clientY);
    this.pointerDesign = d;
    this.pointerStart = { x: e.clientX, y: e.clientY };
    this.moved = false;
    if (this.hitCutHandle(d)) {
      this.mode = 'cut';
      this.canvas.style.cursor = 'ew-resize';
    } else {
      const hit = this.hitBrick(d);
      if (hit) {
        this.mode = 'click';
        store.select(hit.id);
      } else {
        this.mode = 'pan';
        this.panStart = { tx: this.tx, ty: this.ty };
        this.canvas.style.cursor = 'grabbing';
      }
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.canvas) return;
    const d = this.toDesign(e.clientX, e.clientY);
    this.pointerDesign = d;
    const dxPx = e.clientX - this.pointerStart.x;
    const dyPx = e.clientY - this.pointerStart.y;
    if (Math.abs(dxPx) + Math.abs(dyPx) > 4) this.moved = true;

    if (this.mode === 'cut') {
      const lim = store.state.params.chamberWidth / 2;
      const y = Math.max(-lim, Math.min(lim, d[0])); // 平面设计 x = 世界 Y = cutY
      store.patchParams({ cutY: Math.round(y * 1000) / 1000 });
    } else if (this.mode === 'pan') {
      this.tx = this.panStart.tx + dxPx;
      this.ty = this.panStart.ty + dyPx;
      this.applyTransform();
    } else if (this.mode === 'none') {
      const h = this.hitCutHandle(d);
      const hit = h ? null : this.hitBrick(d);
      const newHover = hit?.id ?? null;
      if (newHover !== this.hoverId) {
        this.hoverId = newHover;
        this.drawHover();
      }
      this.canvas.style.cursor = h ? 'ew-resize' : hit ? 'pointer' : 'grab';
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.canvas) this.canvas.releasePointerCapture?.(e.pointerId);
    if (this.mode === 'click' && !this.moved) {
      // 选中已在 down 时设置
    }
    this.mode = 'none';
    if (this.canvas) this.canvas.style.cursor = 'grab';
  };

  private onWheel = (e: WheelEvent): void => {
    if (!this.canvas || !this.scene) return;
    e.preventDefault();
    const r = this.canvas.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    const d = [(px - this.tx) / this.scale, (py - this.ty) / this.scale] as [number, number];
    const factor = Math.exp(-e.deltaY * 0.0012);
    const newScale = Math.max(this.scale * 0.25, Math.min(this.scale * 12, this.scale * factor));
    const k = newScale / this.scale;
    this.scale = newScale;
    this.tx = px - d[0] * this.scale;
    this.ty = py - d[1] * this.scale;
    void k;
    this.applyTransform();
  };

  private onDblClick = (): void => {
    store.requestFit();
  };

  private bindPointer(): void {
    this.canvas?.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.canvas?.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas?.addEventListener('dblclick', this.onDblClick);
  }

  private unbindPointer(): void {
    this.canvas?.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.canvas?.removeEventListener('wheel', this.onWheel);
    this.canvas?.removeEventListener('dblclick', this.onDblClick);
  }

  /** 抓取当前舞台为 PNG 并下载 */
  async exportPNG(filename: string): Promise<void> {
    if (!this.app) {
      store.toast('渲染器尚未就绪', 'bad');
      return;
    }
    try {
      this.app.renderer.render(this.app.stage);
      const canvas = this.app.renderer.extract.canvas(this.app.stage) as HTMLCanvasElement;
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      store.toast('已导出当前视图 PNG 位图', 'ok');
    } catch (err) {
      console.error(err);
      store.toast('PNG 导出失败，可改用 SVG/DXF 线图导出', 'bad');
    }
  }
}

customElements.define('pixi-stage', PixiStage);
