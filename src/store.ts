import { DEFAULT_PARAMS, type VaultModel, type VaultParams } from './types';
import { buildVaultModel } from './vault';
import { buildSection, type CutBrick, type SectionOutline } from './section';

/**
 * 应用状态：保存参数与派生模型。
 * 任一参数变更都重新 buildVaultModel（整顶重排），再按当前切口重建剖切，
 * 最后发出 change 事件，三个 PixiJS 视图与状态栏统一刷新。
 */
export class AppStore extends EventTarget {
  params: VaultParams;
  model: VaultModel;
  cuts: CutBrick[];
  outline: SectionOutline | null;

  constructor(initial: VaultParams = DEFAULT_PARAMS) {
    super();
    this.params = { ...initial };
    this.model = buildVaultModel(this.params);
    const sec = buildSection(this.model, this.params.cutPosition);
    this.cuts = sec.cuts;
    this.outline = sec.outline;
  }

  /** 更新一个或多个参数并整顶重排 */
  update(patch: Partial<VaultParams>): void {
    this.params = { ...this.params, ...patch };
    this.model = buildVaultModel(this.params);
    const sec = buildSection(this.model, this.params.cutPosition);
    this.cuts = sec.cuts;
    this.outline = sec.outline;
    this.emit();
  }

  /** 仅拖动切口：模型不变，只重建剖切（轻量） */
  setCutPosition(cutY: number): void {
    const clamped = Math.max(-this.model.springRadius, Math.min(this.model.springRadius, cutY));
    if (Math.abs(clamped - this.params.cutPosition) < 1e-6) return;
    this.params = { ...this.params, cutPosition: clamped };
    const sec = buildSection(this.model, clamped);
    this.cuts = sec.cuts;
    this.outline = sec.outline;
    this.emit();
  }

  reset(): void {
    this.update({ ...DEFAULT_PARAMS });
  }

  subscribe(handler: () => void): () => void {
    const listener = () => handler();
    this.addEventListener('change', listener);
    return () => this.removeEventListener('change', listener);
  }

  private emit(): void {
    this.dispatchEvent(new Event('change'));
  }
}

export const store = new AppStore();
