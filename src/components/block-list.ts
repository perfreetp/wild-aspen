// <sat-block-list> 功能4: 阈值+纹理分块参数, 分块编号/云顶亮温极值/面积/贴合偏差列表,
// 点击行与地图轮廓、三维描边、切面高亮联动(engine.selectBlock 广播)。
import { engine } from '../core/engine';
import { defineComponent } from './common';

class SatBlockList extends HTMLElement {
  private unsub: (() => void) | null = null;

  connectedCallback() {
    this.innerHTML = `
      <section class="card" data-testid="block-list" style="flex:1">
        <div class="card-head">
          <span class="title">4 · 云体分块与编号</span>
          <span class="spacer"></span>
          <span class="chip" data-role="count-chip"><span class="dot"></span><span data-role="count">0</span> 块</span>
        </div>
        <div class="card-body block-list-body">
          <div class="seg-params">
            <div class="field">
              <div class="field-label"><span>亮温阈值(圈云顶)</span><b data-role="bt-th-val">246 K</b></div>
              <input type="range" min="222" max="272" step="1" value="246" data-role="bt-th" />
            </div>
            <div class="field">
              <div class="field-label"><span>纹理特征阈值</span><b data-role="tex-th-val">0.30</b></div>
              <input type="range" min="0.05" max="0.8" step="0.01" value="0.3" data-role="tex-th" />
            </div>
            <div class="field" style="margin-bottom:0">
              <div class="field-label"><span>最小分块面积</span><b data-role="min-area-val">120 px</b></div>
              <input type="range" min="40" max="500" step="10" value="120" data-role="min-area" />
            </div>
          </div>
          <div class="block-toolbar">
            <span style="font-size:11px;color:var(--faint)">按北→南阅读顺序编号, 点击联动高亮</span>
            <span class="spacer" style="flex:1"></span>
            <button class="btn btn-sm btn-ghost" data-act="clear">取消选中</button>
          </div>
          <div class="block-rows" data-role="rows"></div>
        </div>
      </section>`;

    const bt = this.querySelector<HTMLInputElement>('[data-role="bt-th"]')!;
    const tex = this.querySelector<HTMLInputElement>('[data-role="tex-th"]')!;
    const area = this.querySelector<HTMLInputElement>('[data-role="min-area"]')!;
    bt.addEventListener('input', () => {
      this.querySelector('[data-role="bt-th-val"]')!.textContent = `${bt.value} K`;
      engine.setSegmentParams({ btTh: +bt.value });
    });
    tex.addEventListener('input', () => {
      this.querySelector('[data-role="tex-th-val"]')!.textContent = (+tex.value).toFixed(2);
      engine.setSegmentParams({ texTh: +tex.value });
    });
    area.addEventListener('input', () => {
      this.querySelector('[data-role="min-area-val"]')!.textContent = `${area.value} px`;
      engine.setSegmentParams({ minArea: +area.value });
    });
    this.querySelector('[data-act="clear"]')!.addEventListener('click', () => engine.selectBlock(null));

    this.unsub = engine.subscribe((e) => {
      if (e === 'blocks' || e === 'select' || e === 'ready') this.renderRows();
      if (e === 'ready') {
        bt.value = String(engine.segmentParams.btTh);
        tex.value = String(engine.segmentParams.texTh);
        area.value = String(engine.segmentParams.minArea);
      }
    });
    this.renderRows();
  }

  disconnectedCallback() { this.unsub?.(); }

  private renderRows() {
    const host = this.querySelector<HTMLElement>('[data-role="rows"]')!;
    this.querySelector('[data-role="count"]')!.textContent = String(engine.blocks.length);
    if (!engine.blocks.length) {
      host.innerHTML = `<div class="block-empty">当前阈值下未圈出云块, 试着调高亮温阈值或降低纹理阈值</div>`;
      return;
    }
    const sel = engine.selectedId;
    host.innerHTML = engine.blocks.map((b) => `
      <button class="block-row${b.id === sel ? ' active' : ''}" data-id="${b.id}" data-testid="block-row-${b.id}">
        <span class="swatch" style="background:${b.color};color:${b.color}"></span>
        <span class="bid" style="color:${b.color}">${b.id}</span>
        <span class="bmeta">云顶极值 <b>${b.minBt.toFixed(1)} K</b> (${(b.minBt - 273.15).toFixed(1)}℃)<br/>面积 ${(b.areaKm2 / 1000).toFixed(1)}×10³km² · 纹理峰 ${b.maxTex.toFixed(2)}</span>
        <span class="bfit">贴合<br/>${(b.fitRmsM / 1000).toFixed(2)}km</span>
      </button>`).join('');
    host.querySelectorAll<HTMLButtonElement>('.block-row').forEach((row) => {
      row.addEventListener('click', () => {
        const id = row.dataset.id!;
        engine.selectBlock(engine.selectedId === id ? null : id);
      });
    });
  }
}

defineComponent('sat-block-list', SatBlockList);
