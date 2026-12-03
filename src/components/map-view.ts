// <sat-map-view> 功能5 主视图: 承载 Konva MapStage, 提供图层显隐工具条与色阶缩略图例。
import { engine } from '../core/engine';
import { defineComponent } from './common';
import { MapStage } from '../konva/map-stage';
import { gradientCss, stopRange } from '../core/colormap';

const LAYER_ITEMS: { key: keyof typeof engine.layers; label: string }[] = [
  { key: 'base', label: '伪彩底图' },
  { key: 'coldHighlight', label: '冷值高亮' },
  { key: 'contours', label: '分块描边' },
  { key: 'labels', label: '编号' },
  { key: 'cutLine', label: '切面线' },
];

class SatMapView extends HTMLElement {
  private stage: MapStage | null = null;
  private unsub: (() => void) | null = null;

  connectedCallback() {
    this.innerHTML = `
      <section class="card map-card" data-testid="map-card">
        <div class="card-head">
          <span class="title">5 · 伪彩底图叠加云块轮廓(Konva 图层合成)</span>
          <span class="spacer"></span>
          <span class="chip" data-role="map-count"><span class="dot"></span><span data-role="count">0</span> 块轮廓</span>
        </div>
        <div class="card-body map-body">
          <div class="map-host" data-role="host" data-testid="map-host"></div>
          <div class="map-toolbar" data-role="toolbar">
            ${LAYER_ITEMS.map((it) => `<label class="check-pill on" data-layer="${it.key}"><input type="checkbox" checked data-layer-input="${it.key}"/>${it.label}</label>`).join('')}
          </div>
          <div class="map-hint">点击轮廓/编号联动选中 · 拖白色 ⇔ 分割线对比增强</div>
          <div class="map-legend" data-role="legend">
            <div>亮温色阶(K)</div>
            <div class="lg-bar" data-role="lg-bar"></div>
            <div class="lg-labels"><span data-role="lg-min">190</span><span>冷色=冷云顶</span><span data-role="lg-max">302</span></div>
          </div>
        </div>
      </section>`;

    const host = this.querySelector<HTMLDivElement>('[data-role="host"]')!;
    // 等一帧让布局完成再建 Stage
    requestAnimationFrame(() => {
      if (!this.isConnected) return;
      this.stage = new MapStage(host);
      engine.mapCaptureProvider = () => this.stage?.capture(2) ?? null;
    });

    this.querySelectorAll<HTMLInputElement>('[data-layer-input]').forEach((input) => {
      input.addEventListener('change', () => {
        const key = input.dataset.layerInput as keyof typeof engine.layers;
        engine.setLayers({ [key]: input.checked } as Partial<typeof engine.layers>);
        this.querySelectorAll(`[data-layer="${key}"]`).forEach((p) => p.classList.toggle('on', input.checked));
      });
    });

    this.unsub = engine.subscribe((e) => {
      if (e === 'ready' || e === 'colormap' || e === 'blocks' || e === 'layers') this.syncChrome();
    });
    this.syncChrome();
  }

  disconnectedCallback() {
    this.unsub?.();
    engine.mapCaptureProvider = null;
    this.stage?.destroy();
    this.stage = null;
  }

  private syncChrome() {
    this.querySelector('[data-role="count"]')!.textContent = String(engine.blocks.length);
    const bar = this.querySelector<HTMLElement>('[data-role="lg-bar"]');
    if (bar) bar.style.background = gradientCss(engine.stops);
    const [mn, mx] = stopRange(engine.stops);
    this.querySelector('[data-role="lg-min"]')!.textContent = mn.toFixed(0);
    this.querySelector('[data-role="lg-max"]')!.textContent = mx.toFixed(0);
    this.querySelectorAll<HTMLInputElement>('[data-layer-input]').forEach((input) => {
      const key = input.dataset.layerInput as keyof typeof engine.layers;
      input.checked = engine.layers[key];
      const pill = this.querySelector(`[data-layer="${key}"]`);
      pill?.classList.toggle('on', engine.layers[key]);
    });
  }
}

defineComponent('sat-map-view', SatMapView);
