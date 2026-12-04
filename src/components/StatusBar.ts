import type { AppStore } from '../store';
import { MM_PER_M } from '../types';

/** 状态栏：实时显示层数、砖数、切口、交圈报警等派生指标 */
export class StatusBar extends HTMLElement {
  private store: AppStore;
  private root: ShadowRoot;

  constructor(store: AppStore) {
    super();
    this.store = store;
    this.root = this.attachShadow({ mode: 'open' });
  }

  connectedCallback(): void {
    this.root.innerHTML = `
      <style>
        :host { display:block; font-family:ui-monospace,Menlo,Consolas,monospace; }
        .bar { display:flex; flex-wrap:wrap; gap:18px; padding:8px 14px; background:#161b24; border:1px solid #2a3140; border-radius:8px; font-size:11px; color:#c8d0dd; }
        .item b { color:#e5e9f0; }
        .warn { color:#ff6b6b; font-weight:bold; }
        .ok { color:#88c0d0; }
      </style>
      <div class="bar" id="bar"></div>`;
    this.store.subscribe(() => this.render());
    this.render();
  }

  private render(): void {
    const { model, cuts, params } = this.store;
    const bar = this.root.getElementById('bar')!;
    const warnCount = model.mismatches.length;
    const items: { label: string; value: string; cls?: string }[] = [
      { label: '券砖层数', value: `${model.courseCount}` },
      { label: '穹顶券砖', value: `${model.stats.totalVaultBricks} 块` },
      { label: '四壁砖', value: `${model.stats.totalWallBricks} 块` },
      { label: '穹窿半径', value: `${(params.radius * MM_PER_M).toFixed(0)} mm` },
      { label: '起券高度', value: `${(params.springHeight * MM_PER_M).toFixed(0)} mm` },
      { label: '顶点总高', value: `${(model.crownZ * MM_PER_M).toFixed(0)} mm` },
      { label: '当前截断砖', value: `${cuts.length} 块` },
      {
        label: '交圈',
        value: warnCount === 0 ? '全部对齐 ✓' : `${warnCount} 处超容差`,
        cls: warnCount === 0 ? 'ok' : 'warn'
      }
    ];
    bar.innerHTML = items.map((i) => `<span class="item ${i.cls ?? ''}">${i.label} <b>${i.value}</b></span>`).join('');
  }
}
