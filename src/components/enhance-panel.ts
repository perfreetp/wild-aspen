// <sat-enhance-panel> 功能3: 纹理增强参数(边缘/纹理密集区提亮)与增强前后对比开关、
// 分割位置; 实时作用于 Konva 地图与色阶画布, 面板显示纹理统计。
import { engine } from '../core/engine';
import { defineComponent } from './common';

class SatEnhancePanel extends HTMLElement {
  private unsub: (() => void) | null = null;

  connectedCallback() {
    this.innerHTML = `
      <section class="card" data-testid="enhance-panel">
        <div class="card-head">
          <span class="title">3 · 纹理增强与前后对比</span>
          <span class="spacer"></span>
          <label class="switch"><input type="checkbox" data-role="enabled" checked /><span class="track"></span>增强</label>
        </div>
        <div class="card-body">
          <div class="field">
            <div class="field-label"><span>边缘提亮(云缘/梯度)</span><b data-role="edge-val">58</b></div>
            <input type="range" min="0" max="100" step="1" value="58" data-role="edge" />
          </div>
          <div class="field">
            <div class="field-label"><span>纹理密集区提亮</span><b data-role="tex-val">46</b></div>
            <input type="range" min="0" max="100" step="1" value="46" data-role="tex" />
          </div>
          <div class="stat-grid" style="margin: 4px 0 10px">
            <div class="stat"><div class="k">边缘像元占比</div><div class="v" data-role="edge-ratio">—</div></div>
            <div class="stat"><div class="k">纹理密集占比</div><div class="v" data-role="tex-ratio">—</div></div>
          </div>
          <div class="field" style="margin-bottom:8px">
            <label class="switch" style="font-size:12.5px"><input type="checkbox" data-role="compare-on" checked /><span class="track"></span>开启增强前后对比擦除</label>
          </div>
          <div class="field" style="margin-bottom:0">
            <div class="field-label"><span>对比分割线位置(左前/右后)</span><b data-role="cmp-val">52%</b></div>
            <input type="range" min="2" max="98" step="1" value="52" data-role="cmp-pos" />
          </div>
          <div style="margin-top:9px;font-size:10.5px;color:var(--faint);line-height:1.5">
            也可以直接拖动地图上的白色 ⇔ 分割手柄; 滑块与地图双向同步。
          </div>
        </div>
      </section>`;

    const enabled = this.querySelector<HTMLInputElement>('[data-role="enabled"]')!;
    const edge = this.querySelector<HTMLInputElement>('[data-role="edge"]')!;
    const tex = this.querySelector<HTMLInputElement>('[data-role="tex"]')!;
    const cmpOn = this.querySelector<HTMLInputElement>('[data-role="compare-on"]')!;
    const cmpPos = this.querySelector<HTMLInputElement>('[data-role="cmp-pos"]')!;

    enabled.addEventListener('change', () => engine.setEnhance({ enabled: enabled.checked }));
    edge.addEventListener('input', () => {
      this.querySelector('[data-role="edge-val"]')!.textContent = edge.value;
      engine.setEnhance({ edge: +edge.value });
    });
    tex.addEventListener('input', () => {
      this.querySelector('[data-role="tex-val"]')!.textContent = tex.value;
      engine.setEnhance({ tex: +tex.value });
    });
    cmpOn.addEventListener('change', () => engine.setCompare({ enabled: cmpOn.checked }));
    cmpPos.addEventListener('input', () => {
      this.querySelector('[data-role="cmp-val"]')!.textContent = `${cmpPos.value}%`;
      engine.setCompare({ pos: +cmpPos.value / 100 });
    });

    this.unsub = engine.subscribe((e) => {
      if (e === 'enhance' || e === 'compare' || e === 'ready') this.syncControls();
    });
    this.syncControls();
  }

  disconnectedCallback() { this.unsub?.(); }

  private syncControls() {
    const en = engine.enhance;
    const enabled = this.querySelector<HTMLInputElement>('[data-role="enabled"]');
    if (!enabled) return;
    enabled.checked = en.enabled;
    const edge = this.querySelector<HTMLInputElement>('[data-role="edge"]')!;
    const tex = this.querySelector<HTMLInputElement>('[data-role="tex"]')!;
    if (document.activeElement !== edge) edge.value = String(en.edge);
    if (document.activeElement !== tex) tex.value = String(en.tex);
    this.querySelector('[data-role="edge-val"]')!.textContent = String(en.edge);
    this.querySelector('[data-role="tex-val"]')!.textContent = String(en.tex);
    const cmpOn = this.querySelector<HTMLInputElement>('[data-role="compare-on"]')!;
    cmpOn.checked = engine.compare.enabled;
    const cmpPos = this.querySelector<HTMLInputElement>('[data-role="cmp-pos"]')!;
    const pct = Math.round(engine.compare.pos * 100);
    if (document.activeElement !== cmpPos) cmpPos.value = String(pct);
    this.querySelector('[data-role="cmp-val"]')!.textContent = `${pct}%`;
    const feat = engine.tex;
    this.querySelector('[data-role="edge-ratio"]')!.textContent = feat ? `${(feat.edgeRatio * 100).toFixed(1)}%` : '—';
    this.querySelector('[data-role="tex-ratio"]')!.textContent = feat ? `${(feat.denseRatio * 100).toFixed(1)}%` : '—';
  }
}

defineComponent('sat-enhance-panel', SatEnhancePanel);
