// <rig-panel>：架设参数（高度/倾角/方向）、显示开关、支撑点坐标编辑与南移、视角切换
import { UiComponent, defineComponent } from './base';
import { engine } from '../core/engine';
import { tiltOffset } from '../core/netModel';
import { RELOCATION } from '../core/surveyData';

class RigPanel extends UiComponent {
  protected template(): string {
    const rows = engine.state.supports
      .map((s) => {
        const roleShort = s.label.replace(/^[^ ]+ /, '');
        return `
        <tr class="sup-row" data-sup-row="${s.id}">
          <td><button class="sup-id-btn" data-act="pick-support" data-id="${s.id}" type="button">${s.id}</button></td>
          <td>
            <div class="coord-inputs">
              <label>E<input type="number" step="0.1" min="-11" max="11" data-change="coord-e" data-id="${s.id}" value="${s.e.toFixed(2)}"/></label>
              <label>N<input type="number" step="0.1" min="-11" max="11" data-change="coord-n" data-id="${s.id}" value="${s.n.toFixed(2)}"/></label>
            </div>
          </td>
          <td class="num" data-sup-h="${s.id}">2.50</td>
          <td class="sup-role">${roleShort}${s.id === RELOCATION.supportId ? ' <span class="tag-red">南移点</span>' : ''}</td>
        </tr>`;
      })
      .join('');

    const flagBtn = (flag: string, label: string) =>
      `<button class="toggle-chip" data-act="toggle-flag" data-flag="${flag}" type="button">${label}</button>`;

    return `
    <div class="panel-scroll">
      <div class="panel-head">
        <h2>③ 网面架设参数</h2>
        <p>拖高度、调倾角；支撑点可在 3D 中直接拖拽，也可在此输入坐标。</p>
      </div>

      <section class="card-block">
        <div class="slider-row">
          <div class="slider-label"><span>架设高度 H（杆顶离地）</span><b data-readout="rng-height">2.50 m</b></div>
          <input class="rng rng-height" type="range" min="1.4" max="4.2" step="0.05" value="2.5" data-input="height" aria-label="架设高度"/>
          <div class="slider-scale"><span>1.4</span><span>2.5（剧情值）</span><span>4.2 m</span></div>
          <div class="quick-row">
            <button class="btn btn-mini" data-act="quick-height" data-v="2.0" type="button">2.0m</button>
            <button class="btn btn-mini" data-act="quick-height" data-v="2.5" type="button">2.5m</button>
            <button class="btn btn-mini" data-act="quick-height" data-v="3.0" type="button">3.0m</button>
          </div>
        </div>
        <div class="slider-row">
          <div class="slider-label"><span>网面倾斜角</span><b data-readout="rng-tilt">0.0°</b></div>
          <input class="rng rng-tilt" type="range" min="0" max="12" step="0.5" value="0" data-input="tilt" aria-label="倾斜角"/>
        </div>
        <div class="slider-row">
          <div class="slider-label"><span>倾斜方向（下坡方位，0=正北顺时针）</span><b data-readout="rng-dir">180°</b></div>
          <input class="rng rng-dir" type="range" min="0" max="360" step="5" value="180" data-input="tilt-dir" aria-label="倾斜方向"/>
        </div>
      </section>

      <section class="card-block">
        <div class="block-title">视角</div>
        <div class="btn-row">
          <button class="btn btn-ghost btn-sm" data-act="view-perspective" type="button">全景透视</button>
          <button class="btn btn-ghost btn-sm" data-act="view-top" type="button">俯视布置</button>
          <button class="btn btn-ghost btn-sm" data-act="view-photo" type="button">照片方位</button>
        </div>
        <div class="block-title" style="margin-top:12px">场景显示</div>
        <div class="toggle-row">
          ${flagBtn('showVegetation', '植被色块')}
          ${flagBtn('showLabels', '标注/机位')}
          ${flagBtn('showAnalysis', '接触/褶线')}
          ${flagBtn('showTerrainGrid', '测量网格')}
          ${flagBtn('showHeatmap', '透空热力')}
        </div>
      </section>

      <section class="card-block">
        <div class="block-title">支撑点布置（6 点）
          <button class="btn btn-warn btn-sm" data-act="relocate" type="button" data-relocate-btn>⚠ P-NE 南移 0.60m（剧情修正）</button>
        </div>
        <table class="sup-table">
          <thead><tr><th>编号</th><th>E / N (m)</th><th>杆高</th><th>角色</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <p class="block-note" data-relocate-note>当前 P-NE 位于 E3.50 / N3.00；2.5m 架高时东北 S04 灌丛顶（2.62m）顶褶，执行南移后至 N2.40。</p>
      </section>
    </div>`;
  }

  protected mount(): void {
    this.onAction((act, el) => {
      const st = engine.state;
      if (act === 'height') engine.setHeight(Number((el as HTMLInputElement).value));
      if (act === 'tilt') engine.setTilt(Number((el as HTMLInputElement).value));
      if (act === 'tilt-dir') engine.setTiltDir(Number((el as HTMLInputElement).value));
      if (act === 'quick-height') engine.setHeight(Number(el.dataset.v));
      if (act === 'toggle-flag') engine.toggleFlag(el.dataset.flag as 'showVegetation');
      if (act === 'pick-support') engine.selectSupport(el.dataset.id ?? null);
      if (act === 'relocate') engine.applyRelocation();
      if (act === 'view-perspective') engine.setView('perspective');
      if (act === 'view-top') engine.setView('top');
      if (act === 'view-photo') engine.setView('photo', st.photoViewId ?? 'PH-NE');
    });
    this.addEventListener('change', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLInputElement>('[data-change]');
      if (!el) return;
      const id = el.dataset.id!;
      if (el.dataset.change === 'coord-e') engine.setSupportCoord(id, 'e', Number(el.value));
      if (el.dataset.change === 'coord-n') engine.setSupportCoord(id, 'n', Number(el.value));
    });
  }

  protected update(): void {
    const st = engine.state;
    this.syncRange('.rng-height', st.heightM, 2);
    this.syncRange('.rng-tilt', st.tiltDeg, 1);
    this.syncRange('.rng-dir', st.tiltDirDeg, 0);

    // 开关态
    const flagMap: Record<string, boolean> = {
      showVegetation: st.showVegetation,
      showLabels: st.showLabels,
      showAnalysis: st.showAnalysis,
      showTerrainGrid: st.showTerrainGrid,
      showHeatmap: st.showHeatmap,
    };
    this.qa<HTMLElement>('.toggle-chip').forEach((b) => {
      b.classList.toggle('active', !!flagMap[b.dataset.flag!]);
    });

    // 支撑点表同步
    for (const s of st.supports) {
      const eIn = this.q<HTMLInputElement>(`input[data-change="coord-e"][data-id="${s.id}"]`);
      const nIn = this.q<HTMLInputElement>(`input[data-change="coord-n"][data-id="${s.id}"]`);
      if (eIn && document.activeElement !== eIn) eIn.value = s.e.toFixed(2);
      if (nIn && document.activeElement !== nIn) nIn.value = s.n.toFixed(2);
      const hCell = this.q<HTMLElement>(`[data-sup-h="${s.id}"]`);
      if (hCell) {
        const poleH = st.heightM + tiltOffset(s.e, s.n, st.tiltDeg, st.tiltDirDeg);
        hCell.textContent = poleH.toFixed(2);
      }
      this.q<HTMLElement>(`[data-sup-row="${s.id}"]`)?.classList.toggle('selected', st.selectedSupportId === s.id);
    }

    // 南移按钮态
    const btn = this.q<HTMLButtonElement>('[data-relocate-btn]');
    if (btn) {
      btn.disabled = st.relocated;
      btn.textContent = st.relocated ? '✓ P-NE 已南移 0.60m（E3.50 / N2.40）' : '⚠ P-NE 南移 0.60m（剧情修正）';
      btn.classList.toggle('done', st.relocated);
    }
    const note = this.q<HTMLElement>('[data-relocate-note]');
    if (note) {
      const ne = st.supports.find((s) => s.id === 'P-NE');
      note.textContent = st.relocated && ne
        ? `P-NE 已就位 E${ne.e.toFixed(2)} / N${ne.n.toFixed(2)}：S04 冠顶让出局外，顶褶消除，网缘压实灌丛南侧。`
        : '当前 P-NE 位于 E3.50 / N3.00；2.5m 架高时东北 S04 灌丛顶（2.62m）顶褶，执行南移后至 N2.40。';
    }
  }
}

defineComponent('rig-panel', RigPanel);
