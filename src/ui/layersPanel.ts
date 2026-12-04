// <layers-panel>：加密层叠加、错缝相位说明、多层遮光/补缝量化
import { UiComponent, defineComponent } from './base';
import { engine } from '../core/engine';
import { getProduct } from '../core/surveyData';

class LayersPanel extends UiComponent {
  protected template(): string {
    const cards = [1, 2, 3]
      .map((i) => {
        const meta =
          i === 1
            ? { name: 'L1 主网层', desc: '选定产品主网，按 6 支撑点张挂', phase: '相位 0（拼缝模数基准）' }
            : i === 2
              ? { name: 'L2 加密层（错缝）', desc: '同产品叠加，拼缝错开 0.5 模数，盖住 L1 缝', phase: '相位 0.50 / 0.50 模数' }
              : { name: 'L3 加密层（再错缝）', desc: '第三层，相位 0.25 / 0.75 模数，补足光学遮光', phase: '相位 0.25 / 0.75 模数' };
        return `
        <article class="layer-card" data-layer-card="${i}">
          <header>
            <span class="layer-index">L${i}</span>
            <div class="layer-head-text">
              <b>${meta.name}</b>
              <span>${meta.desc}</span>
              <span class="layer-phase">${meta.phase}</span>
            </div>
            <button class="switch" data-act="toggle-layer" data-i="${i}" type="button" role="switch" aria-label="开关 L${i}">
              <span class="switch-track"><span class="switch-thumb"></span></span>
            </button>
          </header>
        </article>`;
      })
      .join('');

    return `
    <div class="panel-scroll">
      <div class="panel-head">
        <h2>④ 加密层与补缝分析</h2>
        <p>一层一叠加上去：第二层错缝补住 L1 拼缝，第三层把累计遮光率推到接近全遮。</p>
      </div>

      <div class="btn-row">
        <button class="btn btn-primary btn-sm" data-act="add-layer-2" type="button">＋ 加第二层</button>
        <button class="btn btn-primary btn-sm" data-act="add-layer-3" type="button">＋ 加第三层</button>
        <button class="btn btn-ghost btn-sm" data-act="only-layer-1" type="button">只留主网</button>
      </div>

      <div class="layer-list">${cards}</div>

      <section class="card-block">
        <div class="block-title">多层遮光与补缝量化 <span class="block-hint">采样自网面图案模型 + manifold 实体</span></div>
        <div class="metric-grid">
          <div class="metric"><span>网面域</span><b data-metric="domain">–</b><em>m²</em></div>
          <div class="metric"><span>拼缝补住</span><b data-metric="seam">–</b><em>m²</em></div>
          <div class="metric"><span>残留透空</span><b data-metric="gap">–</b><em>m²</em></div>
          <div class="metric"><span>叠层实体</span><b data-metric="union">–</b><em>L</em></div>
        </div>
        <div class="shade-bars" data-shade-bars></div>
        <button class="btn btn-ghost btn-sm block-full" data-act="toggle-heat" type="button" data-heat-btn>🌡 显示透空/补缝热力图</button>
        <p class="block-note" data-layer-explain></p>
      </section>
    </div>`;
  }

  protected mount(): void {
    this.onAction((act, el) => {
      if (act === 'toggle-layer') engine.toggleLayer(Number(el.dataset.i));
      if (act === 'add-layer-2') engine.setLayerCount(2);
      if (act === 'add-layer-3') engine.setLayerCount(3);
      if (act === 'only-layer-1') engine.setLayerCount(1);
      if (act === 'toggle-heat') engine.toggleFlag('showHeatmap');
    });
  }

  protected update(): void {
    const st = engine.state;
    const product = getProduct(st.productId);
    for (const l of st.layers) {
      const card = this.q<HTMLElement>(`[data-layer-card="${l.index}"]`);
      card?.classList.toggle('enabled', l.enabled);
      const sw = this.q<HTMLButtonElement>(`[data-act="toggle-layer"][data-i="${l.index}"]`);
      sw?.classList.toggle('on', l.enabled);
      sw?.setAttribute('aria-checked', String(l.enabled));
    }
    const heatBtn = this.q<HTMLButtonElement>('[data-heat-btn]');
    heatBtn?.classList.toggle('active', st.showHeatmap);
    heatBtn.textContent = st.showHeatmap ? '🌡 隐藏热力图' : '🌡 显示透空/补缝热力图';

    const a = st.analysis?.coverage;
    const setMetric = (key: string, text: string) => {
      const el = this.q<HTMLElement>(`[data-metric="${key}"]`);
      if (el) el.textContent = text;
    };
    if (a) {
      setMetric('domain', a.domainArea.toFixed(1));
      setMetric('seam', a.seamFilledArea.toFixed(2));
      setMetric('gap', a.residualGapArea.toFixed(2));
      setMetric('union', (a.layerUnionVolume * 1000).toFixed(1));
      const bars = this.q<HTMLElement>('[data-shade-bars]');
      const enabledCount = st.layers.filter((l) => l.enabled).length;
      bars.innerHTML = a.shadedArea
        .map((area, i) => {
          const total = a.domainArea || 1;
          const pct = Math.min(100, (area / total) * 100);
          const shadePct = ((1 - Math.pow(1 - product.shadeRate, i + 1)) * 100).toFixed(1);
          return `<div class="shade-row">
            <span class="shade-label">累计 L${i + 1}</span>
            <span class="shade-track"><span class="shade-fill l${i + 1}" style="width:${pct.toFixed(1)}%"></span></span>
            <span class="shade-val">${area.toFixed(1)} m² · 理论遮光 ${shadePct}%</span>
          </div>`;
        })
        .join('');
      const explain = this.q<HTMLElement>('[data-layer-explain]');
      if (explain) {
        if (enabledCount === 1) {
          explain.textContent = `当前仅 L1（遮光率 ${(product.shadeRate * 100).toFixed(0)}%）：2m 拼缝为真实缝隙，网孔处透空；加上 L2 并错缝 0.5 模数可补住拼缝。`;
        } else if (enabledCount === 2) {
          explain.textContent = `L2 错缝后拼缝补住 ${a.seamFilledArea.toFixed(2)} m²；双层累计理论遮光约 ${((1 - Math.pow(1 - product.shadeRate, 2)) * 100).toFixed(1)}%，仍有少量网孔叠加透空，可加 L3。`;
        } else {
          explain.textContent = `三层累计理论遮光约 ${((1 - Math.pow(1 - product.shadeRate, 3)) * 100).toFixed(1)}%；残留透空 ${a.residualGapArea.toFixed(2)} m² 集中在网面域边与采样阈值区，架设时应在边缘加收边绳或用植被自然遮挡。`;
        }
      }
    } else {
      setMetric('domain', '…');
      setMetric('seam', '…');
      setMetric('gap', '…');
      setMetric('union', '…');
      this.q<HTMLElement>('[data-shade-bars]').innerHTML = '<div class="muted">manifold 分析计算中…</div>';
    }
  }
}

defineComponent('layers-panel', LayersPanel);
