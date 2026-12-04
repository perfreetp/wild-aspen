import type { AppStore } from '../store';
import { MM_PER_M, type VaultParams } from '../types';

/** 数值字段描述：内部米用 mm（界面×1000），角度用 deg，已是毫米的用 raw */
interface FieldDef {
  key: keyof VaultParams;
  label: string;
  unit: 'mm' | 'raw' | 'deg' | 'num';
  min: number;
  max: number;
  step: number;
  hint?: string;
}

const MM_FIELDS: FieldDef[] = [
  { key: 'roomLengthX', label: '墓室沿墓道净长', unit: 'mm', min: 1000, max: 12000, step: 10 },
  { key: 'roomWidthY', label: '墓室横向净宽', unit: 'mm', min: 1000, max: 12000, step: 10 },
  { key: 'radius', label: '穹窿半径 R', unit: 'mm', min: 500, max: 10000, step: 10, hint: '由全站仪顶面曲率拟合' },
  { key: 'springHeight', label: '起券高度', unit: 'mm', min: 500, max: 8000, step: 10 },
  { key: 'brickLength', label: '砖长（环向）', unit: 'mm', min: 100, max: 800, step: 1 },
  { key: 'brickWidth', label: '砖宽（径向）', unit: 'mm', min: 50, max: 500, step: 1 },
  { key: 'brickThickness', label: '砖厚', unit: 'mm', min: 20, max: 300, step: 1 },
  { key: 'jointWidth', label: '灰缝宽度', unit: 'mm', min: 0, max: 40, step: 0.5 },
  { key: 'cutPosition', label: '剖切位置 y', unit: 'mm', min: -4000, max: 4000, step: 5, hint: '也可在平面图拖动切口' }
];

const ANGLE_FIELDS: FieldDef[] = [
  { key: 'twistAngle', label: '错缝角（层间旋转）', unit: 'deg', min: 0, max: 45, step: 0.5 },
  { key: 'wallJointOffset', label: '墙缝相位偏移', unit: 'deg', min: -30, max: 30, step: 0.5, hint: '调它补交圈错缝' },
  { key: 'mismatchToleranceMm', label: '交圈报警容差', unit: 'raw', min: 1, max: 60, step: 1 }
];

/**
 * 参数面板 Web Component：滑块 + 数字输入双向绑定。
 * 任一输入即 store.update → 整顶重排；剖切位置走 setCutPosition 轻量更新。
 */
export class ParamPanel extends HTMLElement {
  private store: AppStore;
  private root: ShadowRoot;

  constructor(store: AppStore) {
    super();
    this.store = store;
    this.root = this.attachShadow({ mode: 'open' });
  }

  connectedCallback(): void {
    this.root.innerHTML = `<style>${this.css()}</style>`;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <section class="group">
        <h3>形制与球面（mm）</h3>
        <div class="fields"></div>
      </section>
      <section class="group">
        <h3>错缝与容差</h3>
        <div class="fields-angle"></div>
      </section>
      <section class="group">
        <h3>显示开关</h3>
        <div class="toggles"></div>
      </section>
      <div class="actions">
        <button data-act="raise20">起券高度 +20cm</button>
        <button data-act="reset">恢复默认</button>
      </div>`;
    this.root.appendChild(wrap);

    this.buildFields(wrap.querySelector('.fields')!, MM_FIELDS);
    this.buildFields(wrap.querySelector('.fields-angle')!, ANGLE_FIELDS);
    this.buildToggles(wrap.querySelector('.toggles')!);
    this.bindActions(wrap);

    // 初始化所有控件显示值（含复选框勾选态）
    this.syncValues();
    this.store.subscribe(() => this.syncValues());
  }

  private css(): string {
    return `
      :host { display: block; font-family: ui-monospace, Menlo, Consolas, monospace; color: #e5e9f0; }
      .group { border: 1px solid #2a3140; border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; background:#161b24; }
      h3 { margin: 0 0 8px; font-size: 12px; color: #88c0d0; letter-spacing: .5px; }
      .field { margin-bottom: 10px; }
      .field .row { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
      .field label { font-size: 11px; color: #c8d0dd; }
      .field input[type=number] { width: 78px; background:#0f131a; border:1px solid #2f3848; color:#e5e9f0; border-radius:4px; padding:2px 4px; font-size:11px; }
      .field input[type=range] { width: 100%; margin-top:4px; accent-color:#88c0d0; }
      .hint { font-size:9.5px; color:#6b7686; }
      .toggle { display:flex; align-items:center; gap:8px; font-size:11px; margin-bottom:6px; }
      .actions { display:flex; gap:8px; flex-wrap:wrap; }
      button { background:#1f2733; color:#e5e9f0; border:1px solid #354055; border-radius:6px; padding:6px 10px; font-size:11px; cursor:pointer; font-family:inherit; }
      button:hover { background:#2a3543; border-color:#88c0d0; }
    `;
  }

  private buildFields(host: Element, defs: FieldDef[]): void {
    for (const def of defs) {
      const div = document.createElement('div');
      div.className = 'field';
      div.innerHTML = `
        <div class="row">
          <label>${def.label}</label>
          <input type="number" data-key="${def.key}" min="${def.min}" max="${def.max}" step="${def.step}">
        </div>
        <input type="range" data-rkey="${def.key}" min="${def.min}" max="${def.max}" step="${def.step}">
        ${def.hint ? `<div class="hint">${def.hint}</div>` : ''}`;
      host.appendChild(div);

      const num = div.querySelector(`input[data-key="${def.key}"]`) as HTMLInputElement;
      const rng = div.querySelector(`input[data-rkey="${def.key}"]`) as HTMLInputElement;
      const apply = (raw: number) => {
        const value = this.fromDisplay(def, raw);
        if (def.key === 'cutPosition') this.store.setCutPosition(value);
        else this.store.update({ [def.key]: value } as Partial<VaultParams>);
      };
      num.addEventListener('change', () => apply(parseFloat(num.value)));
      rng.addEventListener('input', () => {
        num.value = rng.value;
        apply(parseFloat(rng.value));
      });
    }
  }

  private buildToggles(host: Element): void {
    const toggles: { key: keyof VaultParams; label: string }[] = [
      { key: 'showNumbers', label: '砖编号' },
      { key: 'showDimensions', label: '尺寸标注' },
      { key: 'showJointDirection', label: '灰缝走向' }
    ];
    for (const t of toggles) {
      const label = document.createElement('label');
      label.className = 'toggle';
      label.innerHTML = `<input type="checkbox" data-tkey="${t.key}"> ${t.label}`;
      host.appendChild(label);
      const cb = label.querySelector('input') as HTMLInputElement;
      cb.addEventListener('change', () => this.store.update({ [t.key]: cb.checked } as Partial<VaultParams>));
    }
  }

  private bindActions(wrap: Element): void {
    wrap.querySelector('[data-act="raise20"]')!.addEventListener('click', () => {
      this.store.update({ springHeight: this.store.params.springHeight + 0.2 });
    });
    wrap.querySelector('[data-act="reset"]')!.addEventListener('click', () => this.store.reset());
  }

  /** 界面单位 → 内部单位 */
  private fromDisplay(def: FieldDef, display: number): number {
    if (def.unit === 'mm') return display / MM_PER_M;
    return display; // raw / deg / num 原样
  }

  /** 内部单位 → 界面 */
  private toDisplay(def: FieldDef, value: number): number {
    if (def.unit === 'mm') return Math.round(value * MM_PER_M * 10) / 10;
    return Math.round(value * 100) / 100;
  }

  /** 外部状态变化（如拖动切口）回填控件 */
  private syncValues(): void {
    const all = [...MM_FIELDS, ...ANGLE_FIELDS];
    for (const def of all) {
      const val = this.toDisplay(def, this.store.params[def.key] as number);
      const num = this.root.querySelector(`input[data-key="${def.key}"]`) as HTMLInputElement | null;
      const rng = this.root.querySelector(`input[data-rkey="${def.key}"]`) as HTMLInputElement | null;
      if (num && document.activeElement !== num) num.value = String(val);
      if (rng) rng.value = String(val);
    }
    for (const key of ['showNumbers', 'showDimensions', 'showJointDirection'] as const) {
      const cb = this.root.querySelector(`input[data-tkey="${key}"]`) as HTMLInputElement | null;
      if (cb) cb.checked = this.store.params[key] as boolean;
    }
  }
}
