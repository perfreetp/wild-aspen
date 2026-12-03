/**
 * 全局状态仓库（极简发布订阅）：参数、视图、选中、引导步骤、Toast、导出标记。
 * 参数任何变化都会重新生成 LayoutModel —— “改一个参数整顶重排”。
 */
import { DEFAULTS } from '../core/geometry';
import type { LayoutParams, ViewId, WallId } from '../core/types';
import { generateLayout, solvePhaseForWall } from '../core/generate';
import type { LayoutModel } from '../core/types';

export interface ToastMsg {
  id: number;
  text: string;
  tone: 'info' | 'ok' | 'bad';
}

export interface StudioState {
  params: LayoutParams;
  view: ViewId;
  selectedId: string | null;
  toasts: ToastMsg[];
  guideRunning: boolean;
  guideStep: number; // -1 未开始；0..5 当前/目标步骤
  exported: boolean;
  fitToken: number;
  pngBusy: boolean;
}

type Listener = (s: StudioState) => void;

class StudioStore {
  state: StudioState;
  private listeners = new Set<Listener>();
  private toastSeq = 1;

  constructor() {
    const params: LayoutParams = { ...DEFAULTS };
    this.state = {
      params,
      view: 'plan',
      selectedId: null,
      toasts: [],
      guideRunning: false,
      guideStep: -1,
      exported: false,
      fitToken: 0,
      pngBusy: false,
    };
    // 预生成一次模型挂在状态外，供组件同步读取
    this.model = generateLayout(params);
  }

  model: LayoutModel;

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    this.listeners.forEach((fn) => fn(this.state));
  }

  /** 更新参数并整顶重排 */
  patchParams(patch: Partial<LayoutParams>): void {
    this.state.params = { ...this.state.params, ...patch };
    this.model = generateLayout(this.state.params);
    if (patch.chamberWidth !== undefined) {
      // 切口不得超出新的半宽
      const lim = this.state.params.chamberWidth / 2;
      if (Math.abs(this.state.params.cutY) > lim) {
        this.state.params.cutY = Math.sign(this.state.params.cutY) * lim;
        this.model = generateLayout(this.state.params);
      }
    }
    this.emit();
  }

  setView(view: ViewId): void {
    if (this.state.view === view) return;
    this.state.view = view;
    this.emit();
  }

  select(id: string | null): void {
    this.state.selectedId = id;
    this.emit();
  }

  requestFit(): void {
    this.state.fitToken += 1;
    this.emit();
  }

  markExported(): void {
    this.state.exported = true;
    this.emit();
  }

  setPngBusy(b: boolean): void {
    this.state.pngBusy = b;
    this.emit();
  }

  toast(text: string, tone: ToastMsg['tone'] = 'info', ms = 3600): void {
    const id = this.toastSeq++;
    this.state.toasts = [...this.state.toasts, { id, text, tone }];
    this.emit();
    window.setTimeout(() => {
      this.state.toasts = this.state.toasts.filter((t) => t.id !== id);
      this.emit();
    }, ms);
  }

  dismissToast(id: number): void {
    this.state.toasts = this.state.toasts.filter((t) => t.id !== id);
    this.emit();
  }

  resetAll(): void {
    this.state.params = { ...DEFAULTS };
    this.state.selectedId = null;
    this.state.view = 'plan';
    this.model = generateLayout(this.state.params);
    this.state.guideStep = -1;
    this.state.guideRunning = false;
    this.emit();
    this.toast('已恢复勘测基准参数（R=2.60m，h₀=2.30m，砖 240×115，灰缝 10mm）', 'ok');
  }

  /** 场景动作 1：起券高度抬高约 20cm，层数联动 */
  actionRaiseSpring(): void {
    const before = this.model.stats.layerCount;
    const target = Math.round((this.state.params.springHeight + 0.2) * 100) / 100;
    this.patchParams({ springHeight: target, layerCount: 0 });
    const after = this.model.stats.layerCount;
    this.toast(`起券高度 h₀ → ${target.toFixed(2)} m（+20cm）；砖层数核定 ${before} → ${after} 层，整顶已重排`, 'ok', 5200);
  }

  /** 场景动作 2：切到东壁交圈 */
  actionCutEast(): void {
    const W = this.state.params.chamberWidth;
    this.patchParams({ cutY: W / 2, activeWall: 'east' });
    this.setView('section');
    const j = this.model.junctions.east;
    window.setTimeout(() => {
      this.toast(
        j.aligned
          ? `已切到东壁（y=+${(W / 2).toFixed(2)}m）：交圈对缝偏差 ${j.maxDeviationMm}mm`
          : `已切到东壁（y=+${(W / 2).toFixed(2)}m）：墙顶皮与穹窿底圈错缝偏差 ${j.maxDeviationMm}mm，交圈对不齐`,
        j.aligned ? 'ok' : 'bad',
        5600,
      );
    }, 120);
  }

  /** 场景动作 3：按当前墙（默认东壁）实测缝位求解并施加灰缝走向补偿 */
  actionAutoAlign(wallId: WallId = 'east'): void {
    const sol = solvePhaseForWall(this.model.params, this.model.rings, wallId);
    this.patchParams({ jointPhase: Math.round(sol.phase * 100) / 100 });
    const j = this.model.junctions[wallId];
    this.toast(
      j.aligned
        ? `灰缝走向相位补偿已施加（${(sol.phase * 100).toFixed(0)}% 砖距）：${j.name}交圈最大偏差降至 ${j.maxDeviationMm}mm，对缝合格`
        : `补偿后${j.name}偏差 ${j.maxDeviationMm}mm，可再拖动「灰缝走向相位」微调`,
      j.aligned ? 'ok' : 'bad',
      5200,
    );
  }

  /** 场景动作 4：切回正立面确认 */
  actionBackElevation(): void {
    this.setView('elevation');
    const j = this.model.junctions.east;
    this.toast(
      j.aligned
        ? '已切回正立面：各层券砖错缝顺直、交圈闭合，排布确认无误'
        : '正立面排布已刷新；东壁交圈仍有偏差，请先完成灰缝对缝',
      j.aligned ? 'ok' : 'bad',
      4600,
    );
  }

  setGuideStep(step: number): void {
    this.state.guideStep = step;
    this.emit();
  }

  setGuideRunning(r: boolean): void {
    this.state.guideRunning = r;
    this.emit();
  }
}

export const store = new StudioStore();
