// 应用引擎：唯一状态树 + 几何/分析重算调度 + 界面命令。
// UI 组件与 SceneController 都订阅 engine，不直接互相持有。
import { createInitialState, type EngineEvent, type LayoutState } from './state';
import { buildSimulation, type SimResult } from './netModel';
import { runAnalysis, initManifold } from './analysis';
import { buildFinalLayout, buildMatchSummary } from './planDocument';
import type { AnalysisResult, FinalLayout } from './types';
import { RELOCATION } from './surveyData';

type Listener = (reason: EngineEvent) => void;

class LayoutEngine {
  state: LayoutState = createInitialState();
  sim: SimResult | null = null;
  analysis: AnalysisResult | null = null;
  finalLayout: FinalLayout | null = null;
  matchSummary: string[] = [];
  /** 推演令牌：停止/重开时使旧脚本失效 */
  drillToken = 0;

  private listeners = new Set<Listener>();
  private geomQueued = false;
  private analysisTimer: ReturnType<typeof setTimeout> | null = null;
  private analysisSeq = 0;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(reason: EngineEvent): void {
    for (const fn of this.listeners) {
      try {
        fn(reason);
      } catch (err) {
        console.error('[engine] 订阅者异常', err);
      }
    }
  }

  patch(p: Partial<LayoutState>, reason: EngineEvent = 'state'): void {
    Object.assign(this.state, p);
    this.emit(reason);
    if (this.geometryKeys(p)) this.requestRebuild();
  }

  private geometryKeys(p: Partial<LayoutState>): boolean {
    const keys: (keyof LayoutState)[] = [
      'productId', 'heightM', 'tiltDeg', 'tiltDirDeg', 'supports', 'layers',
      'showVegetation', 'showTerrainGrid',
    ];
    return keys.some((k) => k in p);
  }

  /** 启动：初始化 manifold 并做首次构建 */
  start(): void {
    initManifold()
      .then(() => {
        this.state.manifoldStatus = 'ready';
        this.emit('manifold');
        this.requestRebuild();
      })
      .catch((err) => {
        console.error('[manifold] 初始化失败', err);
        this.state.manifoldStatus = 'error';
        this.emit('manifold');
        this.requestRebuild();
      });
  }

  /** 几何重建（rAF 合并，拖拽时每帧最多一次）+ 分析防抖 */
  requestRebuild(): void {
    if (this.geomQueued) return;
    this.geomQueued = true;
    requestAnimationFrame(() => {
      this.geomQueued = false;
      this.rebuildGeometry();
    });
    if (this.analysisTimer) clearTimeout(this.analysisTimer);
    this.analysisTimer = setTimeout(() => this.runAnalysisNow(), 260);
  }

  rebuildGeometry(): void {
    try {
      this.sim = buildSimulation(this.state);
      this.emit('geometry');
    } catch (err) {
      console.error('[engine] 几何构建失败', err);
    }
  }

  async runAnalysisNow(): Promise<void> {
    if (!this.sim) this.rebuildGeometry();
    if (!this.sim) return;
    const seq = ++this.analysisSeq;
    try {
      const result = await runAnalysis(this.state, this.sim);
      if (seq !== this.analysisSeq) return; // 已有更新的请求
      this.analysis = result;
      this.state.analysis = result;
      if (this.state.manifoldStatus !== 'error') this.state.manifoldStatus = 'ready';
      this.emit('analysis');
    } catch (err) {
      console.error('[engine] 分析失败，回退几何结果', err);
      const fallback: AnalysisResult = {
        contacts: this.sim.contacts.map((c) => ({ ...c, overlapVolume: 0 })),
        coverage: { ...this.sim.coverage },
        computedAt: new Date().toISOString(),
      };
      this.analysis = fallback;
      this.state.analysis = fallback;
      this.state.manifoldStatus = 'error';
      this.emit('analysis');
    }
  }

  /** 等待最近一次分析完成（推演脚本用） */
  async waitAnalysis(maxMs = 4000): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < maxMs) {
      if (this.analysis && this.analysis.computedAt) {
        // 简单等待一个 tick 让状态一致
        await new Promise((r) => setTimeout(r, 60));
        return;
      }
      await new Promise((r) => setTimeout(r, 120));
    }
  }

  // ------------------------------------------------------------ 命令

  setProduct(id: string): void {
    this.patch({ productId: id, finalized: false });
    this.toast(`已选用 ${id}，图案与遮光率随产品带入场景`);
  }

  setHeight(h: number): void {
    const v = Math.max(1.4, Math.min(4.2, Math.round(h * 100) / 100));
    this.patch({ heightM: v, finalized: false });
  }

  setTilt(deg: number): void {
    this.patch({ tiltDeg: Math.max(0, Math.min(12, deg)), finalized: false });
  }

  setTiltDir(deg: number): void {
    this.patch({ tiltDirDeg: ((Math.round(deg) % 360) + 360) % 360, finalized: false });
  }

  moveSupport(id: string, e: number, n: number): void {
    const supports = this.state.supports.map((s) =>
      s.id === id
        ? { ...s, e: Math.max(-11, Math.min(11, Math.round(e * 100) / 100)), n: Math.max(-11, Math.min(11, Math.round(n * 100) / 100)) }
        : s,
    );
    this.patch({ supports, finalized: false }, 'state');
    // 拖拽中也要刷新几何（patch 的 geometryKeys 含 supports → requestRebuild 已触发）
  }

  setSupportCoord(id: string, field: 'e' | 'n', value: number): void {
    if (!Number.isFinite(value)) return;
    this.moveSupport(id, field === 'e' ? value : (this.state.supports.find((s) => s.id === id)?.e ?? 0),
      field === 'n' ? value : (this.state.supports.find((s) => s.id === id)?.n ?? 0));
  }

  selectSupport(id: string | null): void {
    this.patch({ selectedSupportId: id });
  }

  selectVeg(id: string | null): void {
    this.patch({ selectedVegId: id });
  }

  openPhoto(id: string | null): void {
    this.patch({ selectedPhotoId: id, lightingPhotoId: id ?? this.state.lightingPhotoId });
  }

  setView(view: LayoutState['view'], photoId: string | null = this.state.photoViewId): void {
    this.patch({ view, photoViewId: view === 'photo' ? (photoId ?? this.state.selectedPhotoId) : null });
  }

  toggleLayer(index: number): void {
    const layers = this.state.layers.map((l) => (l.index === index ? { ...l, enabled: !l.enabled } : l));
    this.patch({ layers, finalized: false });
  }

  /** 直接设置启用层数（1..3） */
  setLayerCount(count: number): void {
    const n = Math.max(1, Math.min(3, count));
    const layers = this.state.layers.map((l) => ({ ...l, enabled: l.index <= n }));
    this.patch({ layers, finalized: false });
  }

  toggleFlag(key: 'showVegetation' | 'showLabels' | 'showAnalysis' | 'showTerrainGrid' | 'showHeatmap' | 'showPhotoMarkers'): void {
    this.patch({ [key]: !this.state[key] } as Partial<LayoutState>);
  }

  setTab(tab: LayoutState['activeTab']): void {
    this.patch({ activeTab: tab });
  }

  /** 脚本/按钮：P-NE 向南挪 0.6m */
  applyRelocation(): boolean {
    const target = this.state.supports.find((s) => s.id === RELOCATION.supportId);
    if (!target || this.state.relocated) return false;
    const supports = this.state.supports.map((s) =>
      s.id === RELOCATION.supportId ? { ...s, n: Math.round((s.n + RELOCATION.deltaN) * 100) / 100 } : s,
    );
    this.patch({ supports, relocated: true, finalized: false });
    this.addLog(6, `执行支撑点调整：${RELOCATION.supportId} 向南移动 ${Math.abs(RELOCATION.deltaN).toFixed(2)}m（N ${target.n.toFixed(2)} → ${(target.n + RELOCATION.deltaN).toFixed(2)}）`, 'action');
    return true;
  }

  resetLayout(): void {
    this.drillToken++;
    const fresh = createInitialState();
    fresh.manifoldStatus = this.state.manifoldStatus;
    fresh.activeTab = this.state.activeTab;
    this.state = fresh;
    this.analysis = null;
    this.finalLayout = null;
    this.matchSummary = [];
    this.emit('state');
    this.requestRebuild();
    this.toast('已恢复初始布置（H=2.50m，单层 HD-LD85，支撑点原位）');
  }

  addLog(step: number, text: string, kind: LayoutState['drillLog'][number]['kind'] = 'info'): void {
    const entry = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      step,
      text,
      kind,
      at: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
    };
    this.state.drillLog = [...this.state.drillLog, entry].slice(-80);
    this.emit('state');
  }

  clearLog(): void {
    this.state.drillLog = [];
    this.emit('state');
  }

  setDrillRunning(running: boolean): void {
    this.state.drillRunning = running;
    this.emit('state');
  }

  setDrillStep(step: number): void {
    this.state.drillStep = step;
    this.emit('state');
  }

  toast(msg: string): void {
    this.state.toast = msg;
    this.emit('state');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.state.toast = null;
      this.emit('state');
    }, 3200);
  }

  /** 定稿：生成布置方案与匹配结论 */
  finalize(): FinalLayout {
    this.matchSummary = buildMatchSummary(this.state, this.analysis);
    const layout = buildFinalLayout(this.state, this.analysis, this.matchSummary, new Date().toISOString());
    this.finalLayout = layout;
    this.state.finalized = true;
    this.emit('state');
    return layout;
  }
}

export const engine = new LayoutEngine();
