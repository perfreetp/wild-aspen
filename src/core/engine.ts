// 中央引擎: 持有全部数据/参数/画布, 跑载入-配准-色阶-增强-分割管线,
// 用极简事件订阅通知 Web Components 与 Konva/Three 视图更新。
import type {
  ColorStop, CloudBlock, EnhanceParams, CompareState, SliceState,
  LayerVisibility, RegResult, LoadStatus, EngineSnapshot, ChannelData,
} from './types';
import { generateDataset, DATA_W, DATA_H, PX_KM, type SyntheticDataset } from './synth';
import { runRegistration } from './register';
import { computeTexture, renderEnhancedCanvas, renderColdHighlightCanvas, renderCompareCanvas, type TextureFeatures } from './enhance';
import { DEFAULT_STOPS, buildLut, mapTempToColor, renderPseudoCanvas } from './colormap';
import { segmentClouds, DEFAULT_SEGMENT, type SegmentParams } from './segment';
import { buildReportCanvas, type ReportInput } from './report';
import { warpGrid } from './grid';

export type EngineEvent =
  | 'status' | 'log' | 'ready' | 'colormap' | 'enhance' | 'compare'
  | 'blocks' | 'select' | 'slice' | 'layers' | 'cold' | 'report';

type Listener = (e: EngineEvent) => void;

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

class CloudEngine {
  // 数据
  dataset: SyntheticDataset | null = null;
  ir: ChannelData | null = null;
  visRaw: ChannelData | null = null;
  bt: Float32Array | null = null;
  visReg: Float32Array | null = null;
  reg: RegResult | null = null;
  tex: TextureFeatures | null = null;
  blocks: CloudBlock[] = [];
  /** 像元 -> 块 index+1(0=非云), 供切面采样与联动 */
  labelGrid: Int32Array | null = null;

  // 参数
  stops: ColorStop[] = DEFAULT_STOPS.map((s) => ({ ...s }));
  segmentParams: SegmentParams = { ...DEFAULT_SEGMENT };
  enhance: EnhanceParams = { enabled: true, edge: 58, tex: 46 };
  compare: CompareState = { enabled: true, pos: 0.52 };
  slice: SliceState = { angleDeg: 18, pos: 0.5, clip3d: false };
  layers: LayerVisibility = {
    base: true, enhance: true, contours: true, labels: true,
    coldHighlight: true, cutLine: true,
  };
  coldThreshold = 216;
  selectedId: string | null = null;

  status: LoadStatus = 'idle';
  logLines: string[] = [];
  dataSource = '内置示例数据集(确定性生成)';
  reportUrl: string | null = null;
  reportCanvas: HTMLCanvasElement | null = null;

  // 画布缓存(网格分辨率)
  pseudoCanvas: HTMLCanvasElement | null = null;
  enhancedCanvas: HTMLCanvasElement | null = null;
  coldCanvas: HTMLCanvasElement | null = null;
  compareCanvas: HTMLCanvasElement | null = null;
  /** Konva 视图注册的高清截图函数(导出报告用) */
  mapCaptureProvider: (() => HTMLCanvasElement | null) | null = null;

  private listeners = new Set<Listener>();
  private segScheduled = false;

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emit(e: EngineEvent) {
    this.listeners.forEach((fn) => { try { fn(e); } catch (err) { console.error('[engine listener]', err); } });
  }
  private log(msg: string) {
    const t = new Date();
    const hh = String(t.getHours()).padStart(2, '0');
    const mm = String(t.getMinutes()).padStart(2, '0');
    const ss = String(t.getSeconds()).padStart(2, '0');
    this.logLines.push(`${hh}:${mm}:${ss} ${msg}`);
    if (this.logLines.length > 60) this.logLines.shift();
    this.emit('log');
  }

  snapshot(): EngineSnapshot {
    const range = (d: Float32Array | null): [number, number] | null => {
      if (!d) return null;
      let mn = Infinity, mx = -Infinity;
      for (let i = 0; i < d.length; i++) { if (d[i] < mn) mn = d[i]; if (d[i] > mx) mx = d[i]; }
      return [mn, mx];
    };
    return {
      status: this.status,
      log: [...this.logLines],
      irName: this.ir?.name || '',
      visName: this.visRaw?.name || '',
      irRange: range(this.bt),
      visRange: range(this.visReg),
      reg: this.reg,
      blocks: this.blocks,
      stopCount: this.stops.length,
      cloudThreshold: this.segmentParams.btTh,
      coldThreshold: this.coldThreshold,
      enhance: { ...this.enhance },
      compare: { ...this.compare },
      slice: { ...this.slice },
      layers: { ...this.layers },
      selectedId: this.selectedId,
      dataSource: this.dataSource,
    };
  }

  // ---------------- 载入与管线 ----------------

  /** 启动时自动载入内置双通道示例 */
  async bootstrap() {
    if (this.status === 'loading' || this.status === 'ready') return;
    await this.loadDemo();
  }

  async loadDemo() {
    this.status = 'loading';
    this.emit('status');
    this.logLines = [];
    this.log('开始载入通道数据: IR 10.8µm 亮温 / VIS 0.65µm 反照率');
    await frame(); await wait(180);
    const ds = generateDataset();
    this.dataset = ds;
    this.ir = ds.ir;
    this.visRaw = ds.visRaw;
    this.bt = ds.ir.data;
    this.dataSource = `内置示例数据集 · ${ds.region}`;
    this.log(`IR 通道就位: ${ds.ir.w}×${ds.ir.h}, 亮温 ${ds.ir.data ? rangeOf(ds.ir.data)[0].toFixed(1) : ''}~${rangeOf(ds.ir.data)[1].toFixed(1)} K`);
    await frame(); await wait(160);
    this.log(`VIS 通道就位: ${ds.visRaw.w}×${ds.visRaw.h}, 反照率 ${rangeOf(ds.visRaw.data)[0].toFixed(2)}~${rangeOf(ds.visRaw.data)[1].toFixed(2)}`);
    this.log(`检测到 VIS 导航偏差, 注入控制点 ${ds.gcps.length} 个 + 检查点 ${ds.checkGcps.length} 个`);
    await frame(); await wait(160);

    const out = runRegistration(
      ds.ir.data, ds.ir.w, ds.ir.h,
      ds.visRaw.data, ds.visRaw.w, ds.visRaw.h,
      ds.gcps, ds.checkGcps, PX_KM,
    );
    this.reg = out.reg;
    this.visReg = out.visRegistered;
    this.log(`投影配准完成: 检查点残差 RMS ${out.reg.rmsPx.toFixed(2)} px / ${out.reg.rmsKm.toFixed(2)} km, 最大 ${out.reg.maxKm.toFixed(2)} km`);
    this.log(`配准前后残差: ${out.reg.beforeRmsPx.toFixed(2)} px -> ${out.reg.rmsPx.toFixed(2)} px; 梯度结构相关 NCC=${out.reg.ncc.toFixed(3)}`);
    await frame(); await wait(140);

    this.tex = computeTexture(this.bt, DATA_W, DATA_H, this.visReg);
    this.log(`纹理特征提取完成: 边缘像元占比 ${(this.tex.edgeRatio * 100).toFixed(1)}%, 纹理密集占比 ${(this.tex.denseRatio * 100).toFixed(1)}%`);

    this.rebuildColorCanvases();
    this.rebuildEnhanced();
    this.rebuildCold();
    this.rebuildCompare();
    this.runSegmentation();
    this.status = 'ready';
    this.emit('ready');
    this.log(`分块完成: 圈出 ${this.blocks.length} 个云体分块`);
  }

  /** 导入符合 README schema 的双通道 JSON */
  async importJson(file: File): Promise<void> {
    try {
      this.status = 'loading'; this.emit('status');
      this.log(`导入通道文件: ${file.name}`);
      const text = await file.text();
      const json = JSON.parse(text);
      const irW = json.ir?.w ?? json.irGrid?.w ?? 240;
      const irH = json.ir?.h ?? json.irGrid?.h ?? 180;
      const irArr: number[] = json.ir?.bt ?? json.ir?.data ?? json.bt;
      const visW = json.vis?.w ?? irW, visH = json.vis?.h ?? irH;
      const visArr: number[] = json.vis?.albedo ?? json.vis?.data ?? json.visAlbedo;
      if (!irArr || !visArr) throw new Error('JSON 需要 ir.bt 与 vis.albedo 数组');
      const irData = new Float32Array(irArr);
      const visData = new Float32Array(visArr);
      const pxKm = json.meta?.pxKm ?? 4;
      const now = Date.now();
      this.ir = { kind: 'IR', name: json.meta?.irName || `导入 IR 亮温 ${file.name}`, unit: 'K', w: irW, h: irH, data: irData, pxKm, lon0: json.meta?.lon0 ?? 121.6, lat0: json.meta?.lat0 ?? 31.2, loadedAt: now };
      this.visRaw = { kind: 'VIS', name: json.meta?.visName || `导入 VIS 反照率 ${file.name}`, unit: 'albedo', w: visW, h: visH, data: visData, pxKm, lon0: 0, lat0: 0, loadedAt: now + 1 };
      this.dataSource = `导入文件 · ${file.name}`;
      const gcps = json.gcps ?? [];
      const checkGcps = json.checkGcps ?? gcps.slice(0, 6);
      let visOnIr: Float32Array;
      if (gcps.length >= 3) {
        const out = runRegistration(irData, irW, irH, visData, visW, visH, gcps, checkGcps, pxKm);
        this.reg = out.reg; visOnIr = out.visRegistered;
      } else {
        // 无控制点: 按投影网格同尺度直接对齐到 IR 网格
        this.reg = null;
        this.log('未提供控制点, 按投影头信息同网格直接配准');
        visOnIr = visData.length === irData.length ? visData : resampleTo(visData, visW, visH, irW, irH);
      }
      // 统一重采样到系统标准 240×180 网格(所有视图共用)
      const normAffine = (sw: number, sh: number) => ({
        c0: 0, c1: (sw - 1) / (DATA_W - 1), c2: 0,
        d0: 0, d1: 0, d2: (sh - 1) / (DATA_H - 1),
      });
      this.bt = warpGrid(irData, irW, irH, DATA_W, DATA_H, normAffine(irW, irH));
      this.visReg = warpGrid(visOnIr, irW, irH, DATA_W, DATA_H, normAffine(irW, irH));
      this.tex = computeTexture(this.bt, DATA_W, DATA_H, this.visReg);
      this.rebuildColorCanvases();
      this.rebuildEnhanced();
      this.rebuildCold();
      this.rebuildCompare();
      this.runSegmentation();
      this.status = 'ready';
      this.emit('ready');
      this.log(`导入处理完成(已归一到 ${DATA_W}×${DATA_H} 标准网格), 分块 ${this.blocks.length} 个`);
    } catch (err) {
      this.status = 'error';
      this.emit('status');
      this.log(`导入失败: ${(err as Error).message}`);
      throw err;
    }
  }

  // ---------------- 画布重建 ----------------

  private rebuildColorCanvases() {
    if (!this.bt) return;
    this.pseudoCanvas = renderPseudoCanvas(this.bt, DATA_W, DATA_H, this.stops);
  }
  private rebuildEnhanced() {
    if (!this.pseudoCanvas || !this.tex) return;
    this.enhancedCanvas = renderEnhancedCanvas(this.pseudoCanvas, this.tex, this.enhance);
  }
  private rebuildCold() {
    if (!this.bt) return;
    this.coldCanvas = renderColdHighlightCanvas(this.bt, DATA_W, DATA_H, this.coldThreshold);
  }
  private rebuildCompare() {
    if (!this.pseudoCanvas || !this.enhancedCanvas) return;
    this.compareCanvas = renderCompareCanvas(this.pseudoCanvas, this.enhancedCanvas, this.compare.pos);
  }

  private runSegmentation() {
    if (!this.bt || !this.tex) return;
    this.blocks = segmentClouds(this.bt, this.tex.score, DATA_W, DATA_H, this.segmentParams);
    const lg = new Int32Array(DATA_W * DATA_H);
    for (const b of this.blocks) {
      for (const p of b.cellIndices || []) lg[p] = b.index + 1;
    }
    this.labelGrid = lg;
    if (this.selectedId && !this.blocks.some((b) => b.id === this.selectedId)) this.selectedId = null;
  }

  scheduleSegmentation() {
    if (this.segScheduled) return;
    this.segScheduled = true;
    requestAnimationFrame(() => {
      this.segScheduled = false;
      this.runSegmentation();
      this.emit('blocks');
    });
  }

  // ---------------- 色阶操作 ----------------

  setStopT(id: string, t: number) {
    const sorted = [...this.stops].sort((a, b) => a.t - b.t);
    const i = sorted.findIndex((s) => s.id === id);
    if (i < 0) return;
    const lo = i > 0 ? sorted[i - 1].t + 1.5 : 180;
    const hi = i < sorted.length - 1 ? sorted[i + 1].t - 1.5 : 310;
    sorted[i].t = clampNum(t, lo, hi);
    this.stops = sorted;
    this.rebuildColorCanvases();
    this.rebuildEnhanced();
    this.rebuildCompare();
    this.emit('colormap');
  }
  setStopColor(id: string, color: string) {
    const s = this.stops.find((x) => x.id === id);
    if (!s) return;
    s.color = color;
    this.rebuildColorCanvases();
    this.rebuildEnhanced();
    this.rebuildCompare();
    this.emit('colormap');
  }
  addStop() {
    const sorted = [...this.stops].sort((a, b) => a.t - b.t);
    let bestGap = -1, at = 0;
    for (let i = 0; i < sorted.length - 1; i++) {
      const gap = sorted[i + 1].t - sorted[i].t;
      if (gap > bestGap) { bestGap = gap; at = (sorted[i].t + sorted[i + 1].t) / 2; }
    }
    const c = mapTempToColor(at, sorted);
    const ns: ColorStop = { id: `u${Date.now()}`, t: at, color: `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}` };
    this.stops = [...sorted, ns];
    this.rebuildColorCanvases(); this.rebuildEnhanced(); this.rebuildCompare();
    this.emit('colormap');
    return ns.id;
  }
  removeStop(id: string) {
    if (this.stops.length <= 3) return;
    this.stops = this.stops.filter((s) => s.id !== id);
    this.rebuildColorCanvases(); this.rebuildEnhanced(); this.rebuildCompare();
    this.emit('colormap');
  }
  applyPreset(presetStops: ColorStop[]) {
    this.stops = presetStops.map((s, i) => ({ ...s, id: `p${Date.now()}_${i}` }));
    this.rebuildColorCanvases(); this.rebuildEnhanced(); this.rebuildCompare();
    this.emit('colormap');
  }

  // ---------------- 其余参数 ----------------

  setEnhance(patch: Partial<EnhanceParams>) {
    this.enhance = { ...this.enhance, ...patch };
    this.rebuildEnhanced();
    this.rebuildCompare();
    this.emit('enhance');
  }
  setCompare(patch: Partial<CompareState>) {
    this.compare = { ...this.compare, ...patch };
    if (patch.pos !== undefined) this.rebuildCompare();
    this.emit('compare');
  }
  setSegmentParams(patch: Partial<SegmentParams>) {
    this.segmentParams = { ...this.segmentParams, ...patch };
    this.scheduleSegmentation();
  }
  setColdThreshold(v: number) {
    this.coldThreshold = v;
    this.rebuildCold();
    this.emit('cold');
  }
  setSlice(patch: Partial<SliceState>) {
    this.slice = { ...this.slice, ...patch };
    this.emit('slice');
  }
  setLayers(patch: Partial<LayerVisibility>) {
    this.layers = { ...this.layers, ...patch };
    this.emit('layers');
  }
  selectBlock(id: string | null) {
    if (this.selectedId === id) return;
    this.selectedId = id;
    this.emit('select');
  }

  // ---------------- 导出 ----------------

  /** Three 视图注册截图(报告里放三维缩略图) */
  threeCaptureProvider: (() => HTMLCanvasElement | null) | null = null;
  setThreeCaptureProvider(fn: (() => HTMLCanvasElement | null) | null) {
    this.threeCaptureProvider = fn;
  }

  async exportReport(): Promise<string> {
    if (!this.bt || !this.pseudoCanvas) throw new Error('数据未就绪');
    let threeCanvas: HTMLCanvasElement | null = null;
    try { threeCanvas = this.threeCaptureProvider?.() ?? null; } catch { threeCanvas = null; }
    const input: ReportInput = {
      generatedAt: new Date(),
      dataSource: this.dataSource,
      region: this.dataset?.region ?? '导入数据网格',
      gridW: DATA_W, gridH: DATA_H, pxKm: PX_KM,
      stops: this.stops,
      blocks: this.blocks,
      reg: this.reg,
      segment: this.segmentParams,
      enhance: this.enhance,
      coldThreshold: this.coldThreshold,
      baseCanvas: this.pseudoCanvas,
      coldCanvas: this.coldCanvas,
      threeCanvas,
    };
    this.reportCanvas = buildReportCanvas(input);
    const url = this.reportCanvas.toDataURL('image/png');
    this.reportUrl = url;
    this.emit('report');
    return url;
  }

  /** 调试/自动化钩子用状态摘要 */
  debugState() {
    return {
      status: this.status,
      blockCount: this.blocks.length,
      blockIds: this.blocks.map((b) => ({ id: b.id, minBt: +b.minBt.toFixed(2), area: b.areaCells, fitRmsM: +b.fitRmsM.toFixed(1) })),
      reg: this.reg ? { rmsPx: +this.reg.rmsPx.toFixed(3), rmsKm: +this.reg.rmsKm.toFixed(3), beforeRmsPx: +this.reg.beforeRmsPx.toFixed(2), ncc: +this.reg.ncc.toFixed(3) } : null,
      stops: this.stops.map((s) => ({ id: s.id, t: s.t, color: s.color })),
      compare: this.compare,
      slice: this.slice,
      layers: this.layers,
      selectedId: this.selectedId,
      canvases: {
        pseudo: !!this.pseudoCanvas, enhanced: !!this.enhancedCanvas, cold: !!this.coldCanvas, compare: !!this.compareCanvas,
      },
      lutSize: buildLut(this.stops).length / 4,
    };
  }
}

function rangeOf(d: Float32Array): [number, number] {
  let mn = Infinity, mx = -Infinity;
  for (let i = 0; i < d.length; i++) { if (d[i] < mn) mn = d[i]; if (d[i] > mx) mx = d[i]; }
  return [mn, mx];
}
function clampNum(v: number, lo: number, hi: number) { return v < lo ? lo : v > hi ? hi : v; }
function resampleTo(src: Float32Array, sw: number, sh: number, dw: number, dh: number): Float32Array {
  const out = new Float32Array(dw * dh);
  for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
    out[y * dw + x] = src[Math.min(sh - 1, Math.round((y / dh) * sh)) * sw + Math.min(sw - 1, Math.round((x / dw) * sw))];
  }
  return out;
}

export const engine = new CloudEngine();
