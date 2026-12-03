// <sat-three-view> 功能6/7: 承载 CloudScene, 显示贴图贴合偏差统计、冷值高亮阈值、
// 视角复位与自动旋转; 选中云块时显示该块偏差并联动高亮。
import { engine } from '../core/engine';
import { defineComponent } from './common';
import { CloudScene } from '../three/cloud-scene';

class SatThreeView extends HTMLElement {
  private scene: CloudScene | null = null;
  private unsub: (() => void) | null = null;

  connectedCallback() {
    this.innerHTML = `
      <section class="card three-card" data-testid="three-card">
        <div class="card-head">
          <span class="title">6 · 伪彩贴图三维云体(按云块边界对齐)</span>
          <span class="spacer"></span>
          <span class="chip" data-role="gpu-chip"><span class="dot"></span>WebGL</span>
        </div>
        <div class="card-body three-body">
          <div class="three-host" data-role="host" data-testid="three-host"></div>
          <div class="three-readout" data-testid="fit-readout">
            <div class="fr-grid">
              <div><span>边界贴合 RMS</span><b data-role="fit-rms">—</b></div>
              <div><span>最大偏差</span><b data-role="fit-max">—</b></div>
              <div class="fr-sel"><span>选中云块</span><b data-role="fit-sel">未选择</b></div>
            </div>
          </div>
          <div class="three-controls-overlay">
            <div class="three-ctl-panel">
              <div class="field" style="margin:0 0 6px">
                <div class="field-label" style="margin-bottom:3px"><span>冷值高亮阈值</span><b data-role="cold-val">216 K</b></div>
                <input type="range" min="196" max="240" step="1" value="216" data-role="cold-th" style="width:172px" />
              </div>
              <div style="display:flex;gap:6px;justify-content:flex-end">
                <label class="switch" style="font-size:11px"><input type="checkbox" data-role="auto-rot" /><span class="track"></span>旋转</label>
                <button class="btn btn-sm" data-act="reset-view">⟳ 复位</button>
              </div>
            </div>
          </div>
          <div class="three-hint">左键拖动旋转 · 滚轮缩放 · 青色高亮随表面贴合</div>
        </div>
      </section>`;

    const host = this.querySelector<HTMLDivElement>('[data-role="host"]')!;
    requestAnimationFrame(() => {
      if (!this.isConnected) return;
      this.scene = new CloudScene(host);
      if (!this.scene.available) {
        this.querySelector<HTMLElement>('[data-role="gpu-chip"]')?.classList.add('warn');
        const dot = this.querySelector('.gpu-chip .dot') as HTMLElement | null;
        if (dot) dot.style.background = 'var(--warn)';
      }
    });

    this.querySelector<HTMLInputElement>('[data-role="cold-th"]')!.addEventListener('input', (e) => {
      const v = +(e.target as HTMLInputElement).value;
      this.querySelector('[data-role="cold-val"]')!.textContent = `${v} K`;
      engine.setColdThreshold(v);
    });
    this.querySelector<HTMLInputElement>('[data-role="auto-rot"]')!.addEventListener('change', (e) => {
      this.scene?.setAutoRotate((e.target as HTMLInputElement).checked);
    });
    this.querySelector('[data-act="reset-view"]')!.addEventListener('click', () => this.scene?.resetView());

    this.unsub = engine.subscribe((e) => {
      if (e === 'blocks' || e === 'select' || e === 'ready' || e === 'cold') this.syncReadout();
    });
    this.syncReadout();
  }

  disconnectedCallback() {
    this.unsub?.();
    this.scene?.dispose();
    this.scene = null;
  }

  private syncReadout() {
    const blocks = engine.blocks;
    if (blocks.length) {
      const rms = blocks.reduce((s, b) => s + b.fitRmsM * b.fitRmsM, 0) / blocks.length;
      const max = Math.max(...blocks.map((b) => b.fitMaxM));
      this.querySelector('[data-role="fit-rms"]')!.textContent = `${(Math.sqrt(rms) / 1000).toFixed(2)}km`;
      this.querySelector('[data-role="fit-max"]')!.textContent = `${(max / 1000).toFixed(2)}km`;
    } else {
      this.querySelector('[data-role="fit-rms"]')!.textContent = '—';
      this.querySelector('[data-role="fit-max"]')!.textContent = '—';
    }
    const sel = blocks.find((b) => b.id === engine.selectedId);
    const selEl = this.querySelector('[data-role="fit-sel"]');
    if (sel && selEl) selEl.textContent = `${sel.id} ${(sel.fitRmsM / 1000).toFixed(2)}km`;
  }
}

defineComponent('sat-three-view', SatThreeView);
