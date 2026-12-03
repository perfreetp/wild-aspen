// Konva 地图舞台: 6 个明确顺序的图层做多层合成与遮挡:
// base(伪彩/对比合成位图) -> cold(冷值高亮) -> contour(分块描边) ->
// label(编号徽章) -> cut(切面线) -> ui(对比分割手柄)。
// 所有矢量节点坐标由同一套 240×180 网格经 fit 变换映射, 与 Three/切面/导出共用真值。
import Konva from 'konva';
import { engine } from '../core/engine';
import { DATA_W, DATA_H } from '../core/synth';
import { cutChord } from '../core/segment';
import type { CloudBlock } from '../core/types';

export class MapStage {
  readonly stage: Konva.Stage;
  private container: HTMLDivElement;
  private baseLayer = new Konva.Layer({ listening: true });
  private coldLayer = new Konva.Layer();
  private contourLayer = new Konva.Layer();
  private labelLayer = new Konva.Layer();
  private cutLayer = new Konva.Layer();
  private uiLayer = new Konva.Layer();

  private bgRect: Konva.Rect;
  private bgImage: Konva.Image;
  private coldImage: Konva.Image;
  private dividerGroup: Konva.Group;
  private dividerLine: Konva.Line;
  private dividerHit: Konva.Line;
  private dividerKnob: Konva.Circle;

  private contourNodes = new Map<string, Konva.Line[]>();
  private labelNodes = new Map<string, Konva.Group>();

  private scale = 1;
  private ox = 0;
  private oy = 0;
  private cw = 0;
  private ch = 0;
  private draggingDivider = false;
  private ro: ResizeObserver;
  private unsub: () => void;
  private disposed = false;

  constructor(container: HTMLDivElement) {
    this.container = container;
    this.stage = new Konva.Stage({ container, width: container.clientWidth || 800, height: container.clientHeight || 600 });

    this.bgRect = new Konva.Rect({ x: 0, y: 0, width: this.stage.width(), height: this.stage.height(), fill: '#070b16' });
    this.bgImage = new Konva.Image({ x: 0, y: 0, width: DATA_W, height: DATA_H, image: engine.pseudoCanvas ?? undefined, listening: false });
    this.coldImage = new Konva.Image({ x: 0, y: 0, width: DATA_W, height: DATA_H, image: engine.coldCanvas ?? undefined, listening: false, opacity: 1 });

    this.baseLayer.add(this.bgRect, this.bgImage);
    this.coldLayer.add(this.coldImage);

    // 对比分割线 + 加宽命中区 + 旋钮
    this.dividerLine = new Konva.Line({
      points: [0, 0, 0, 100], stroke: '#ffffff', strokeWidth: 2, listening: false,
      shadowColor: 'rgba(0,0,0,0.6)', shadowBlur: 4,
    });
    this.dividerHit = new Konva.Line({
      points: [0, 0, 0, 100], stroke: 'rgba(255,255,255,0)', strokeWidth: 22, hitStrokeWidth: 22, cursor: 'ew-resize',
    });
    this.dividerKnob = new Konva.Circle({ radius: 13, fill: '#ffffff', stroke: '#0ea5e9', strokeWidth: 3, shadowColor: 'rgba(0,0,0,0.45)', shadowBlur: 6 });
    const knobLabel = new Konva.Text({ text: '⇔', fontSize: 14, fontStyle: 'bold', fill: '#0369a1', width: 26, align: 'center', y: -8, listening: false });
    this.dividerGroup = new Konva.Group({ listening: true });
    this.dividerGroup.add(this.dividerLine, this.dividerHit, this.dividerKnob, knobLabel);
    this.uiLayer.add(this.dividerGroup);

    this.stage.add(this.baseLayer, this.coldLayer, this.contourLayer, this.labelLayer, this.cutLayer, this.uiLayer);

    // 给底层主画布打类名, 方便外部像素采样/自动化
    const firstCanvas = container.querySelector('canvas');
    if (firstCanvas) firstCanvas.classList.add('map-canvas');

    this.dividerHit.on('pointerdown', (e) => {
      e.cancelBubble = true;
      this.draggingDivider = true;
      this.container.style.cursor = 'ew-resize';
    });
    this.stage.on('pointermove', () => {
      if (!this.draggingDivider) return;
      const p = this.stage.getPointerPosition();
      if (!p) return;
      const pos = (p.x - this.ox) / (DATA_W * this.scale);
      engine.setCompare({ pos: Math.max(0.02, Math.min(0.98, pos)) });
    });
    this.stage.on('pointerup pointercancel', () => { this.draggingDivider = false; this.container.style.cursor = ''; });

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);

    this.unsub = engine.subscribe((e) => this.onEngineEvent(e));
    this.resize();
    this.refreshBaseImage();
    this.rebuildOverlays();
  }

  private onEngineEvent(e: string) {
    if (this.disposed) return;
    switch (e) {
      case 'ready':
        this.refreshBaseImage();
        this.rebuildOverlays();
        break;
      case 'colormap':
      case 'enhance':
        this.refreshBaseImage();
        break;
      case 'compare':
        this.refreshBaseImage();
        this.updateDivider();
        break;
      case 'blocks':
        this.rebuildContoursAndLabels();
        break;
      case 'select':
        this.applySelection();
        break;
      case 'slice':
        this.rebuildCutLine();
        break;
      case 'layers':
        this.applyLayerVisibility();
        break;
      case 'cold':
        this.coldImage.image(engine.coldCanvas ?? undefined);
        this.coldLayer.batchDraw();
        break;
      default:
        break;
    }
  }

  private fitTransform() {
    this.cw = this.container.clientWidth || 800;
    this.ch = this.container.clientHeight || 600;
    this.stage.size({ width: this.cw, height: this.ch });
    this.scale = Math.min(this.cw / DATA_W, this.ch / DATA_H);
    const dw = DATA_W * this.scale, dh = DATA_H * this.scale;
    this.ox = (this.cw - dw) / 2;
    this.oy = (this.ch - dh) / 2;
  }
  private sx(gx: number) { return this.ox + gx * this.scale; }
  private sy(gy: number) { return this.oy + gy * this.scale; }

  resize() {
    if (this.disposed) return;
    this.fitTransform();
    this.bgRect.width(this.cw); this.bgRect.height(this.ch);
    const dw = DATA_W * this.scale, dh = DATA_H * this.scale;
    this.bgImage.position({ x: this.ox, y: this.oy });
    this.bgImage.size({ width: dw, height: dh });
    this.coldImage.position({ x: this.ox, y: this.oy });
    this.coldImage.size({ width: dw, height: dh });
    this.updateDivider();
    this.rebuildContoursAndLabels();
    this.rebuildCutLine();
    this.batchAll();
  }

  private batchAll() {
    this.baseLayer.batchDraw();
    this.coldLayer.batchDraw();
    this.contourLayer.batchDraw();
    this.labelLayer.batchDraw();
    this.cutLayer.batchDraw();
    this.uiLayer.batchDraw();
  }

  private currentMapCanvas(): HTMLCanvasElement | null {
    if (!engine.layers.base) return null;
    if (engine.compare.enabled) return engine.compareCanvas;
    if (engine.enhance.enabled && (engine.enhance.edge > 0 || engine.enhance.tex > 0)) return engine.enhancedCanvas;
    return engine.pseudoCanvas;
  }

  private refreshBaseImage() {
    const c = this.currentMapCanvas();
    this.bgImage.image(c ?? undefined);
    this.bgImage.visible(!!c);
    this.applyLayerVisibility();
    this.updateDivider();
    this.baseLayer.batchDraw();
  }

  private applyLayerVisibility() {
    this.bgImage.visible(engine.layers.base && !!this.currentMapCanvas());
    this.bgRect.visible(engine.layers.base);
    this.coldImage.visible(engine.layers.coldHighlight && !!engine.coldCanvas);
    this.contourLayer.visible(engine.layers.contours);
    this.labelLayer.visible(engine.layers.labels);
    this.cutLayer.visible(engine.layers.cutLine);
    this.dividerGroup.visible(engine.compare.enabled);
    this.batchAll();
  }

  private updateDivider() {
    const dw = DATA_W * this.scale, dh = DATA_H * this.scale;
    const dx = this.ox + engine.compare.pos * dw;
    this.dividerLine.points([dx, this.oy, dx, this.oy + dh]);
    this.dividerHit.points([dx, this.oy, dx, this.oy + dh]);
    // 手柄放在分割线顶端, 避免压住地图中部的云块编号
    this.dividerKnob.radius(12);
    this.dividerKnob.position({ x: dx, y: this.oy + 15 });
    const label = this.dividerGroup.findOne('Text') as Konva.Text | undefined;
    if (label) label.position({ x: dx - 13, y: this.oy + 7 });
    this.uiLayer.batchDraw();
  }

  private rebuildOverlays() {
    this.rebuildContoursAndLabels();
    this.rebuildCutLine();
    this.applyLayerVisibility();
  }

  private clearLayer(layer: Konva.Layer) {
    layer.destroyChildren();
  }

  private rebuildContoursAndLabels() {
    this.clearLayer(this.contourLayer);
    this.clearLayer(this.labelLayer);
    this.contourNodes.clear();
    this.labelNodes.clear();

    for (const b of engine.blocks) {
      const lines: Konva.Line[] = [];
      for (const loop of b.loops) {
        const pts: number[] = [];
        for (const [gx, gy] of loop) pts.push(this.sx(gx), this.sy(gy));
        if (pts.length < 6) continue;
        const line = new Konva.Line({
          points: pts, closed: true, stroke: b.color, strokeWidth: 2,
          lineJoin: 'round', lineCap: 'round', hitStrokeWidth: 12,
          shadowColor: 'rgba(0,0,0,0.55)', shadowBlur: 2, shadowOffset: { x: 0, y: 1 },
        });
        line.on('click tap', (e) => { e.cancelBubble = true; engine.selectBlock(b.id); });
        line.on('pointerenter', () => { this.container.style.cursor = 'pointer'; });
        line.on('pointerleave', () => { this.container.style.cursor = ''; });
        this.contourLayer.add(line);
        lines.push(line);
      }
      this.contourNodes.set(b.id, lines);
      this.buildLabel(b);
    }
    this.applySelection();
    this.contourLayer.batchDraw();
    this.labelLayer.batchDraw();
  }

  private buildLabel(b: CloudBlock) {
    const text = `${b.id} ${b.minBt.toFixed(0)}K`;
    const fontSize = 12;
    const padX = 7, padY = 3;
    const tmp = document.createElement('canvas').getContext('2d')!;
    tmp.font = `bold ${fontSize}px "Microsoft YaHei",sans-serif`;
    const tw = tmp.measureText(text).width;
    const bw = tw + padX * 2 + 12;
    const bh = fontSize + padY * 2;
    // 位置: 质心, 做简单避让
    let lx = this.sx(b.centroid[0]) - bw / 2;
    let ly = this.sy(b.centroid[1]) - bh / 2 - 14;
    lx = Math.max(this.ox + 2, Math.min(this.ox + DATA_W * this.scale - bw - 2, lx));
    ly = Math.max(this.oy + 2, Math.min(this.oy + DATA_H * this.scale - bh - 2, ly));

    const group = new Konva.Group({ x: lx, y: ly, listening: true });
    const rect = new Konva.Rect({
      width: bw, height: bh, cornerRadius: 5,
      fill: 'rgba(7,12,26,0.82)', stroke: b.color, strokeWidth: 1.6,
      shadowColor: 'rgba(0,0,0,0.5)', shadowBlur: 4,
    });
    const dot = new Konva.Circle({ x: 9, y: bh / 2, radius: 4, fill: b.color, listening: false });
    const txt = new Konva.Text({
      x: 16, y: padY - 1, text, fontSize, fontStyle: 'bold', fill: '#f8fafc',
      fontFamily: '"Microsoft YaHei","PingFang SC",sans-serif', listening: false,
    });
    group.add(rect, dot, txt);
    group.on('click tap', (e) => { e.cancelBubble = true; engine.selectBlock(b.id); });
    group.on('pointerenter', () => { this.container.style.cursor = 'pointer'; });
    group.on('pointerleave', () => { this.container.style.cursor = ''; });
    this.labelLayer.add(group);
    this.labelNodes.set(b.id, group);
  }

  private applySelection() {
    const sel = engine.selectedId;
    for (const [id, lines] of this.contourNodes) {
      const on = id === sel;
      const b = engine.blocks.find((x) => x.id === id);
      for (const line of lines) {
        line.strokeWidth(on ? 4.5 : 2);
        line.shadowBlur(on ? 18 : 2);
        line.shadowColor(on && b ? b.color : 'rgba(0,0,0,0.55)');
        // 始终保留块色描边(与列表/三维/切面同色), 选中时加粗 + 彩色光晕做联动高亮
        line.stroke(b?.color || '#fff');
      }
      const g = this.labelNodes.get(id);
      if (g) {
        const rect = g.findOne('Rect') as Konva.Rect | undefined;
        if (rect) {
          rect.strokeWidth(on ? 3 : 1.6);
          rect.fill(on ? 'rgba(12,22,48,0.95)' : 'rgba(7,12,26,0.82)');
        }
      }
    }
    this.contourLayer.batchDraw();
    this.labelLayer.batchDraw();
  }

  private rebuildCutLine() {
    this.clearLayer(this.cutLayer);
    const ep = cutChord(DATA_W, DATA_H, engine.slice.angleDeg, engine.slice.pos);
    const p0 = [this.sx(ep.x0), this.sy(ep.y0)];
    const p1 = [this.sx(ep.x1), this.sy(ep.y1)];
    const line = new Konva.Line({
      points: [...p0, ...p1], stroke: '#e2e8f0', strokeWidth: 1.8, dash: [9, 6],
      shadowColor: '#38bdf8', shadowBlur: 6,
    });
    const endA = new Konva.Circle({ x: p0[0], y: p0[1], radius: 4, fill: '#e2e8f0' });
    const endB = new Konva.Circle({ x: p1[0], y: p1[1], radius: 4, fill: '#e2e8f0' });
    // 切面标签做成带底色的徽章, 放在弦起点内侧, 保证可读
    const tagText = '切面 A—A′';
    const tw = 88, th = 20;
    const tx = ep.x0 + ep.dx * 16;
    const ty = ep.y0 + ep.dy * 16;
    const tagX = this.sx(tx) - tw / 2;
    const tagY = this.sy(ty) - th / 2;
    const pill = new Konva.Rect({
      x: tagX, y: tagY, width: tw, height: th, cornerRadius: 6,
      fill: 'rgba(6,12,28,0.88)', stroke: '#7dd3fc', strokeWidth: 1.2,
    });
    const tag = new Konva.Text({
      x: tagX + 8, y: tagY + 3, text: tagText, fontSize: 12, fontStyle: 'bold',
      fill: '#e0f2fe', fontFamily: '"Microsoft YaHei",sans-serif',
    });
    this.cutLayer.add(line, endA, endB, pill, tag);
    this.cutLayer.visible(engine.layers.cutLine);
    this.cutLayer.batchDraw();
  }

  /** 导出用高清截图(含全部 Konva 图层合成结果) */
  capture(pixelRatio = 2): HTMLCanvasElement {
    return this.stage.toCanvas({ pixelRatio }) as unknown as HTMLCanvasElement;
  }

  destroy() {
    this.disposed = true;
    this.ro.disconnect();
    this.unsub();
    this.stage.destroy();
  }
}
