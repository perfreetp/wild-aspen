import { SCREENS, store, type ScreenId } from '../state/store';
import { TombScene } from '../scene/tomb-scene';
import { TOMB } from '../data/excavation';
import './artifact-list';
import './panels';

const PANEL_TAG: Record<ScreenId, string> = {
  place: 'panel-place',
  orient: 'panel-orient',
  section: 'panel-section',
  plate: 'panel-plate',
};

export class TombApp extends HTMLElement {
  private unsub?: () => void;

  connectedCallback() {
    this.innerHTML = `
      <header class="topbar">
        <div class="brand">
          <h1>M1 墓室随葬品原位复原</h1>
          <span class="sub">全站仪基准:${TOMB.width}×${TOMB.length} m · 壁高 ${TOMB.wallHeight} m · 穹窿顶矢高 ${TOMB.vaultRise} m</span>
        </div>
        <nav class="steps"></nav>
        <span class="saved"></span>
      </header>
      <div class="main">
        <aside class="left"><artifact-list></artifact-list></aside>
        <div class="viewport">
          <canvas id="scene"></canvas>
          <div class="labels"></div>
          <div class="hint"></div>
        </div>
        <aside class="right"><div class="panel-host"></div></aside>
      </div>
      <footer class="statusbar"></footer>`;

    const canvas = this.querySelector<HTMLCanvasElement>('#scene')!;
    const labels = this.querySelector<HTMLElement>('.labels')!;
    new TombScene(canvas, labels);

    store.load();
    this.unsub = store.subscribe(() => this.render());
    this.render();
  }

  disconnectedCallback() { this.unsub?.(); }

  private render() {
    const s = store.state;

    const nav = this.querySelector('.steps')!;
    nav.innerHTML = '';
    for (const scr of SCREENS) {
      const b = document.createElement('button');
      b.textContent = scr.label;
      b.className = s.screen === scr.id ? 'active' : '';
      b.addEventListener('click', () => store.setScreen(scr.id));
      nav.appendChild(b);
    }

    const host = this.querySelector('.panel-host')!;
    const tag = PANEL_TAG[s.screen];
    if (host.firstElementChild?.tagName.toLowerCase() !== tag) {
      host.innerHTML = '';
      host.appendChild(document.createElement(tag));
    }

    this.querySelector('.hint')!.textContent = SCREENS.find(x => x.id === s.screen)!.hint;

    const sel = s.selectedId ? s.artifacts[s.selectedId] : null;
    this.querySelector('.statusbar')!.textContent = sel && s.selectedId
      ? `选中 ${s.selectedId} — X ${sel.x.toFixed(2)}  Y ${sel.y.toFixed(2)}  Z ${sel.z.toFixed(2)}  方位角 ${sel.azimuth.toFixed(1)}°`
      : '左键拖动空白处旋转视角 · 右键平移 · 滚轮缩放';

    this.querySelector('.saved')!.textContent = s.savedAt ? `已存 ${new Date(s.savedAt).toLocaleTimeString()}` : '';
  }
}

customElements.define('tomb-app', TombApp);
