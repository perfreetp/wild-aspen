// <analysis-panel>：遮挡接触清单（manifold 布尔体积）、覆盖统计、实时匹配结论
import { UiComponent, defineComponent } from './base';
import { engine } from '../core/engine';
import { buildMatchSummary } from '../core/planDocument';
import type { ContactResult } from '../core/types';

const KIND_META: Record<ContactResult['kind'], { label: string; cls: string }> = {
  'poke-ridge': { label: '顶起褶裥', cls: 'k-poke' },
  'compact-contact': { label: '压实贴合', cls: 'k-compact' },
  'edge-near': { label: '边缘邻近', cls: 'k-edge' },
  clear: { label: '净空/背景', cls: 'k-clear' },
};

class AnalysisPanel extends UiComponent {
  private lastAnalysis: unknown = null;

  protected template(): string {
    return `
    <div class="panel-scroll">
      <div class="panel-head">
        <h2>⑤ 遮挡关系与布尔分析</h2>
        <p>three.js 场景中的遮挡由深度与半透明块呈现；重叠压实量由 manifold-3d 布尔交计算。</p>
      </div>
      <div class="card-block">
        <div class="block-title">manifold-3d 状态</div>
        <div class="manifold-status">
          <span class="hud-dot loading" data-an-dot></span>
          <span data-an-text>初始化中…</span>
        </div>
        <div class="metric-grid four">
          <div class="metric"><span>网-植被重叠</span><b data-metric="contactVol">–</b><em>L</em></div>
          <div class="metric"><span>层间叠压</span><b data-metric="layerOverlap">–</b><em>L</em></div>
          <div class="metric"><span>补缝面积</span><b data-metric="seam">–</b><em>m²</em></div>
          <div class="metric"><span>残留透空</span><b data-metric="gap">–</b><em>m²</em></div>
        </div>
      </div>
      <section class="card-block">
        <div class="block-title">植被-网面接触清单</div>
        <div class="contact-list" data-contact-list><div class="muted">分析计算中…</div></div>
      </section>
      <section class="card-block">
        <div class="block-title">植被-网面匹配结论（实时）</div>
        <ul class="match-list" data-match-list></ul>
      </section>
    </div>`;
  }

  protected mount(): void {
    this.onAction((act, el) => {
      if (act === 'select-contact') engine.selectVeg(el.dataset.id ?? null);
    });
  }

  protected update(): void {
    const st = engine.state;
    const dot = this.q<HTMLElement>('[data-an-dot]');
    const txt = this.q<HTMLElement>('[data-an-text]');
    dot.className = `hud-dot ${st.manifoldStatus}`;
    txt.textContent =
      st.manifoldStatus === 'ready' ? 'WASM 布尔分析就绪（网面薄实体 × 植被块 / 多层并交）'
      : st.manifoldStatus === 'error' ? 'WASM 不可用，已回退几何采样结果'
      : 'manifold-3d WASM 加载中…';

    const a = st.analysis;
    if (a) {
      const totalVol = a.contacts.reduce((s, c) => s + c.overlapVolume, 0);
      this.q<HTMLElement>(`[data-metric="contactVol"]`).textContent = (totalVol * 1000).toFixed(1);
      this.q<HTMLElement>(`[data-metric="layerOverlap"]`).textContent = (a.coverage.layerOverlapVolume * 1000).toFixed(1);
      this.q<HTMLElement>(`[data-metric="seam"]`).textContent = a.coverage.seamFilledArea.toFixed(2);
      this.q<HTMLElement>(`[data-metric="gap"]`).textContent = a.coverage.residualGapArea.toFixed(2);
    }

    if (a && a !== this.lastAnalysis) {
      this.lastAnalysis = a;
      const list = this.q<HTMLElement>('[data-contact-list]');
      const ordered = [...a.contacts].sort((x, y) => {
        const rank = (k: ContactResult['kind']) => (k === 'poke-ridge' ? 0 : k === 'compact-contact' ? 1 : k === 'edge-near' ? 2 : 3);
        return rank(x.kind) - rank(y.kind) || y.overlapVolume - x.overlapVolume;
      });
      list.innerHTML = ordered
        .map((c) => {
          const meta = KIND_META[c.kind];
          return `
        <button class="contact-row ${st.selectedVegId === c.vegId ? 'selected' : ''}" data-act="select-contact" data-id="${c.vegId}" type="button">
          <span class="kind-badge ${meta.cls}">${meta.label}</span>
          <span class="contact-main">
            <span class="contact-title">${c.vegId} · ${c.vegName}</span>
            <span class="contact-concl">${c.conclusion}</span>
            <span class="contact-nums">穿透/顶起 ${c.penetration.toFixed(2)}m ｜ 褶幅 ${c.ridgeAmplitude.toFixed(2)}m ｜ 布尔重叠 ${(c.overlapVolume * 1000).toFixed(1)}L</span>
          </span>
        </button>`;
        })
        .join('');
    }
    // 选中态同步（不重建列表）
    this.qa<HTMLElement>('.contact-row').forEach((row) => {
      row.classList.toggle('selected', row.dataset.id === st.selectedVegId);
    });

    // 实时匹配结论（每次同步刷新量化数字）
    const matchEl = this.q<HTMLElement>('[data-match-list]');
    const summary = buildMatchSummary(st, a);
    if (matchEl) {
      matchEl.innerHTML = summary.map((m) => `<li>${m}</li>`).join('');
    }
  }
}

defineComponent('analysis-panel', AnalysisPanel);
