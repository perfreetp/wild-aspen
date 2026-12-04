// PixiJS v8 舞台视图：mm 世界坐标渲染 + 相机 + 全部指针交互
import { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import type { FederatedPointerEvent } from 'pixi.js';
import { store } from '../lib/store.svelte';
import type { ImageLayer, Vec } from '../lib/types';
import { THEME } from '../lib/theme';
import {
  bodyOutline,
  headOutline,
  neckOutline,
  stringLines,
  midpoint,
  dist,
  sub,
  boundsOf,
  sideLabelPlacement,
} from '../lib/geometry';
import { axisInfo, positionGapRows } from '../lib/layout';
import { imageWorldToPixel } from '../lib/image';
import type { ViewControls } from '../lib/viewApi';

const MIN_ZOOM = 0.12;
const MAX_ZOOM = 10;

type DragState =
  | { kind: 'pan'; sx: number; sy: number; camX: number; camY: number; moved: boolean }
  | { kind: 'locator'; which: 'nut' | 'bridge'; off: Vec; moved: boolean }
  | { kind: 'point'; id: string; off: Vec; moved: boolean }
  | { kind: 'image'; id: string; last: Vec; moved: boolean };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class StageView {
  private host: HTMLElement;
  private app!: Application;
  private world!: Container;
  private gridG!: Graphics;
  private imgLayer!: Container;
  private outlineLayer!: Container;
  private stringLayer!: Container;
  private ghostLayer!: Container;
  private holeLayer!: Container;
  private posLayer!: Container;
  private labelLayer!: Container;
  private handleLayer!: Container;
  private hitLayer!: Container;
  private sprites = new Map<string, Sprite>();
  /** dataURL -> 已解码纹理（Pixi v8 的 Texture.from(字符串) 只查 Cache，需自行解码） */
  private textures = new Map<string, Texture>();
  private textureLoading = new Set<string>();
  private cam = { zoom: 0.7, x: 0, y: 0 };
  private drag: DragState | null = null;
  private raf = 0;
  private unsub: (() => void) | null = null;
  private resizeObs: ResizeObserver | null = null;
  private destroyed = false;
  readonly controls: ViewControls;

  constructor(host: HTMLElement) {
    this.host = host;
    this.controls = {
      zoomIn: () => this.zoomAtCenter(1.25),
      zoomOut: () => this.zoomAtCenter(1 / 1.25),
      fit: () => this.fitView(),
      reset: () => this.fitView(),
    };
  }

  async init(): Promise<void> {
    const app = new Application();
    await app.init({
      resizeTo: this.host,
      backgroundAlpha: 0,
      antialias: true,
      resolution: Math.min(2, window.devicePixelRatio || 1),
      autoDensity: true,
      powerPreference: 'high-performance',
    });
    this.app = app;
    app.canvas.style.display = 'block';
    app.canvas.style.touchAction = 'none';
    app.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.host.appendChild(app.canvas);

    this.world = new Container();
    app.stage.addChild(this.world);

    this.gridG = new Graphics();
    this.gridG.eventMode = 'none';
    this.world.addChild(this.gridG);

    this.imgLayer = new Container();
    this.outlineLayer = new Container();
    this.stringLayer = new Container();
    this.ghostLayer = new Container();
    this.holeLayer = new Container();
    this.posLayer = new Container();
    this.labelLayer = new Container();
    this.handleLayer = new Container();
    this.hitLayer = new Container();

    for (const l of [
      this.imgLayer,
      this.outlineLayer,
      this.stringLayer,
      this.ghostLayer,
      this.holeLayer,
      this.posLayer,
      this.labelLayer,
      this.handleLayer,
      this.hitLayer,
    ]) {
      this.world.addChild(l);
    }

    app.stage.eventMode = 'static';
    app.stage.on('pointerdown', this.onStageDown);
    app.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('pointermove', this.onWinMove);
    window.addEventListener('pointerup', this.onWinUp);
    window.addEventListener('pointercancel', this.onWinUp);

    this.resizeObs = new ResizeObserver(() => this.drawGrid());
    this.resizeObs.observe(this.host);

    this.unsub = store.subscribe(() => this.scheduleRender());
    this.applyCamera();
    this.render();
    this.fitView();
  }

  destroy(): void {
    this.destroyed = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.unsub?.();
    this.resizeObs?.disconnect();
    window.removeEventListener('pointermove', this.onWinMove);
    window.removeEventListener('pointerup', this.onWinUp);
    window.removeEventListener('pointercancel', this.onWinUp);
    this.app?.canvas.removeEventListener('wheel', this.onWheel);
    try {
      this.app?.destroy({ removeView: true });
    } catch {
      /* ignore */
    }
  }

  // ---------------- 相机 ----------------
  private canvasRect(): DOMRect {
    return this.app.canvas.getBoundingClientRect();
  }

  private screenToWorld(clientX: number, clientY: number): Vec {
    const r = this.canvasRect();
    const p = this.world.toLocal({ x: clientX - r.left, y: clientY - r.top });
    return { x: p.x, y: p.y };
  }

  private applyCamera(): void {
    this.world.position.set(this.cam.x, this.cam.y);
    this.world.scale.set(this.cam.zoom);
    store.setZoom(this.cam.zoom);
  }

  private zoomAt(clientX: number, clientY: number, factor: number): void {
    const r = this.canvasRect();
    const sx = clientX - r.left;
    const sy = clientY - r.top;
    const before = this.world.toLocal({ x: sx, y: sy });
    const z = clamp(this.cam.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    this.cam.zoom = z;
    this.cam.x = sx - before.x * z;
    this.cam.y = sy - before.y * z;
    this.applyCamera();
    this.drawGrid();
  }

  private zoomAtCenter(factor: number): void {
    const r = this.canvasRect();
    this.zoomAt(r.left + r.width / 2, r.top + r.height / 2, factor);
  }

  private contentBounds(): { minX: number; minY: number; maxX: number; maxY: number } {
    const s = store.state;
    const spec = s.spec;
    const polys = [bodyOutline(spec.body), neckOutline(spec.neck), headOutline(spec.neck)];
    const b = boundsOf(polys);
    const extra: Vec[] = [s.nut, s.bridge];
    for (const p of s.points) extra.push(p.pos, p.canonical);
    for (const p of extra) {
      b.minX = Math.min(b.minX, p.x);
      b.minY = Math.min(b.minY, p.y);
      b.maxX = Math.max(b.maxX, p.x);
      b.maxY = Math.max(b.maxY, p.y);
    }
    return b;
  }

  fitView(): void {
    if (!this.app) return;
    const b = this.contentBounds();
    const cw = this.host.clientWidth || 900;
    const ch = this.host.clientHeight || 640;
    const bw = Math.max(1, b.maxX - b.minX);
    const bh = Math.max(1, b.maxY - b.minY);
    const z = clamp(Math.min(cw / bw, ch / bh) * 0.94, MIN_ZOOM, MAX_ZOOM);
    this.cam.zoom = z;
    this.cam.x = cw / 2 - ((b.minX + b.maxX) / 2) * z;
    this.cam.y = ch / 2 - ((b.minY + b.maxY) / 2) * z;
    this.applyCamera();
    this.drawGrid();
    this.scheduleRender();
  }

  // ----------------  mm 网格 ----------------
  private drawGrid(): void {
    if (!this.gridG) return;
    const g = this.gridG;
    g.clear();
    const r = this.canvasRect();
    const tl = this.world.toLocal({ x: 0, y: 0 });
    const br = this.world.toLocal({ x: r.width, y: r.height });
    const x0 = Math.floor(Math.min(tl.x, br.x) / 10) * 10;
    const x1 = Math.ceil(Math.max(tl.x, br.x) / 10) * 10;
    const y0 = Math.floor(Math.min(tl.y, br.y) / 10) * 10;
    const y1 = Math.ceil(Math.max(tl.y, br.y) / 10) * 10;
    for (let x = x0; x <= x1; x += 10) {
      const major = x % 50 === 0;
      g.moveTo(x, y0).lineTo(x, y1).stroke({
        color: major ? THEME.gridMajor : THEME.gridMinor,
        width: major ? 1 / this.cam.zoom : 0.6 / this.cam.zoom,
        alpha: major ? 0.9 : 0.7,
      });
    }
    for (let y = y0; y <= y1; y += 10) {
      const major = y % 50 === 0;
      g.moveTo(x0, y).lineTo(x1, y).stroke({
        color: major ? THEME.gridMajor : THEME.gridMinor,
        width: major ? 1 / this.cam.zoom : 0.6 / this.cam.zoom,
        alpha: major ? 0.9 : 0.7,
      });
    }
    // 图纸中心线 x=0 与弦枕线 y=0
    g.moveTo(0, y0).lineTo(0, y1).stroke({ color: THEME.gridAxis, width: 1.4 / this.cam.zoom, alpha: 0.8 });
    g.moveTo(x0, 0).lineTo(x1, 0).stroke({ color: THEME.gridAxis, width: 1.4 / this.cam.zoom, alpha: 0.8 });
  }

  // ---------------- 渲染调度 ----------------
  private scheduleRender = (): void => {
    if (this.raf || this.destroyed) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      if (!this.destroyed) this.render();
    });
  };

  private clearLayer(layer: Container): void {
    layer.removeChildren().forEach((c) => c.destroy({ children: true }));
  }

  private tracePoly(g: Graphics, pts: Vec[]): void {
    if (pts.length === 0) return;
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
    g.closePath();
  }

  private makeText(text: string, x: number, y: number, size: number, color: number, anchor = 0.5): Text {
    const t = new Text({
      text,
      style: {
        fontFamily: '"Segoe UI","Microsoft YaHei",system-ui,sans-serif',
        fontSize: size,
        fontWeight: 600,
        fill: color,
        dropShadow: true,
        dropShadowColor: 0x05070f,
        dropShadowBlur: 4,
        dropShadowDistance: 0,
      },
    });
    t.anchor.set(anchor, 0.5);
    t.position.set(x, y);
    return t;
  }

  private render(): void {
    if (!this.app) return;
    const s = store.state;
    this.applyCamera();

    this.imgLayer.visible = s.layers.images.visible;
    this.imgLayer.alpha = s.layers.images.opacity;
    this.outlineLayer.visible = s.layers.outline.visible;
    this.outlineLayer.alpha = s.layers.outline.opacity;
    this.stringLayer.visible = s.layers.strings.visible;
    this.stringLayer.alpha = s.layers.strings.opacity;
    this.ghostLayer.visible = s.layers.ghosts.visible;
    this.ghostLayer.alpha = s.layers.ghosts.opacity;
    this.holeLayer.visible = s.layers.holes.visible;
    this.holeLayer.alpha = s.layers.holes.opacity;
    this.posLayer.visible = s.layers.positions.visible;
    this.posLayer.alpha = s.layers.positions.opacity;
    this.labelLayer.visible = s.layers.labels.visible;
    this.labelLayer.alpha = s.layers.labels.opacity;
    // 弦枕定位点手柄属于弦层，但始终画在最顶以避免被大音孔等遮挡
    this.handleLayer.visible = s.layers.strings.visible;
    this.handleLayer.alpha = s.layers.strings.opacity;

    this.app.canvas.style.cursor = this.drag
      ? this.drag.kind === 'pan' ? 'grabbing' : 'grabbing'
      : s.ui.tool === 'calibrate' ? 'crosshair'
      : s.ui.tool === 'image' ? 'default' : 'default';

    this.syncImages();
    this.clearLayer(this.outlineLayer);
    this.clearLayer(this.stringLayer);
    this.clearLayer(this.ghostLayer);
    this.clearLayer(this.holeLayer);
    this.clearLayer(this.posLayer);
    this.clearLayer(this.labelLayer);
    this.clearLayer(this.handleLayer);
    this.clearLayer(this.hitLayer);

    this.drawOutline();
    this.drawStrings();
    this.drawGhosts();
    this.drawHoles();
    this.drawPositions();
    this.drawLabels();
    this.drawHandles();
    this.buildHits();
    this.drawCalibration();
  }

  // ---------------- 底图精灵 ----------------
  /** 用 HTMLImageElement 解码 dataURL，再走 Texture.from(图片资源) 路径创建 Pixi 纹理 */
  private ensureTexture(img: ImageLayer): void {
    const cached = this.textures.get(img.dataUrl);
    const sp0 = this.sprites.get(img.id);
    if (cached) {
      if (sp0 && !sp0.destroyed && sp0.texture !== cached) sp0.texture = cached;
      return;
    }
    if (this.textureLoading.has(img.dataUrl)) return;
    this.textureLoading.add(img.dataUrl);
    const el = new Image();
    el.onload = () => {
      this.textureLoading.delete(img.dataUrl);
      if (this.destroyed) return;
      let tex: Texture | null = null;
      try {
        const t = Texture.from(el);
        if (t) tex = t;
      } catch {
        tex = null;
      }
      if (!tex) tex = Texture.EMPTY;
      this.textures.set(img.dataUrl, tex);
      const target = this.sprites.get(img.id);
      if (target && !target.destroyed) target.texture = tex;
    };
    el.onerror = () => {
      this.textureLoading.delete(img.dataUrl);
      store.toast(`底图「${img.name}」纹理解码失败`);
    };
    el.src = img.dataUrl;
  }

  private syncImages(): void {
    const s = store.state;
    const list = s.imagesByInstrument[s.instrumentId] ?? [];
    const alive = new Set<string>();
    for (const img of list) {
      alive.add(img.id);
      let sp = this.sprites.get(img.id);
      if (!sp) {
        sp = new Sprite();
        sp.eventMode = 'static';
        sp.cursor = 'move';
        sp.on('pointerdown', (e) => this.onImageDown(e, img.id));
        this.imgLayer.addChild(sp);
        this.sprites.set(img.id, sp);
      }
      sp.visible = img.visible;
      sp.alpha = img.opacity;
      sp.position.set(img.x, img.y);
      sp.scale.set(img.mmPerPx);
      sp.rotation = img.rotation;
      this.ensureTexture(img);
    }
    for (const [id, sp] of Array.from(this.sprites.entries())) {
      if (!alive.has(id)) {
        // 不销毁共享纹理缓存，仅移除精灵
        try {
          sp.destroy({ texture: false, textureSource: false } as never);
        } catch {
          sp.destroy();
        }
        this.sprites.delete(id);
      }
    }
  }

  private onImageDown(e: FederatedPointerEvent, id: string): void {
    const s = store.state;
    const ne = e.nativeEvent as PointerEvent;
    if (s.ui.tool === 'image') {
      e.stopPropagation();
      const w = this.screenToWorld(ne.clientX, ne.clientY);
      this.drag = { kind: 'image', id, last: w, moved: false };
      try {
        this.app.canvas.setPointerCapture(e.pointerId);
      } catch {
        /* noop */
      }
    } else {
      store.selectImage(id);
    }
  }

  // ---------------- 结构轮廓 ----------------
  private drawOutline(): void {
    const spec = store.state.spec;
    const shapes: { pts: Vec[]; fill: number; stroke: number; width: number }[] = [
      { pts: bodyOutline(spec.body), fill: THEME.outlineBodyFill, stroke: THEME.outlineStroke, width: 1.8 },
      { pts: neckOutline(spec.neck), fill: THEME.outlineNeckFill, stroke: THEME.outlineStroke, width: 1.4 },
      { pts: headOutline(spec.neck), fill: THEME.outlineHeadFill, stroke: THEME.outlineStroke, width: 1.4 },
    ];
    for (const sh of shapes) {
      const g = new Graphics();
      g.eventMode = 'none';
      this.tracePoly(g, sh.pts);
      g.fill({ color: sh.fill, alpha: 1 });
      g.stroke({ color: sh.stroke, width: sh.width, alpha: 0.95 });
      this.outlineLayer.addChild(g);
    }
  }

  // ---------------- 弦线 + 弦枕定位点 ----------------
  private drawStrings(): void {
    const s = store.state;
    const spec = s.spec;
    const ax = axisInfo(s);
    const g = new Graphics();
    g.eventMode = 'none';
    for (const l of stringLines(spec, s.nut, s.bridge)) {
      g.moveTo(l.a.x, l.a.y).lineTo(l.b.x, l.b.y);
    }
    g.stroke({ color: THEME.stringLine, width: 0.8, alpha: 0.85 });
    this.stringLayer.addChild(g);
  }

  // ---------------- 两个弦枕定位点（顶层手柄） ----------------
  private drawHandles(): void {
    const s = store.state;
    const ax = axisInfo(s);
    const handles: { p: Vec; color: number; label: string; lp: Vec }[] = [
      { p: s.nut, color: THEME.nut, label: '上弦枕', lp: { x: s.nut.x - ax.axis.x * 32, y: s.nut.y - ax.axis.y * 32 } },
      { p: s.bridge, color: THEME.bridge, label: '下弦枕/琴马', lp: { x: s.bridge.x + ax.axis.x * 38, y: s.bridge.y + ax.axis.y * 38 } },
    ];
    for (const h of handles) {
      const hg = new Graphics();
      hg.eventMode = 'none';
      // 外圈深色描边 + 亮色填充 + 白色光环，保证在任何底图/音孔上清晰
      hg.circle(h.p.x, h.p.y, 11).fill({ color: h.color }).stroke({ color: 0x0b1220, width: 2.5 });
      hg.circle(h.p.x, h.p.y, 15).stroke({ color: 0xffffff, width: 1.2, alpha: 0.55 });
      this.handleLayer.addChild(hg);
      this.handleLayer.addChild(this.makeText(h.label, h.lp.x, h.lp.y, 18, THEME.label));
    }
  }

  // ---------------- 虚影 ----------------
  private drawGhosts(): void {
    const s = store.state;
    const g = new Graphics();
    g.eventMode = 'none';
    for (const p of s.points) {
      if (!p.ghost || dist(p.ghost, p.pos) <= 2) continue;
      const r = p.group === 'sound-holes' ? Math.max(10, p.radius ?? 14) : 9;
      g.circle(p.ghost.x, p.ghost.y, r)
        .stroke({ color: THEME.ghost, width: 1.6, alpha: 0.95, lineDash: [7, 5] });
    }
    this.ghostLayer.addChild(g);
  }

  // ---------------- 音孔 ----------------
  private drawHoles(): void {
    const s = store.state;
    const selected = s.ui.selectedPointId;
    for (const p of s.points.filter((q) => q.group === 'sound-holes')) {
      const r = p.radius ?? 14;
      const g = new Graphics();
      g.eventMode = 'none';
      g.circle(p.pos.x, p.pos.y, r)
        .fill({ color: p.locked ? 0x3a2f12 : THEME.holeFill })
        .stroke({ color: p.locked ? THEME.locked : THEME.hole, width: p.locked ? 2.6 : 2.2, alpha: 0.95 });
      this.holeLayer.addChild(g);

      if (p.locked) {
        this.holeLayer.addChild(this.makeText('🔒', p.pos.x + r * 0.72, p.pos.y - r * 0.72, 14, THEME.locked));
      }
      this.holeLayer.addChild(
        this.makeText(p.label, p.pos.x, p.pos.y + r + 22, 16, p.locked ? THEME.locked : THEME.label),
      );
      if (p.id === selected) {
        const sg = new Graphics();
        sg.eventMode = 'none';
        sg.circle(p.pos.x, p.pos.y, r + 8).stroke({ color: THEME.selected, width: 2, alpha: 0.95 });
        this.holeLayer.addChild(sg);
      }
    }
  }

  // ---------------- 弦位标记 ----------------
  private drawPositions(): void {
    const s = store.state;
    const selected = s.ui.selectedPointId;
    const ax = axisInfo(s);
    for (const p of s.points.filter((q) => q.group === 'string-positions')) {
      const idx = Number(p.slotKey.split('-')[1] ?? 0);
      const g = new Graphics();
      g.eventMode = 'none';
      g.circle(p.pos.x, p.pos.y, 8)
        .fill({ color: p.locked ? 0x3a2f12 : THEME.positionFill })
        .stroke({ color: p.locked ? THEME.locked : THEME.position, width: p.locked ? 2.8 : 2, alpha: 1 });
      this.posLayer.addChild(g);

      if (p.locked) {
        const lockPos = { x: p.pos.x - ax.axis.x * 13, y: p.pos.y - ax.axis.y * 13 };
        this.posLayer.addChild(this.makeText('🔒', lockPos.x, lockPos.y, 12, THEME.locked));
      }
      // 标签沿弦轴法向交替到两侧，避免密集音位标签重叠
      const lp = sideLabelPlacement(p.pos, ax.perp, idx, 22);
      const label = this.makeText(p.label, lp.x, lp.y, 15, p.locked ? THEME.locked : THEME.label, lp.anchor === 'end' ? 1 : 0);
      this.posLayer.addChild(label);
      if (p.id === selected) {
        const sg = new Graphics();
        sg.eventMode = 'none';
        sg.circle(p.pos.x, p.pos.y, 13).stroke({ color: THEME.selected, width: 2, alpha: 0.95 });
        this.posLayer.addChild(sg);
      }
    }
  }

  // ---------------- 标注：间距 / 尺寸 ----------------
  private drawLabels(): void {
    const s = store.state;
    const ax = axisInfo(s);

    if (s.ui.showGapLabels) {
      const rows = positionGapRows(s);
      const posPoints = s.points
        .filter((p) => p.group === 'string-positions' && /^pos-\d+$/.test(p.slotKey))
        .sort((a, b) => Number(a.slotKey.split('-')[1]) - Number(b.slotKey.split('-')[1]));
      let prev = s.nut;
      rows.forEach((row, i) => {
        const p = posPoints[i];
        if (!p) return;
        const m = midpoint(prev, p.pos);
        const lp = { x: m.x - ax.perp.x * 46, y: m.y - ax.perp.y * 46 };
        this.labelLayer.addChild(this.makeText(`${row.gapMm.toFixed(1)}`, lp.x, lp.y, 11, THEME.gapText));
        prev = p.pos;
      });
    }

    if (s.ui.showDimensions) {
      // 有效弦长尺寸线
      const off = 60;
      const a = { x: s.nut.x + ax.perp.x * off, y: s.nut.y + ax.perp.y * off };
      const b = { x: s.bridge.x + ax.perp.x * off, y: s.bridge.y + ax.perp.y * off };
      const dg = new Graphics();
      dg.eventMode = 'none';
      dg.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ color: THEME.outlineDim, width: 1.1, alpha: 0.9, lineDash: [8, 6] });
      dg.moveTo(s.nut.x, s.nut.y).lineTo(a.x, a.y).stroke({ color: THEME.outlineDim, width: 0.9, alpha: 0.6 });
      dg.moveTo(s.bridge.x, s.bridge.y).lineTo(b.x, b.y).stroke({ color: THEME.outlineDim, width: 0.9, alpha: 0.6 });
      for (const t of [a, b]) {
        dg.moveTo(t.x - ax.axis.x * 7, t.y - ax.axis.y * 7)
          .lineTo(t.x + ax.axis.x * 7, t.y + ax.axis.y * 7)
          .stroke({ color: THEME.outlineDim, width: 1.2 });
      }
      this.labelLayer.addChild(dg);
      const mid = midpoint(s.nut, s.bridge);
      this.labelLayer.addChild(
        this.makeText(
          `有效弦长 ${ax.length.toFixed(1)} mm`,
          mid.x + ax.perp.x * (off + 24),
          mid.y + ax.perp.y * (off + 24),
          16,
          0xb9c6ec,
        ),
      );

      // 琴筒宽 / 长尺寸
      const body = s.spec.body;
      const yb = body.uStart + body.length;
      const yW = yb + 36;
      const wg = new Graphics();
      wg.eventMode = 'none';
      wg.moveTo(-body.width / 2, yW).lineTo(body.width / 2, yW).stroke({ color: THEME.outlineDim, width: 1, alpha: 0.85 });
      wg.moveTo(-body.width / 2, yb).lineTo(-body.width / 2, yW + 6).stroke({ color: THEME.outlineDim, width: 0.8, alpha: 0.5 });
      wg.moveTo(body.width / 2, yb).lineTo(body.width / 2, yW + 6).stroke({ color: THEME.outlineDim, width: 0.8, alpha: 0.5 });
      this.labelLayer.addChild(wg);
      this.labelLayer.addChild(this.makeText(`琴筒宽 ${body.width}`, 0, yW + 20, 14, THEME.labelSub));

      const xL = -body.width / 2 - 38;
      const yc = body.uStart + body.length / 2;
      const lg = new Graphics();
      lg.eventMode = 'none';
      lg.moveTo(xL, body.uStart).lineTo(xL, yb).stroke({ color: THEME.outlineDim, width: 1, alpha: 0.85 });
      lg.moveTo(xL - 6, body.uStart).lineTo(-body.width / 2, body.uStart).stroke({ color: THEME.outlineDim, width: 0.8, alpha: 0.5 });
      lg.moveTo(xL - 6, yb).lineTo(-body.width / 2, yb).stroke({ color: THEME.outlineDim, width: 0.8, alpha: 0.5 });
      this.labelLayer.addChild(lg);
      const lt = this.makeText(`琴筒长 ${body.length}`, xL - 16, yc, 14, THEME.labelSub);
      lt.rotation = -Math.PI / 2;
      this.labelLayer.addChild(lt);
    }
  }

  // ---------------- 命中区 ----------------
  private addHit(x: number, y: number, r: number, onDown: (e: FederatedPointerEvent) => void): void {
    const g = new Graphics();
    g.circle(x, y, r).fill({ color: 0xffffff, alpha: 0.001 });
    g.eventMode = 'static';
    g.cursor = 'pointer';
    g.on('pointerdown', (e) => {
      e.stopPropagation();
      onDown(e);
    });
    this.hitLayer.addChild(g);
  }

  private buildHits(): void {
    const s = store.state;
    // 两个弦枕定位点
    this.addHit(s.nut.x, s.nut.y, 22, (e) => this.beginLocatorDrag('nut', e));
    this.addHit(s.bridge.x, s.bridge.y, 22, (e) => this.beginLocatorDrag('bridge', e));
    // 全部自动/手工点
    for (const p of s.points) {
      const r = p.group === 'sound-holes' ? Math.max(22, (p.radius ?? 14) + 8) : 20;
      this.addHit(p.pos.x, p.pos.y, r, (e) => this.beginPointDrag(p.id, e));
    }
  }

  private drawCalibration(): void {
    const cal = store.state.ui.calibration;
    if (!cal) return;
    const g = new Graphics();
    g.eventMode = 'none';
    const mark = (p: Vec) => {
      g.circle(p.x, p.y, 11).stroke({ color: THEME.calib, width: 2.2 });
      g.moveTo(p.x - 16, p.y).lineTo(p.x + 16, p.y).stroke({ color: THEME.calib, width: 1.6 });
      g.moveTo(p.x, p.y - 16).lineTo(p.x, p.y + 16).stroke({ color: THEME.calib, width: 1.6 });
    };
    mark(cal.p1World);
    const c2 = cal as { p2World?: Vec };
    if (c2.p2World) {
      g.moveTo(cal.p1World.x, cal.p1World.y).lineTo(c2.p2World.x, c2.p2World.y)
        .stroke({ color: THEME.calib, width: 1.4, alpha: 0.8, lineDash: [6, 5] });
      mark(c2.p2World);
    }
    this.hitLayer.addChild(g);
  }

  // ---------------- 交互事件 ----------------
  private onStageDown = (e: FederatedPointerEvent): void => {
    const s = store.state;
    const ne = e.nativeEvent as PointerEvent;
    if (s.ui.tool === 'calibrate') {
      if (!s.ui.selectedImageId) return;
      const img = s.imagesByInstrument[s.instrumentId]?.find((i) => i.id === s.ui.selectedImageId);
      if (!img) return;
      const w = this.screenToWorld(ne.clientX, ne.clientY);
      store.recordCalibPoint(w, imageWorldToPixel(img, w));
      e.stopPropagation();
      return;
    }
    if (ne.button === 0 || ne.button === 1) {
      this.drag = { kind: 'pan', sx: ne.clientX, sy: ne.clientY, camX: this.cam.x, camY: this.cam.y, moved: false };
    }
  };

  private beginLocatorDrag(which: 'nut' | 'bridge', e: FederatedPointerEvent): void {
    const ne = e.nativeEvent as PointerEvent;
    const target = which === 'nut' ? store.state.nut : store.state.bridge;
    const w = this.screenToWorld(ne.clientX, ne.clientY);
    this.drag = { kind: 'locator', which, off: sub(w, target), moved: false };
    try {
      this.app.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
  }

  private beginPointDrag(id: string, e: FederatedPointerEvent): void {
    const p = store.state.points.find((q) => q.id === id);
    if (!p) return;
    store.beginPointDrag(id);
    const ne = e.nativeEvent as PointerEvent;
    const w = this.screenToWorld(ne.clientX, ne.clientY);
    this.drag = { kind: 'point', id, off: sub(w, p.pos), moved: false };
    try {
      this.app.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015));
  };

  private onWinMove = (ev: PointerEvent): void => {
    if (!this.drag) {
      if (this.app && ev.target === this.app.canvas) {
        const w = this.screenToWorld(ev.clientX, ev.clientY);
        store.setCursor({ x: Math.round(w.x * 10) / 10, y: Math.round(w.y * 10) / 10 });
      }
      return;
    }
    const d = this.drag;
    if (d.kind === 'pan') {
      const dx = ev.clientX - d.sx;
      const dy = ev.clientY - d.sy;
      if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
      this.cam.x = d.camX + dx;
      this.cam.y = d.camY + dy;
      this.applyCamera();
      this.drawGrid();
    } else if (d.kind === 'locator') {
      const w = this.screenToWorld(ev.clientX, ev.clientY);
      const p = { x: w.x - d.off.x, y: w.y - d.off.y };
      const cur = store.state[d.which];
      if (!d.moved && dist(p, cur) > 1.5) d.moved = true;
      store.setLocator(d.which, p);
    } else if (d.kind === 'point') {
      const w = this.screenToWorld(ev.clientX, ev.clientY);
      const p = { x: w.x - d.off.x, y: w.y - d.off.y };
      const pt = store.state.points.find((q) => q.id === d.id);
      if (!d.moved && pt && dist(p, pt.pos) > 1.5) d.moved = true;
      store.movePoint(d.id, p);
    } else if (d.kind === 'image') {
      const w = this.screenToWorld(ev.clientX, ev.clientY);
      const dx = w.x - d.last.x;
      const dy = w.y - d.last.y;
      d.last = w;
      if (Math.abs(dx) + Math.abs(dy) > 0.001) d.moved = true;
      const img = store.state.imagesByInstrument[store.state.instrumentId]?.find((i) => i.id === d.id);
      if (img) store.updateImage(d.id, { x: img.x + dx, y: img.y + dy });
    }
  };

  private onWinUp = (): void => {
    const d = this.drag;
    this.drag = null;
    if (this.app) this.app.canvas.style.cursor = '';
    if (d && d.kind === 'point') {
      store.endPointDrag(d.id, d.moved);
    }
  };
}
