/**
 * <param-panel>：左侧参数面板（Web Component）。
 * 所有控件直接写入 store；store 变化时单向同步控件值（引导动作/重置会改值），
 * 不在每次重排时重建 DOM，避免滑块拖动丢焦点。
 */
import { store } from './store';
import { DEFAULTS, WALL_IDS } from '../core/geometry';
import type { LayoutParams, WallId } from '../core/types';

interface SliderCfg {
  key: keyof LayoutParams;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  digits: number;
  scale?: number; // 显示缩放（如 m -> mm）
  format?: (v: number) => string;
}

const SLIDERS: Array<{ group: string; items: SliderCfg[] }> = [
  {
    group: '勘测曲率与墓室形制（全站仪成果）',
    items: [
      { key: 'domeRadius', label: '穹窿曲率半径 R', min: 1.8, max: 4.5, step: 0.01, unit: 'm', digits: 2 },
      { key: 'springHeight', label: '起券高度 h₀', min: 1.8, max: 3.2, step: 0.01, unit: 'm', digits: 2 },
      { key: 'chamberLength', label: '墓室净长 L（沿墓道）', min: 3.0, max: 6.0, step: 0.05, unit: 'm', digits: 2 },
      { key: 'chamberWidth', label: '墓室净宽 W（东西）', min: 2.8, max: 5.0, step: 0.05, unit: 'm', digits: 2 },
      { key: 'wallThickness', label: '四壁墙厚', min: 0.24, max: 0.6, step: 0.02, unit: 'm', digits: 2 },
    ],
  },
  {
    group: '砖模数（改任一参数整顶重排）',
    items: [
      { key: 'brickLen', label: '砖长（环向）', min: 0.18, max: 0.32, step: 0.005, unit: 'mm', digits: 0, scale: 1000 },
      { key: 'brickWid', label: '砖宽（券向）', min: 0.08, max: 0.18, step: 0.005, unit: 'mm', digits: 0, scale: 1000 },
      { key: 'mortar', label: '灰缝宽度', min: 0.005, max: 0.02, step: 0.001, unit: 'mm', digits: 0, scale: 1000 },
    ],
  },
  {
    group: '排砖错缝与灰缝走向',
    items: [
      { key: 'jointPhase', label: '灰缝走向相位（沿缝补偿）', min: 0, max: 1, step: 0.01, unit: '%', digits: 0, scale: 100 },
      { key: 'jointSkewDeg', label: '灰缝走向偏角', min: -15, max: 15, step: 1, unit: '°', digits: 0 },
    ],
  },
  {
    group: '剖切位置（沿墓道方向切面 y）',
    items: [{ key: 'cutY', label: '切口横向位置 y', min: -1.8, max: 1.8, step: 0.01, unit: 'm', digits: 2 }],
  },
];

const TOGGLES: Array<{ key: keyof LayoutParams; label: string }> = [
  { key: 'showNumbers', label: '砖编号' },
  { key: 'showDims', label: '尺寸标注' },
  { key: 'showJoints', label: '灰缝走向线' },
  { key: 'showCutPlane', label: '切口线' },
  { key: 'showAxes', label: '轴线 / 墓道' },
];

export class ParamPanel extends HTMLElement {
  private refs = new Map<keyof LayoutParams, { input: HTMLInputElement; value: HTMLElement; cfg: SliderCfg }>();
  private layerInput: HTMLInputElement | null = null;
  private layerReadout: HTMLElement | null = null;
  private cutSlider: HTMLInputElement | null = null;
  private wallBtns = new Map<WallId, HTMLButtonElement>();
  private unsub: (() => void) | null = null;

  connectedCallback(): void {
    if (this.childElementCount > 0) return;
    this.className = 'panel param-panel';
    this.render();
    this.unsub = store.subscribe(() => this.sync());
    this.sync();
  }

  disconnectedCallback(): void {
    this.unsub?.();
  }

  private fmt(cfg: SliderCfg, v: number): string {
    if (cfg.format) return cfg.format(v);
    const displayed = cfg.scale ? v * cfg.scale : v;
    return `${displayed.toFixed(cfg.digits)} ${cfg.unit}`;
  }

  private render(): void {
    const root = document.createElement('div');
    root.className = 'param-scroll';

    // 标题 + 重置
    root.innerHTML = `
      <div class="panel-head">
        <h2>参数与排砖控制</h2>
        <button class="btn btn-ghost btn-sm" data-act="reset" title="恢复默认勘测与砖模参数">重置</button>
      </div>
      <div class="param-rule" id="rule-note"></div>
    `;

    for (const group of SLIDERS) {
      const fs = document.createElement('fieldset');
      fs.className = 'param-group';
      fs.innerHTML = `<legend>${group.group}</legend>`;
      for (const cfg of group.items) {
        const row = document.createElement('div');
        row.className = 'slider-row';
        row.innerHTML = `
          <div class="slider-label">
            <label for="ctrl-${cfg.key}">${cfg.label}</label>
            <span class="slider-value" id="val-${cfg.key}"></span>
          </div>
          <input type="range" id="ctrl-${cfg.key}" class="slider"
            min="${cfg.min}" max="${cfg.max}" step="${cfg.step}"
            value="${(store.state.params[cfg.key] as number).toString()}" />
        `;
        fs.appendChild(row);
        const input = row.querySelector<HTMLInputElement>(`#ctrl-${cfg.key}`)!;
        const value = row.querySelector<HTMLElement>(`#val-${cfg.key}`)!;
        this.refs.set(cfg.key, { input, value, cfg });
        input.addEventListener('input', () => {
          const v = parseFloat(input.value);
          store.patchParams({ [cfg.key]: v } as Partial<LayoutParams>);
        });
        if (cfg.key === 'springHeight') {
          const quick = document.createElement('button');
          quick.className = 'btn btn-warn btn-xs';
          quick.textContent = '起券 +20cm（演示）';
          quick.dataset.act = 'raise';
          row.appendChild(quick);
        }
        if (cfg.key === 'cutY') {
          const quickRow = document.createElement('div');
          quickRow.className = 'quick-row';
          quickRow.innerHTML = `
            <button class="btn btn-xs" data-cut="0">中脊 y=0</button>
            <button class="btn btn-xs btn-danger-soft" data-cut="east">切到东壁</button>
            <button class="btn btn-xs" data-cut="west">切到西壁</button>
          `;
          row.appendChild(quickRow);
          this.cutSlider = input;
          quickRow.querySelectorAll<HTMLButtonElement>('[data-cut]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const kind = btn.dataset.cut;
              if (kind === 'east') store.actionCutEast();
              else if (kind === 'west') {
                const W = store.state.params.chamberWidth;
                store.patchParams({ cutY: -W / 2, activeWall: 'west' });
                store.setView('section');
                store.toast(`已切到西壁（y=${(-W / 2).toFixed(2)}m）查看交圈`, 'info');
              } else {
                store.patchParams({ cutY: 0 });
              }
            });
          });
        }
      }
      root.appendChild(fs);
    }

    // 层数（自动/手动）
    const layerFs = document.createElement('fieldset');
    layerFs.className = 'param-group';
    layerFs.innerHTML = `
      <legend>穹窿砖层数（核定结果）</legend>
      <div class="layer-row">
        <label>手动层数 <input type="number" id="ctrl-layer" min="0" max="64" step="1" value="0" /></label>
        <button class="btn btn-ghost btn-xs" data-act="layer-auto">恢复自动核定</button>
      </div>
      <div class="layer-readout" id="layer-readout"></div>
    `;
    root.appendChild(layerFs);
    const layerInput = layerFs.querySelector<HTMLInputElement>('#ctrl-layer')!;
    this.layerInput = layerInput;
    this.layerReadout = layerFs.querySelector<HTMLElement>('#layer-readout');
    layerInput.addEventListener('change', () => {
      const v = Math.max(0, Math.min(64, Math.round(parseFloat(layerInput.value) || 0)));
      store.patchParams({ layerCount: v });
    });
    layerFs.querySelector('[data-act="layer-auto"]')!.addEventListener('click', () => {
      store.patchParams({ layerCount: 0 });
    });

    // 错缝方式
    const bondFs = document.createElement('fieldset');
    bondFs.className = 'param-group';
    bondFs.innerHTML = `
      <legend>错缝方式</legend>
      <div class="seg" role="group">
        <button class="seg-btn" data-bond="half">每皮半砖错缝</button>
        <button class="seg-btn" data-bond="full">上下皮顺砌对齐</button>
      </div>
      <button class="btn btn-primary btn-block" data-act="align-east">按东壁交圈自动对缝（求解灰缝相位）</button>
    `;
    root.appendChild(bondFs);
    bondFs.querySelectorAll<HTMLButtonElement>('[data-bond]').forEach((btn) => {
      btn.addEventListener('click', () => store.patchParams({ staggerMode: btn.dataset.bond as LayoutParams['staggerMode'] }));
    });
    bondFs.querySelector('[data-act="align-east"]')!.addEventListener('click', () => store.actionAutoAlign('east'));

    // 查看墙面
    const wallFs = document.createElement('fieldset');
    wallFs.className = 'param-group';
    wallFs.innerHTML = `<legend>四壁砌法查看</legend><div class="seg seg-4">${WALL_IDS.map(
      (w) => `<button class="seg-btn" data-wall="${w.id}">${w.name.replace('（墓道端）', '')}</button>`,
    ).join('')}</div>`;
    root.appendChild(wallFs);
    wallFs.querySelectorAll<HTMLButtonElement>('[data-wall]').forEach((btn) => {
      const wid = btn.dataset.wall as WallId;
      this.wallBtns.set(wid, btn);
      btn.addEventListener('click', () => {
        store.patchParams({ activeWall: wid });
        store.setView('walls');
      });
    });

    // 标注开关
    const togFs = document.createElement('fieldset');
    togFs.className = 'param-group';
    togFs.innerHTML = `<legend>编号与尺寸标注</legend><div class="toggles">${TOGGLES.map(
      (t) => `<label class="switch-row"><input type="checkbox" data-toggle="${t.key}" ${store.state.params[t.key] ? 'checked' : ''} /><span>${t.label}</span></label>`,
    ).join('')}</div>
      <div class="layer-row"><label>编号起始号 <input type="number" id="num-start" min="1" max="9999" step="1" value="${store.state.params.numberStart}" /></label></div>`;
    root.appendChild(togFs);
    togFs.querySelectorAll<HTMLInputElement>('[data-toggle]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const key = cb.dataset.toggle as keyof LayoutParams;
        store.patchParams({ [key]: cb.checked } as Partial<LayoutParams>);
      });
    });
    const numStart = togFs.querySelector<HTMLInputElement>('#num-start')!;
    numStart.addEventListener('change', () => {
      const v = Math.max(1, Math.min(9999, Math.round(parseFloat(numStart.value) || 1)));
      store.patchParams({ numberStart: v });
    });

    // 恢复默认参数按钮（底部）
    const foot = document.createElement('div');
    foot.className = 'param-foot';
    foot.innerHTML = `<button class="btn btn-ghost btn-block" data-act="reset2">恢复全部默认参数</button>
      <p class="hint">排砖规则：层距 = 砖宽 + 灰缝；层数按券弧展开长核定，起券标高联动起券环皮数。任意参数改动即时整顶重排。</p>`;
    root.appendChild(foot);

    root.querySelector('[data-act="reset"]')!.addEventListener('click', () => store.resetAll());
    root.querySelector('[data-act="reset2"]')!.addEventListener('click', () => store.resetAll());
    root.querySelector('[data-act="raise"]')!.addEventListener('click', () => store.actionRaiseSpring());

    this.appendChild(root);
  }

  /** 外部状态 -> 控件同步（不重建 DOM） */
  private sync(): void {
    const p = store.state.params;
    for (const [key, ref] of this.refs) {
      const v = p[key] as number;
      // cutY 滑块范围随 W 调整
      if (key === 'cutY' && this.cutSlider) {
        const lim = p.chamberWidth / 2;
        this.cutSlider.min = (-lim).toFixed(2);
        this.cutSlider.max = lim.toFixed(2);
      }
      if (document.activeElement !== ref.input || key === 'cutY') {
        ref.input.value = String(v);
      }
      ref.value.textContent = this.fmt(ref.cfg, v);
    }
    if (this.layerInput && this.layerReadout) {
      this.layerInput.value = String(p.layerCount);
      const n = store.model.stats.layerCount;
      const jEast = store.model.junctions.east;
      this.layerReadout.innerHTML =
        p.layerCount > 0
          ? `手动指定 <b>${p.layerCount}</b> 层（当前模型 ${n} 层）`
          : `自动核定 <b>${n}</b> 层 · 穹窿砖 ${store.model.stats.domeBrickCount} 块`;
      void DEFAULTS;
      void jEast;
    }
    // 错缝按钮态
    this.querySelectorAll<HTMLButtonElement>('[data-bond]').forEach((b) => {
      b.classList.toggle('active', b.dataset.bond === p.staggerMode);
    });
    // 墙面按钮态
    this.wallBtns.forEach((btn, wid) => btn.classList.toggle('active', wid === p.activeWall));
    // 开关态
    this.querySelectorAll<HTMLInputElement>('[data-toggle]').forEach((cb) => {
      const key = cb.dataset.toggle as keyof LayoutParams;
      cb.checked = Boolean(p[key]);
    });
    // 规则说明
    const note = this.querySelector<HTMLElement>('#rule-note');
    if (note) note.textContent = store.model.ruleNote;
  }
}

customElements.define('param-panel', ParamPanel);
