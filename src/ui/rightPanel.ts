// <right-panel>：右侧标签容器（选型 / 架设 / 加密 / 分析 / 交付）
import { UiComponent, defineComponent } from './base';
import { engine } from '../core/engine';
import type { PanelTab } from '../core/state';

const TABS: Array<{ id: PanelTab; label: string; icon: string }> = [
  { id: 'catalog', label: '选型', icon: '▤' },
  { id: 'rig', label: '架设', icon: '⚑' },
  { id: 'layers', label: '加密', icon: '≣' },
  { id: 'analysis', label: '分析', icon: '◈' },
  { id: 'deliver', label: '交付', icon: '▣' },
];

class RightPanel extends UiComponent {
  protected template(): string {
    const nav = TABS.map(
      (t) =>
        `<button class="rp-tab" data-tab="${t.id}" data-act="switch-tab" data-id="${t.id}" type="button">
          <span class="rp-tab-icon">${t.icon}</span><span>${t.label}</span>
          ${t.id === 'analysis' ? '<span class="rp-tab-dot" data-analysis-dot hidden></span>' : ''}
        </button>`,
    ).join('');
    return `
    <nav class="rp-tabs">${nav}</nav>
    <div class="rp-body">
      <catalog-panel data-panel="catalog"></catalog-panel>
      <rig-panel data-panel="rig"></rig-panel>
      <layers-panel data-panel="layers"></layers-panel>
      <analysis-panel data-panel="analysis"></analysis-panel>
      <deliver-panel data-panel="deliver"></deliver-panel>
    </div>`;
  }

  protected mount(): void {
    this.onAction((act, el) => {
      if (act === 'switch-tab') engine.setTab(el.dataset.id as PanelTab);
    });
  }

  protected update(): void {
    const tab = engine.state.activeTab;
    this.qa<HTMLElement>('.rp-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    this.qa<HTMLElement>('[data-panel]').forEach((p) => {
      p.hidden = p.dataset.panel !== tab;
    });
    const dot = this.q<HTMLElement>('[data-analysis-dot]');
    if (dot) dot.hidden = !engine.state.analysis;
  }
}

defineComponent('right-panel', RightPanel);
