import { Application, Container, Graphics, Text } from 'pixi.js';
import type { AppStore } from '../store';
import { Transform, boundsOf, type P2 } from '../projection';

/** 线图配色（深色底 + 工程线色，接近描图底图观感） */
export const THEME = {
  background: 0x11151c,
  brick: 0xd8dee9,
  brickCut: 0xffd166, // 切面截断砖
  joint: 0x88c0d0,
  wall: 0xa3b1c2,
  spring: 0x81a1c1,
  cut: 0xef4444,
  text: 0xe5e9f0,
  dim: 0x9aa7bd,
  warn: 0xff6b6b,
  crown: 0xbf7fff,
  ground: 0x6b7686
};

/**
 * PixiJS 视图基类：管理应用、坐标系自适应与通用绘制原语。
 * 子类实现 redraw()，由 store 的 change 事件触发。
 */
export abstract class BaseView {
  readonly store: AppStore;
  app: Application | null = null;
  root: Container;
  gfx: Graphics;
  labels: Container;
  transform: Transform;
  protected width = 800;
  protected height = 600;
  private unsubscribe: (() => void) | null = null;
  private resizeObserver: ResizeObserver | null = null;
  protected host: HTMLElement;

  constructor(host: HTMLElement, store: AppStore) {
    this.host = host;
    this.store = store;
    this.root = new Container();
    this.gfx = new Graphics();
    this.labels = new Container();
    this.root.addChild(this.gfx, this.labels);
    this.transform = new Transform();
  }

  async init(): Promise<void> {
    this.app = new Application();
    await this.app.init({
      width: this.host.clientWidth || 800,
      height: this.host.clientHeight || 600,
      background: THEME.background,
      antialias: true,
      resolution: window.devicePixelRatio || 1,
      autoDensity: true
    });
    this.host.appendChild(this.app.canvas);
    this.app.stage.addChild(this.root);
    this.width = this.app.renderer.width / (window.devicePixelRatio || 1);
    this.height = this.app.renderer.height / (window.devicePixelRatio || 1);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.host);

    this.unsubscribe = this.store.subscribe(() => this.scheduleRedraw());
    this.redraw();
  }

  private redrawQueued = false;
  protected scheduleRedraw(): void {
    if (this.redrawQueued || !this.app) return;
    this.redrawQueued = true;
    // 合并同一帧内的多次参数变更
    this.app.ticker.addOnce(() => {
      this.redrawQueued = false;
      this.redraw();
    });
  }

  protected handleResize(): void {
    if (!this.app) return;
    const w = this.host.clientWidth || 800;
    const h = this.host.clientHeight || 600;
    this.app.renderer.resize(w, h);
    this.width = w / (window.devicePixelRatio || 1);
    this.height = h / (window.devicePixelRatio || 1);
    this.redraw();
  }

  /** 按世界点包围盒自适应缩放并居中，留边距 */
  protected fitTo(worldPoints: P2[], margin = 48): void {
    if (worldPoints.length === 0) return;
    const b = boundsOf(worldPoints);
    const w = Math.max(1e-6, b.maxX - b.minX);
    const h = Math.max(1e-6, b.maxY - b.minY);
    const scale = Math.min((this.width - margin * 2) / w, (this.height - margin * 2) / h);
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    this.transform = new Transform(
      scale,
      this.width / 2 - cx * scale,
      this.height / 2 + cy * scale // 屏幕 y 翻转后的居中偏移
    );
  }

  protected clear(): void {
    this.gfx.clear();
    this.labels.removeChildren().forEach((c) => c.destroy());
  }

  protected polyline(pts: P2[], color: number, width = 1.2, closed = false, alpha = 1): void {
    if (pts.length < 2) return;
    const g = this.gfx;
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
    if (closed) g.closePath();
    g.stroke({ color, width, alpha });
  }

  protected polygon(pts: P2[], fillColor: number, fillAlpha: number, lineColor: number, lineWidth = 1): void {
    if (pts.length < 3) return;
    const g = this.gfx;
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
    g.closePath();
    g.fill({ color: fillColor, alpha: fillAlpha });
    g.stroke({ color: lineColor, width: lineWidth });
  }

  /** 剖面材料符号：在多边形内画 45° 等距斜线（屏幕像素间距 spacing） */
  protected hatch(pts: P2[], color: number, alpha = 0.6, spacing = 7): void {
    if (pts.length < 3) return;
    const minX = Math.min(...pts.map((p) => p.x));
    const maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y));
    const maxY = Math.max(...pts.map((p) => p.y));
    // 45° 直线族 y = x + k，覆盖包围盒对角范围
    for (let k = minY - maxX - spacing; k < maxY - minX + spacing; k += spacing) {
      const hits: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        const d = (b.y - b.x) - (a.y - a.x);
        if (Math.abs(d) < 1e-9) continue;
        const t = (k - (a.y - a.x)) / d;
        if (t >= 0 && t <= 1) hits.push(a.x + t * (b.x - a.x));
      }
      hits.sort((u, v) => u - v);
      for (let i = 0; i + 1 < hits.length; i += 2) {
        const x1 = hits[i];
        const x2 = hits[i + 1];
        this.gfx
          .moveTo(x1, x1 + k)
          .lineTo(x2, x2 + k)
          .stroke({ color, width: 0.6, alpha });
      }
    }
  }

  protected label(text: string, at: P2, color = THEME.text, size = 10): void {
    const t = new Text({
      text,
      style: { fill: color, fontSize: size, fontFamily: 'ui-monospace, Menlo, Consolas, monospace' }
    });
    t.anchor.set(0.5, 0.5);
    t.position.set(at.x, at.y);
    this.labels.addChild(t);
  }

  protected dimensionLine(from: P2, to: P2, text: string, color = THEME.dim): void {
    const g = this.gfx;
    g.moveTo(from.x, from.y).lineTo(to.x, to.y).stroke({ color, width: 0.8, alpha: 0.9 });
    // 两端短斜线
    const ang = Math.atan2(to.y - from.y, to.x - from.x);
    const tick = 5;
    for (const p of [from, to]) {
      g.moveTo(p.x - Math.cos(ang - 0.4) * tick, p.y - Math.sin(ang - 0.4) * tick)
        .lineTo(p.x + Math.cos(ang - 0.4) * tick, p.y + Math.sin(ang - 0.4) * tick)
        .stroke({ color, width: 0.8 });
    }
    const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
    this.label(text, { x: mid.x, y: mid.y - 8 }, color, 9);
  }

  abstract redraw(): void;

  destroy(): void {
    this.unsubscribe?.();
    this.resizeObserver?.disconnect();
    this.app?.destroy(true);
    this.app = null;
  }
}
