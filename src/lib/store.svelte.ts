// 全局应用状态（Svelte 5 runes，.svelte.ts 中 $state 为编译器内置）+ 业务动作 + Pixi 订阅桥接
import type {
  ImageKind,
  ImageLayer,
  LayerId,
  MusicConfig,
  ProjectState,
  ToolId,
  Vec,
} from './types';
import { INSTRUMENTS, getInstrument } from './instruments';
import { recomputePoints } from './layout';
import { SCALES } from './music';
import { defaultImageTransform, nextImageId, readImageFile } from './image';

const STORAGE_KEY = 'instrument-panel-layout-v1';
const STATE_VERSION = 1;

function defaultLayers(): ProjectState['layers'] {
  const mk = (opacity = 1) => ({ visible: true, opacity });
  return {
    images: mk(0.85),
    outline: mk(1),
    strings: mk(1),
    positions: mk(1),
    holes: mk(1),
    ghosts: mk(1),
    labels: mk(1),
  };
}

function freshState(instrumentId = 'erhu-standard'): ProjectState {
  const spec = getInstrument(instrumentId);
  const state: ProjectState = {
    version: STATE_VERSION,
    instrumentId: spec.id,
    spec: structuredClone(spec),
    music: { ...spec.defaultMusic },
    imagesByInstrument: {},
    nut: { ...spec.nutDefault },
    bridge: { ...spec.bridgeDefault },
    points: [],
    layers: defaultLayers(),
    ui: {
      tool: 'select',
      selectedImageId: null,
      selectedPointId: null,
      zoom: 1,
      cursorMm: null,
      showGapLabels: false,
      showDimensions: true,
      calibration: null,
      exportOpen: false,
      toast: null,
    },
  };
  state.points = recomputePoints(state);
  return state;
}

function loadPersisted(): ProjectState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as ProjectState;
    if (!data || data.version !== STATE_VERSION || !data.music) return null;
    // 补齐可能缺失的字段
    const base = freshState(data.instrumentId);
    const merged: ProjectState = {
      ...base,
      ...data,
      music: { ...base.music, ...data.music },
      layers: { ...base.layers, ...data.layers },
      ui: { ...base.ui, ...data.ui, toast: null, exportOpen: false, calibration: null },
      imagesByInstrument: data.imagesByInstrument ?? {},
    };
    return merged;
  } catch {
    return null;
  }
}

type Listener = () => void;

class ProjectStore {
  state = $state<ProjectState>(loadPersisted() ?? freshState());
  private listeners = new Set<Listener>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** 状态变化通知（Pixi 视图订阅；Svelte 组件直接依赖 $state） */
  emit(): void {
    this.listeners.forEach((fn) => fn());
    this.scheduleSave();
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      } catch {
        /* 配额不足（通常是内嵌照片过大）时忽略自动保存 */
      }
    }, 500);
  }

  toast(msg: string): void {
    this.state.ui.toast = msg;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.state.ui.toast = null;
    }, 2600);
  }

  // ---------- 乐器 / 同族切换（功能 9） ----------
  switchInstrument(id: string): void {
    if (id === this.state.instrumentId) return;
    const spec = getInstrument(id);
    const music = this.state.music;
    this.state.spec = structuredClone(spec);
    // 保留音阶/调式/律制/标记数/标签/基准音等“音阶设置”，
    // 音孔排布参数跟随新乐器的结构模板重置，弦长重定为新琴默认值。
    this.state.instrumentId = spec.id;
    this.state.music = {
      ...music,
      holePattern: spec.holes.pattern,
      holeAxialRatio: spec.holes.axialRatio,
      holeLateralRatio: spec.holes.lateralRatio,
      holeRadiusRatio: spec.holes.radiusRatio,
      holeSpacing: spec.holes.spacing,
      holeAlignMarkerKey: spec.holes.alignMarkerKey,
    };
    this.state.nut = { ...spec.nutDefault };
    this.state.bridge = { ...spec.bridgeDefault };
    this.state.points = [];
    this.state.ui.selectedPointId = null;
    this.state.ui.selectedImageId = this.currentImages()[0]?.id ?? null;
    this.state.ui.calibration = null;
    this.state.points = recomputePoints(this.state);
    this.emit();
    this.toast(`已切换到「${spec.name}」：保留音阶设置，按新弦长重新铺排`);
  }

  /** 恢复当前乐器的出厂示例排布（清空手工校正） */
  resetInstrumentLayout(): void {
    const spec = getInstrument(this.state.instrumentId);
    this.state.spec = structuredClone(spec);
    this.state.nut = { ...spec.nutDefault };
    this.state.bridge = { ...spec.bridgeDefault };
    this.state.music = { ...spec.defaultMusic };
    this.state.points = recomputePoints(this.state);
    this.state.ui.selectedPointId = null;
    this.emit();
    this.toast('已恢复该乐器的默认弦长与排布');
  }

  // ---------- 弦枕定位点（功能 2） ----------
  setLocator(which: 'nut' | 'bridge', p: Vec): void {
    this.state[which] = p;
    this.state.points = recomputePoints(this.state);
    this.emit();
  }

  // ---------- 音阶 / 调式（功能 3） ----------
  updateMusic(patch: Partial<MusicConfig>): void {
    const next = { ...this.state.music, ...patch };
    // 切换音阶体系后，若当前调式不属于新体系则回到该体系第一个调式
    if (patch.scaleId && patch.scaleId !== this.state.music.scaleId) {
      const scale = SCALES.find((s) => s.id === next.scaleId);
      if (scale && !scale.modes.some((m) => m.id === next.modeId)) {
        next.modeId = scale.modes[0].id;
      }
    }
    this.state.music = next;
    this.state.points = recomputePoints(this.state);
    this.emit();
  }

  // ---------- 点拖动 / 锁定 / 虚影（功能 5、6） ----------
  beginPointDrag(id: string): void {
    const p = this.state.points.find((q) => q.id === id);
    if (!p) return;
    this.state.ui.selectedPointId = id;
    if (!p.locked && !p.ghost) p.ghost = { ...p.canonical };
    this.emit();
  }

  movePoint(id: string, pos: Vec): void {
    const p = this.state.points.find((q) => q.id === id);
    if (!p) return;
    p.pos = pos;
    this.emit();
  }

  endPointDrag(id: string, moved: boolean): void {
    const p = this.state.points.find((q) => q.id === id);
    if (!p) return;
    if (moved) p.locked = true; // 手工拖走即视为校正点，加锁保护
    this.emit();
  }

  selectPoint(id: string | null): void {
    this.state.ui.selectedPointId = id;
  }

  toggleLock(id: string): void {
    const p = this.state.points.find((q) => q.id === id);
    if (!p) return;
    if (p.locked) {
      // 解锁：回到自动计算位置并清除虚影
      p.locked = false;
      p.pos = { ...p.canonical };
      p.ghost = null;
    } else {
      p.locked = true;
      if (!p.ghost) p.ghost = { ...p.canonical };
    }
    this.emit();
  }

  resetPoint(id: string): void {
    const p = this.state.points.find((q) => q.id === id);
    if (!p) return;
    p.locked = false;
    p.pos = { ...p.canonical };
    p.ghost = null;
    this.emit();
  }

  deletePoint(id: string): void {
    this.state.points = this.state.points.filter((p) => p.id !== id);
    if (this.state.ui.selectedPointId === id) this.state.ui.selectedPointId = null;
    this.emit();
  }

  /** 解除全部锁定并按当前参数重新自动铺排 */
  unlockAllAndRecompute(): void {
    for (const p of this.state.points) {
      p.locked = false;
      p.ghost = null;
    }
    this.state.points = recomputePoints(this.state);
    this.emit();
    this.toast('已解除全部锁定并重新自动排布');
  }

  // ---------- 图层（功能 7） ----------
  toggleLayer(id: LayerId): void {
    this.state.layers[id].visible = !this.state.layers[id].visible;
    this.emit();
  }

  setLayerOpacity(id: LayerId, opacity: number): void {
    this.state.layers[id].opacity = opacity;
    this.emit();
  }

  /**  Solo 某一图层：其余图层关闭（用于只看音位检查均匀度） */
  soloLayer(id: LayerId): void {
    (Object.keys(this.state.layers) as LayerId[]).forEach((k) => {
      this.state.layers[k].visible = k === id;
    });
    this.emit();
  }

  showAllLayers(): void {
    (Object.keys(this.state.layers) as LayerId[]).forEach((k) => {
      this.state.layers[k].visible = true;
    });
    this.emit();
  }

  /** 按图纸尺寸编辑规格后重铺 */
  updateSpec(patch: Partial<import('./types').InstrumentSpec>): void {
    Object.assign(this.state.spec, patch);
    this.state.points = recomputePoints(this.state);
    this.emit();
  }

  updateBody(patch: Partial<import('./types').BodySpec>): void {
    Object.assign(this.state.spec.body, patch);
    this.state.points = recomputePoints(this.state);
    this.emit();
  }

  updateNeck(patch: Partial<import('./types').NeckSpec>): void {
    Object.assign(this.state.spec.neck, patch);
    this.emit();
  }

  setTool(tool: ToolId): void {
    this.state.ui.tool = tool;
    if (tool !== 'calibrate') this.state.ui.calibration = null;
    this.emit();
  }

  toggleGapLabels(): void {
    this.state.ui.showGapLabels = !this.state.ui.showGapLabels;
    this.emit();
  }

  toggleDimensions(): void {
    this.state.ui.showDimensions = !this.state.ui.showDimensions;
    this.emit();
  }

  setExportOpen(open: boolean): void {
    this.state.ui.exportOpen = open;
    this.emit();
  }

  setZoom(z: number): void {
    this.state.ui.zoom = z;
  }

  setCursor(p: Vec | null): void {
    this.state.ui.cursorMm = p;
  }

  // ---------- 底图（功能 1） ----------
  currentImages(): ImageLayer[] {
    return (this.state.imagesByInstrument[this.state.instrumentId] ??= []);
  }

  async addImageFile(file: File, kind: ImageKind): Promise<void> {
    try {
      const { dataUrl, naturalW, naturalH } = await readImageFile(file);
      const t = defaultImageTransform(naturalW, naturalH);
      const img: ImageLayer = {
        id: nextImageId(),
        name: file.name || (kind === 'photo' ? '实物照片' : '结构图纸'),
        kind,
        dataUrl,
        naturalW,
        naturalH,
        visible: true,
        opacity: kind === 'drawing' ? 0.7 : 0.9,
        ...t,
      };
      this.currentImages().push(img);
      this.state.ui.selectedImageId = img.id;
      this.state.ui.tool = 'image';
      this.emit();
      this.toast(`已导入${kind === 'photo' ? '实物照片' : '厂商图纸'}，可在「底图」面板中对位`);
    } catch (e) {
      this.toast(e instanceof Error ? e.message : '图片导入失败');
    }
  }

  updateImage(id: string, patch: Partial<ImageLayer>): void {
    const img = this.currentImages().find((i) => i.id === id);
    if (!img) return;
    Object.assign(img, patch);
    this.emit();
  }

  selectImage(id: string | null): void {
    this.state.ui.selectedImageId = id;
    this.emit();
  }

  removeImage(id: string): void {
    const list = this.currentImages();
    const idx = list.findIndex((i) => i.id === id);
    if (idx >= 0) list.splice(idx, 1);
    if (this.state.ui.selectedImageId === id) this.state.ui.selectedImageId = null;
    this.emit();
  }

  // ---------- 比例尺标定 ----------
  beginCalibration(): void {
    const img = this.currentImages().find((i) => i.id === this.state.ui.selectedImageId) ?? this.currentImages()[0];
    if (!img) {
      this.toast('请先导入并选择一张底图');
      return;
    }
    this.state.ui.selectedImageId = img.id;
    this.state.ui.tool = 'calibrate';
    this.state.ui.calibration = null;
    this.emit();
    this.toast('标定：在底图上依次点击已知距离的两个位置');
  }

  recordCalibPoint(world: Vec, pixel: Vec): void {
    const cal = this.state.ui.calibration;
    const imageId = this.state.ui.selectedImageId;
    if (!cal) {
      this.state.ui.calibration = { imageId, p1World: world, p1Pixel: pixel };
    } else {
      this.state.ui.calibration = {
        imageId,
        p1World: cal.p1World,
        p1Pixel: cal.p1Pixel,
        p2World: world,
        p2Pixel: pixel,
      } as ProjectState['ui']['calibration'];
    }
    this.emit();
  }

  applyCalibration(knownMm: number): void {
    const cal = this.state.ui.calibration;
    if (!cal || !('p2Pixel' in cal) || !(cal as { p2Pixel?: Vec }).p2Pixel) {
      this.toast('请先在图上点击两个标定位置');
      return;
    }
    const c = cal as { p2Pixel: Vec };
    const img = this.currentImages().find((i) => i.id === cal.imageId);
    if (!img || !Number.isFinite(knownMm) || knownMm <= 0) {
      this.toast('请输入有效的已知尺寸(mm)');
      return;
    }
    const pxDist = Math.hypot(c.p2Pixel.x - cal.p1Pixel.x, c.p2Pixel.y - cal.p1Pixel.y);
    if (pxDist < 1) {
      this.toast('两个标定位置距离过近');
      return;
    }
    img.mmPerPx = knownMm / pxDist;
    this.state.ui.calibration = null;
    this.state.ui.tool = 'image';
    this.emit();
    this.toast(`比例尺已标定：1 px = ${img.mmPerPx.toFixed(4)} mm`);
  }

  cancelCalibration(): void {
    this.state.ui.calibration = null;
    this.state.ui.tool = 'select';
    this.emit();
  }

  // ---------- 工程存取 ----------
  exportProjectJSON(): string {
    return JSON.stringify(this.state, null, 2);
  }

  importProjectJSON(text: string): boolean {
    try {
      const data = JSON.parse(text) as ProjectState;
      if (!data || !data.music || !Array.isArray(data.points)) throw new Error('bad project');
      const base = freshState(data.instrumentId);
      const merged: ProjectState = {
        ...base,
        ...data,
        music: { ...base.music, ...data.music },
        layers: { ...base.layers, ...data.layers },
        ui: { ...base.ui, ...data.ui, toast: null, exportOpen: false, calibration: null },
        imagesByInstrument: data.imagesByInstrument ?? {},
      };
      this.state.instrumentId = merged.instrumentId;
      this.state.spec = merged.spec ?? structuredClone(getInstrument(merged.instrumentId));
      this.state.music = merged.music;
      this.state.imagesByInstrument = merged.imagesByInstrument;
      this.state.nut = merged.nut;
      this.state.bridge = merged.bridge;
      this.state.points = merged.points;
      this.state.layers = merged.layers;
      this.state.ui = merged.ui;
      this.emit();
      this.toast('工程已导入');
      return true;
    } catch {
      this.toast('工程文件解析失败');
      return false;
    }
  }

  resetAll(): void {
    const fresh = freshState('erhu-standard');
    this.state.instrumentId = fresh.instrumentId;
    this.state.spec = fresh.spec;
    this.state.music = fresh.music;
    this.state.imagesByInstrument = {};
    this.state.nut = fresh.nut;
    this.state.bridge = fresh.bridge;
    this.state.points = fresh.points;
    this.state.layers = fresh.layers;
    this.state.ui = fresh.ui;
    this.emit();
    this.toast('已重置为初始示例工程');
  }
}

export const store = new ProjectStore();
export { INSTRUMENTS };
