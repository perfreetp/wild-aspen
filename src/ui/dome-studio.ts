/**
 * <dome-studio>：应用根 Web Component，组装左参数栏 / 中央 Pixi 舞台 / 右引导与检查栏，
 * 接线视图切换、导出（SVG 排布底图 / 当前视图 SVG / DXF / PNG）、Toast 与状态栏。
 */
import { store } from './store';
import './param-panel';
import './side-panels';
import '../render/pixi-stage'; // 副作用：注册 <pixi-stage> 自定义元素并打入 PixiJS
import type { PixiStage } from '../render/pixi-stage';
import { buildSceneFor, VIEW_TITLES } from '../core/scenes-index';
import { buildPlanScene } from '../core/scenes-plan';
import { sceneToSVG, sceneToDXF, downloadFile, fileBaseName } from '../core/export';
import { WALL_IDS } from '../core/geometry';
import type { ViewId, WallId } from '../core/types';

const VIEW_HINT: Record<ViewId, string> = {
  plan: '俯视图：一圈圈矩形环券砖 + 可拖动红色剖切红线 + 交圈徽标',
  section: '沿墓道方向 X–Z 剖面：截砖/灰缝随切口实时计算，切到东/西壁显示交圈对位',
  elevation: '墓道端正立面：南壁门洞 + 穹窿分层投影，确认错缝顺直',
  walls: '四壁独立排砖 + 四壁交圈展开条 + 当前墙交圈缝位详图',
};

export class DomeStudio extends HTMLElement {
  private unsub: (() => void) | null = null;
  private toastEl: HTMLElement | null = null;
  private statusEl: HTMLElement | null = null;
  private subEl: HTMLElement | null = null;
  private cutRange: HTMLInputElement | null = null;
  private cutVal: HTMLElement | null = null;
  private onExportEvent = (e: Event): void => {
    const kind = (e as CustomEvent<{ kind?: string }>).detail?.kind;
    if (kind === 'plan-svg') this.exportPlanSVG();
  };

  connectedCallback(): void {
    if (this.childElementCount > 0) return;
    this.innerHTML = this.template();
    this.cacheRefs();
    this.wire();
    this.unsub = store.subscribe(() => this.sync());
    document.addEventListener('dome-export', this.onExportEvent);
    this.sync();
  }

  disconnectedCallback(): void {
    this.unsub?.();
    document.removeEventListener('dome-export', this.onExportEvent);
  }

  private template(): string {
    return `
    <div class="app-shell">
      <header class="topbar">
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 48 48" width="34" height="34">
              <path d="M6 38 V30 H42 V38" fill="none" stroke="#f8f5ec" stroke-width="2.4" stroke-linecap="round"/>
              <path d="M8 30 A16 16 0 0 1 40 30" fill="none" stroke="#f59e0b" stroke-width="2.6" stroke-linecap="round"/>
              <path d="M14 30 A10 10 0 0 1 34 30" fill="none" stroke="#f8f5ec" stroke-width="1.6" stroke-dasharray="3 3"/>
              <line x1="24" y1="10" x2="24" y2="30" stroke="#f8f5ec" stroke-width="1.2" stroke-dasharray="2 3"/>
            </svg>
          </span>
          <div class="brand-text">
            <h1>穹窿顶券砖砌筑排布系统</h1>
            <p>全站仪曲率定半径 · 分层环砌排砖 · 错缝/灰缝走向计算 · 剖切拖动 · 交圈校核 · 线图底图导出</p>
          </div>
        </div>
        <div class="top-actions">
          <button class="btn btn-ghost" data-export="svg-current" title="导出当前视图的 SVG 矢量线图">当前视图 SVG</button>
          <button class="btn btn-ghost" data-export="dxf" title="导出 DXF（CAD 可打开的 LINE/TEXT）">导出 DXF</button>
          <button class="btn btn-ghost" data-export="png" title="抓取 Pixi 画布为 PNG">导出 PNG</button>
          <button class="btn btn-primary" data-export="plan-svg">⤓ 导出排布图底图 SVG</button>
        </div>
      </header>

      <div class="workspace">
        <aside class="col col-left"><param-panel></param-panel></aside>

        <main class="col col-center">
          <div class="view-bar">
            <div class="view-tabs" role="tablist">
              <button class="view-tab" data-view="plan">① 平面排布图</button>
              <button class="view-tab" data-view="section">② 剖切图</button>
              <button class="view-tab" data-view="elevation">③ 正立面</button>
              <button class="view-tab" data-view="walls">④ 四壁砌法</button>
            </div>
            <div class="wall-switch" id="wall-switch">
              ${WALL_IDS.map((w) => `<button class="wall-tab" data-wall="${w.id}">${w.name.replace('（墓道端）', '')}</button>`).join('')}
            </div>
            <div class="view-bar-right">
              <span class="view-sub" id="view-sub"></span>
              <button class="btn btn-ghost btn-sm" data-act="fit" title="复位缩放与平移">⤢ 复位视图</button>
            </div>
          </div>

          <div class="stage-wrap">
            <pixi-stage></pixi-stage>
            <div class="cut-float" id="cut-float">
              <span class="cut-float-label">切口 y</span>
              <span class="cut-float-end">西</span>
              <input type="range" id="cut-float-range" class="slider" min="-1.8" max="1.8" step="0.01" value="0" aria-label="剖切位置" />
              <span class="cut-float-end">东</span>
              <span class="cut-float-val" id="cut-float-val">0.00 m</span>
            </div>
            <div class="toast-stack" id="toast-stack" aria-live="polite"></div>
          </div>

          <footer class="statusbar" id="statusbar"></footer>
        </main>

        <aside class="col col-right">
          <scenario-guide></scenario-guide>
          <inspector-panel></inspector-panel>
          <legend-panel></legend-panel>
        </aside>
      </div>
    </div>`;
  }

  private cacheRefs(): void {
    this.toastEl = this.querySelector('#toast-stack');
    this.statusEl = this.querySelector('#statusbar');
    this.subEl = this.querySelector('#view-sub');
    this.cutRange = this.querySelector<HTMLInputElement>('#cut-float-range');
    this.cutVal = this.querySelector<HTMLElement>('#cut-float-val');
  }

  private wire(): void {
    this.querySelectorAll<HTMLButtonElement>('.view-tab').forEach((btn) => {
      btn.addEventListener('click', () => store.setView(btn.dataset.view as ViewId));
    });
    this.querySelectorAll<HTMLButtonElement>('.wall-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        store.patchParams({ activeWall: btn.dataset.wall as WallId });
        store.setView('walls');
      });
    });
    this.querySelector('[data-act="fit"]')!.addEventListener('click', () => store.requestFit());
    this.querySelectorAll<HTMLButtonElement>('[data-export]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.export;
        if (kind === 'plan-svg') this.exportPlanSVG();
        else if (kind === 'svg-current') this.exportCurrentSVG();
        else if (kind === 'dxf') this.exportDXF();
        else if (kind === 'png') this.exportPNG();
      });
    });
    this.cutRange?.addEventListener('input', () => {
      store.patchParams({ cutY: parseFloat(this.cutRange!.value) });
    });
  }

  private sync(): void {
    const s = store.state;
    const m = store.model;
    this.querySelectorAll<HTMLButtonElement>('.view-tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === s.view);
    });
    this.querySelectorAll<HTMLButtonElement>('.wall-tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.wall === s.params.activeWall);
    });
    const wallSwitch = this.querySelector<HTMLElement>('#wall-switch');
    if (wallSwitch) wallSwitch.style.display = s.view === 'walls' ? 'flex' : 'none';
    if (this.subEl) this.subEl.textContent = VIEW_HINT[s.view];
    // 浮动切口滑块
    const float = this.querySelector<HTMLElement>('#cut-float');
    if (float) float.classList.toggle('hidden', s.view !== 'plan' && s.view !== 'section');
    if (this.cutRange) {
      const lim = s.params.chamberWidth / 2;
      this.cutRange.min = (-lim).toFixed(2);
      this.cutRange.max = lim.toFixed(2);
      if (document.activeElement !== this.cutRange) this.cutRange.value = String(s.params.cutY);
    }
    if (this.cutVal) {
      const jE = m.junctions.east;
      this.cutVal.textContent = `${s.params.cutY >= 0 ? '+' : ''}${s.params.cutY.toFixed(2)} m${m.section.atEastWall ? ' · 东壁交圈' : m.section.atWestWall ? ' · 西壁交圈' : ''}`;
      this.cutVal.className = 'cut-float-val' + (jE.aligned ? ' ok' : ' bad');
    }
    // Toast
    if (this.toastEl) {
      this.toastEl.innerHTML = s.toasts
        .map(
          (t) => `<div class="toast toast-${t.tone}" data-id="${t.id}">
            <span class="toast-dot"></span><span class="toast-text">${t.text}</span>
            <button class="toast-close" data-toast="${t.id}" aria-label="关闭">×</button></div>`,
        )
        .join('');
      this.toastEl.querySelectorAll<HTMLButtonElement>('[data-toast]').forEach((b) => {
        b.addEventListener('click', () => store.dismissToast(Number(b.dataset.toast)));
      });
    }
    // 状态栏
    if (this.statusEl) {
      const jE = m.junctions.east;
      const jW = m.junctions.west;
      this.statusEl.innerHTML = `
        <span class="chip"><b>${m.stats.layerCount}</b> 层</span>
        <span class="chip">穹窿砖 <b>${m.stats.domeBrickCount}</b></span>
        <span class="chip">四壁砖 <b>${m.stats.wallBrickCount}</b></span>
        <span class="chip">灰缝总长约 <b>${m.stats.mortarTotalLengthM.toFixed(0)}</b> m</span>
        <span class="chip">切口 y=<b>${s.params.cutY.toFixed(2)}</b> m</span>
        <span class="chip chip-junc ${jE.aligned ? 'ok' : 'bad'}">东壁交圈 Δ${jE.maxDeviationMm}mm ${jE.aligned ? '✓' : '✗'}</span>
        <span class="chip chip-junc ${jW.aligned ? 'ok' : 'bad'}">西壁交圈 Δ${jW.maxDeviationMm}mm ${jW.aligned ? '✓' : '✗'}</span>
        <span class="chip chip-spacer"></span>
        <span class="chip chip-view">${VIEW_TITLES[s.view]} · 原生 TS + Web Components + PixiJS</span>`;
    }
  }

  private exportPlanSVG(): void {
    const model = store.model;
    const scene = buildPlanScene(model, store.state.selectedId);
    const svg = sceneToSVG(scene, model, true);
    downloadFile(`${fileBaseName(model, '平面排布图')}.svg`, svg, 'image/svg+xml');
    store.markExported();
    store.toast('已导出平面排布图 SVG 线图底图（砖缝/编号/尺寸/交圈/图签齐全）', 'ok', 5200);
  }

  private exportCurrentSVG(): void {
    const model = store.model;
    const view = store.state.view;
    const scene = buildSceneFor(view, model, store.state.selectedId);
    const svg = sceneToSVG(scene, model, true);
    downloadFile(`${fileBaseName(model, VIEW_TITLES[view])}.svg`, svg, 'image/svg+xml');
    store.markExported();
    store.toast(`已导出「${VIEW_TITLES[view]}」SVG 线图`, 'ok');
  }

  private exportDXF(): void {
    const model = store.model;
    const view = store.state.view;
    const scene = buildSceneFor(view, model, store.state.selectedId);
    const dxf = sceneToDXF(scene);
    downloadFile(`${fileBaseName(model, VIEW_TITLES[view])}.dxf`, dxf, 'application/dxf');
    store.markExported();
    store.toast(`已导出「${VIEW_TITLES[view]}」DXF（CAD LINE/TEXT 实体）`, 'ok', 5200);
  }

  private async exportPNG(): Promise<void> {
    const stage = this.querySelector<PixiStage>('pixi-stage');
    if (!stage) return;
    const model = store.model;
    await stage.exportPNG(`${fileBaseName(model, VIEW_TITLES[store.state.view])}.png`);
  }
}

customElements.define('dome-studio', DomeStudio);
