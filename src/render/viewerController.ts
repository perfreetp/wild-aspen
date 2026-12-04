import * as THREE from 'three';
import { get } from 'svelte/store';
import Module from 'manifold-3d/manifold';
import type { CutState, LayerId, ManifoldInstance, TombBuildResult, Vec3 } from '../types';
import { buildTomb, flatBoxFor } from '../geometry/tombBuilder';
import { SolidFactory } from '../geometry/solids';
import { TombScene, type EntityHandle } from '../render/tombScene';
import { CutManager, type CutEntry } from '../cut/cutManager';
import { cutPerf, cutState, fragmentNudge, goodsDisplay, layerVisibility } from '../stores/app';

/**
 * 视图控制器:拥有 three 场景与剖切调度,store 只存 UI 状态。
 * 所有跨层实体保持独立,剖切逐实体进行,绝不做跨层合并。
 */
export class ViewerController {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  readonly tombScene: TombScene;
  private cutManager: CutManager;
  private build!: TombBuildResult;
  private entries: CutEntry[] = [];
  private handles: EntityHandle[] = [];
  private raf = 0;
  private cutRunning = false;
  private pendingCut: CutState | null = null;
  private cutFrame = 0;
  private bounds!: { min: Vec3; max: Vec3 };
  private manifold!: ManifoldInstance;
  onFrame: (() => void) | null = null;

  private constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(
      52,
      container.clientWidth / container.clientHeight,
      0.05,
      120,
    );
    this.camera.position.set(0, 0.6, -13.5);

    this.tombScene = new TombScene([]);
    this.cutManager = new CutManager();
    this.loop();
  }

  /** 异步工厂:先起渲染帧,再加载 wasm 与构建实体,避免白屏。 */
  static async create(container: HTMLElement): Promise<ViewerController> {
    // HMR/重载守卫:旧实例未销毁时先清理,避免重复订阅回写 store
    const holder = globalThis as unknown as { __tombViewer?: ViewerController };
    holder.__tombViewer?.dispose();
    const self = new ViewerController(container);
    holder.__tombViewer = self;
    self.manifold = (await Module()) as unknown as ManifoldInstance;
    self.manifold.setup();
    self.build = await buildTomb(self.manifold);
    self.bounds = self.build.bounds;
    self.populate();
    self.bindStores();
    // cutState 订阅在 bindStores 时已立即触发首轮剖切,这里只更新控制线
    self.tombScene.updateCutLineHelpers({ ...get(cutState), bounds: self.bounds });
    return self;
  }

  private populate(): void {
    for (const layer of Object.values(this.build.layers)) {
      for (const e of layer.meshes) {
        const frag = this.build.fragments.find((f) => `frag-${f.id}` === e.id);
        const handle = this.tombScene.addEntity(layer.layer, e.id, e.mesh, frag);
        this.handles.push(handle);
        this.entries.push({ meshId: e.id, source: e.mesh });
      }
    }
  }

  private bindStores(): void {
    cutState.subscribe((cut) => {
      this.requestCut(cut);
      this.tombScene.updateCutLineHelpers({ ...cut, bounds: this.bounds });
    });
    layerVisibility.subscribe((vis) => {
      (Object.keys(vis) as LayerId[]).forEach((layer) =>
        this.tombScene.setLayerVisible(layer, vis[layer]),
      );
    });
    goodsDisplay.subscribe(() => this.applyEntityVisibility());
    fragmentNudge.subscribe((nudges) => this.applyNudges(nudges));
  }

  /**
   * 实体级可见性:剖切存活(tombScene.cutAway)∧ 随葬品分组过滤。
   * 两个因子独立,不互相反推;图层总开关另由 layerRoots 控制。
   */
  private applyEntityVisibility(): void {
    const mode = get(goodsDisplay);
    const goodsById = new Map(this.build.goods.map((g) => [`goods-${g.id}`, g]));
    this.tombScene.refreshVisibility((meshId) => {
      const g = goodsById.get(meshId);
      if (!g) return false; // 非随葬品不受分组过滤
      if (mode === 'hidden') return true;
      if (mode === 'plan-only' && !g.planId) return true;
      return false;
    });
  }

  /**
   * 单飞剖切调度:
   * 1) rAF 合并同一帧内的连续 store 通知,只留最新 cut;
   * 2) 上一轮布尔未完成时,新 cut 进 pending,完成后自动补跑;
   * 3) 任一完成轮都对应一个真实结果并回写,不存在"超驰后回写空表"。
   */
  private requestCut(cut: CutState): void {
    this.pendingCut = cut;
    if (this.cutFrame) return;
    this.cutFrame = requestAnimationFrame(() => {
      this.cutFrame = 0;
      const next = this.pendingCut;
      this.pendingCut = null;
      if (next) void this.drainCut(next);
    });
  }

  private async drainCut(cut: CutState): Promise<void> {
    if (this.cutRunning) {
      this.pendingCut = cut; // 正在跑,登记为待补
      return;
    }
    this.cutRunning = true;
    try {
      const t0 = performance.now();
      const results = await this.cutManager.executeCut(this.entries, cut, this.bounds);
      const axis: 'x' | 'z' | undefined =
        cut.mode === 'transverse' ? 'z' : cut.mode === 'longitudinal' ? 'x' : undefined;
      this.tombScene.applyCuts(results, axis);
      this.applyEntityVisibility();
      cutPerf.set({
        elapsed: Math.round(performance.now() - t0),
        meshCount: results.size,
      });
    } finally {
      this.cutRunning = false;
    }
    // 跑完期间又来新请求 → 用最新 cut 补一轮
    if (this.pendingCut) {
      const next = this.pendingCut;
      this.pendingCut = null;
      void this.drainCut(next);
    }
  }

  /** 残片归位:按当前微调量重生成薄板几何,并使该实体剖切缓存失效。 */
  private applyNudges(nudges: Record<string, { du: number; dv: number; dn: number }>): void {
    for (const frag of this.build.fragments) {
      if (frag.surface === 'dome') continue;
      const nudge = nudges[frag.id];
      const merged = {
        du: (frag.initialNudge?.du ?? 0) + (nudge?.du ?? 0),
        dv: (frag.initialNudge?.dv ?? 0) + (nudge?.dv ?? 0),
        dn: (frag.initialNudge?.dn ?? 0) + (nudge?.dn ?? 0),
      };
      const spec = { ...frag, initialNudge: merged };
      const { min, max } = flatBoxFor(spec, this.build.survey);
      // 用主线程 manifold 重建该残片实体,保证与初始构造同质量
      const F_box = new SolidFactory(this.manifold).box(min, max);
      const meshId = `frag-${frag.id}`;
      this.tombScene.replaceSource(meshId, F_box);
      const entry = this.entries.find((e) => e.meshId === meshId);
      if (entry) entry.source = F_box;
      this.cutManager.invalidate(meshId);
    }
    this.requestCut(get(cutState));
  }

  getBounds(): { min: Vec3; max: Vec3 } {
    return this.bounds;
  }

  getBuild(): TombBuildResult {
    return this.build;
  }

  resize(w: number, h: number): void {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop);
    this.onFrame?.();
    this.renderer.render(this.tombScene.scene, this.camera);
  };

  dispose(): void {
    cancelAnimationFrame(this.raf);
    if (this.cutFrame) cancelAnimationFrame(this.cutFrame);
    this.pendingCut = null;
    this.cutRunning = false;
    this.cutManager.dispose();
    this.tombScene.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
