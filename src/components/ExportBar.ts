import type { AppStore } from '../store';
import { downloadSvg, exportPlanSvg, exportSectionSvg, exportWallSvg } from '../exporter';

/** 导出与场景工具条 */
export class ExportBar extends HTMLElement {
  private store: AppStore;

  constructor(store: AppStore) {
    super();
    this.store = store;
  }

  connectedCallback(): void {
    const shadow = this.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        :host { display:block; font-family:ui-monospace,Menlo,Consolas,monospace; }
        .bar { display:flex; flex-wrap:wrap; gap:8px; padding:8px 12px; background:#161b24; border:1px solid #2a3140; border-radius:8px; align-items:center; }
        .sep { width:1px; height:22px; background:#2f3848; margin:0 4px; }
        button { background:#1f2733; color:#e5e9f0; border:1px solid #354055; border-radius:6px; padding:6px 12px; font-size:11px; cursor:pointer; font-family:inherit; }
        button:hover { border-color:#88c0d0; }
        button.primary { background:#244052; border-color:#88c0d0; }
        .label { font-size:10px; color:#6b7686; }
      </style>
      <div class="bar">
        <span class="label">导出线图底图：</span>
        <button data-exp="section">剖切图 SVG</button>
        <button data-exp="plan">平面图 SVG</button>
        <button data-exp="wall">四壁交圈 SVG</button>
        <div class="sep"></div>
        <span class="label">流程演练：</span>
        <button data-scene="raise">① 起券高 +20cm</button>
        <button data-scene="east">② 切到东壁看交圈</button>
        <button data-scene="fix">③ 调灰缝补错缝</button>
        <button data-scene="front">④ 回正立面确认</button>
      </div>`;

    shadow.querySelectorAll('button[data-exp]').forEach((btn) =>
      btn.addEventListener('click', () => this.export(btn.getAttribute('data-exp')!))
    );
    shadow.querySelectorAll('button[data-scene]').forEach((btn) =>
      btn.addEventListener('click', () => this.scene(btn.getAttribute('data-scene')!))
    );
  }

  private export(kind: string): void {
    const { model, cuts, outline } = this.store;
    const stamp = `cut${Math.round(this.store.params.cutPosition * 1000)}`;
    if (kind === 'section') downloadSvg(`vault-section-${stamp}.svg`, exportSectionSvg(model, cuts, outline));
    if (kind === 'plan') downloadSvg(`vault-plan-${stamp}.svg`, exportPlanSvg(model));
    if (kind === 'wall') downloadSvg(`vault-walls-${stamp}.svg`, exportWallSvg(model));
  }

  /**
   * 内建场景，对应典型工作流；每步只改必要参数，其余保持，便于逐步观察。
   */
  private scene(name: string): void {
    const s = this.store;
    switch (name) {
      case 'raise':
        // 抬高起券高度约 20cm，层数由 α0 决定、总高随之上抬
        s.update({ springHeight: s.params.springHeight + 0.2 });
        break;
      case 'east':
        // 切到侧壁附近：把切口移到起展圆边缘，观察侧壁交圈与砖层收窄
        s.setCutPosition(s.model.springRadius * 0.92);
        break;
      case 'fix':
        // 调灰缝/墙缝相位回零，使交圈错缝落入容差，恢复交圈对齐
        s.update({ wallJointOffset: 0, twistAngle: 0 });
        break;
      case 'front':
        // 回到正中剖切，确认整顶券砖排布顺直
        s.setCutPosition(0);
        break;
    }
  }
}
