// <deliver-panel>：定稿、布置图 SVG 预览与导出（SVG / Markdown 结论 / JSON）
import { UiComponent, defineComponent } from './base';
import { engine } from '../core/engine';
import { renderPlanSvg, renderMatchReport, layoutJson } from '../core/planDocument';
import { downloadSvg, downloadText } from './exporters';

class DeliverPanel extends UiComponent {
  private previewKey = '';

  protected template(): string {
    return `
    <div class="panel-scroll">
      <div class="panel-head">
        <h2>⑥ 布置图交付与厂家反馈</h2>
        <p>按定下的朝向、高度、层数与支撑点落成布置图；匹配结论整理给厂家做选型改进。</p>
      </div>

      <section class="card-block deliver-actions">
        <button class="btn btn-primary block-full" data-act="finalize" type="button">📐 定稿并生成布置图</button>
        <div class="btn-row">
          <button class="btn btn-ghost btn-sm" data-act="dl-svg" type="button">⬇ 导出 SVG 布置图</button>
          <button class="btn btn-ghost btn-sm" data-act="dl-md" type="button">⬇ 匹配结论 .md</button>
          <button class="btn btn-ghost btn-sm" data-act="dl-json" type="button">⬇ 方案 .json</button>
        </div>
        <button class="btn btn-ghost btn-sm block-full" data-act="open-svg" type="button">🔍 新窗口查看/打印布置图</button>
        <p class="block-note" data-final-state>尚未定稿：完成推演或手动调整后点击“定稿并生成布置图”。</p>
      </section>

      <section class="card-block">
        <div class="block-title">阵地伪装网布置图（工程图预览）</div>
        <div class="plan-preview" data-plan-preview><div class="muted">定稿后在此渲染 SVG 布置图（含朝向、高度、支撑点坐标、加密层数、南移记录与图例）。</div></div>
      </section>

      <section class="card-block">
        <div class="block-title">植被-网面匹配结论（报告预览）</div>
        <pre class="report-preview" data-report-preview>定稿后生成完整 Markdown 报告。</pre>
      </section>
    </div>`;
  }

  protected mount(): void {
    this.onAction((act) => {
      if (act === 'finalize') {
        engine.finalize();
        engine.toast('已定稿：布置图与匹配结论已生成，可导出交付');
      }
      if (act === 'dl-svg') {
        const layout = engine.finalLayout ?? engine.finalize();
        const svg = renderPlanSvg(layout, engine.state, engine.sim ?? undefined);
        downloadSvg(`阵地伪装网布置图_${layout.productId}.svg`, svg);
      }
      if (act === 'dl-md') {
        const layout = engine.finalLayout ?? engine.finalize();
        downloadText(`植被-网面匹配结论_${layout.productId}.md`, renderMatchReport(layout), 'text/markdown');
      }
      if (act === 'dl-json') {
        const layout = engine.finalLayout ?? engine.finalize();
        downloadText(`布置方案_${layout.productId}.json`, layoutJson(layout), 'application/json');
      }
      if (act === 'open-svg') {
        const layout = engine.finalLayout ?? engine.finalize();
        const svg = renderPlanSvg(layout, engine.state, engine.sim ?? undefined);
        const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank');
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
    });
  }

  protected update(): void {
    const layout = engine.finalLayout;
    const stateEl = this.q<HTMLElement>('[data-final-state]');
    if (!layout) {
      stateEl.textContent = '尚未定稿：完成推演或手动调整后点击“定稿并生成布置图”。';
      return;
    }
    stateEl.innerHTML = `已定稿 ${formatLocal(layout.finalizedAt)} ｜ ${escapeHtml(layout.productName)} ｜ 朝向 ${layout.orientationAz}° · H ${layout.heightM.toFixed(2)}m · ${layout.layers} 层 · 支撑点 ${layout.supports.length} 个${layout.relocationLog.length ? ' · 含 P-NE 南移 0.60m 记录' : ''}`;

    // 预览 SVG（用状态+sim 画真实错缝）；key 变化才重建
    const key = `${layout.finalizedAt}|${engine.state.productId}|${engine.state.relocated}|${engine.state.layers.map((l) => `${l.enabled}${l.index}`).join('')}|${engine.sim ? engine.sim.panels.length : 0}`;
    const preview = this.q<HTMLElement>('[data-plan-preview]');
    if (preview && this.previewKey !== key) {
      this.previewKey = key;
      preview.innerHTML = renderPlanSvg(layout, engine.state, engine.sim ?? undefined);
    }
    const report = this.q<HTMLPreElement>('[data-report-preview]');
    if (report) report.textContent = renderMatchReport(layout);
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formatLocal(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 19).replace('T', ' ');
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

defineComponent('deliver-panel', DeliverPanel);
