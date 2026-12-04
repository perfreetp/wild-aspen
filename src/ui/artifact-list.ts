import { ARTIFACTS } from '../data/excavation';
import { angleDiff, store } from '../state/store';

/**
 * 左侧随葬品清单:按编号列出,点击落位/选中。
 * 每行显示层位、落位状态与方位角偏差提示。
 */
export class ArtifactList extends HTMLElement {
  private unsub?: () => void;

  connectedCallback() {
    this.className = 'artifact-list';
    this.unsub = store.subscribe(() => this.render());
    this.render();
  }

  disconnectedCallback() { this.unsub?.(); }

  private render() {
    const s = store.state;
    this.innerHTML = `<div class="panel-title">随葬品登记(${ARTIFACTS.length} 件)</div>`;
    const ul = document.createElement('ul');
    for (const r of ARTIFACTS) {
      const a = s.artifacts[r.id];
      const li = document.createElement('li');
      li.className = 'art-row'
        + (a.placed ? ' placed' : '')
        + (s.selectedId === r.id ? ' selected' : '');

      const azDev = a.placed ? angleDiff(a.azimuth, r.recordedAzimuth) : 0;
      const posDev = a.placed ? Math.hypot(a.x - r.recorded.x, a.z - r.recorded.z) : 0;
      const warn = a.placed && (Math.abs(azDev) > 0.5 || posDev > 0.02);

      li.innerHTML = `
        <span class="art-id">${r.shortId}</span>
        <span class="art-name">${r.name}<em class="layer">${r.layer}</em></span>
        <span class="art-flags">
          ${warn ? `<span class="flag warn" title="与发掘记录有偏差">偏</span>` : ''}
          ${a.placed ? '<span class="flag ok">在位</span>' : '<span class="flag todo">未落位</span>'}
        </span>`;
      li.title = r.note ?? `${r.id} ${r.name}`;
      li.addEventListener('click', () => {
        if (a.placed) store.select(s.selectedId === r.id ? null : r.id);
        else store.place(r.id);
      });

      if (a.placed) {
        const btns = document.createElement('span');
        btns.className = 'art-btns';
        const reset = document.createElement('button');
        reset.textContent = '复位';
        reset.title = '回到发掘记录坐标与方位角';
        reset.addEventListener('click', e => { e.stopPropagation(); store.resetArtifact(r.id); });
        const remove = document.createElement('button');
        remove.textContent = '收起';
        remove.addEventListener('click', e => { e.stopPropagation(); store.unplace(r.id); });
        btns.append(reset, remove);
        li.appendChild(btns);
      }
      ul.appendChild(li);
    }
    this.appendChild(ul);
  }
}

customElements.define('artifact-list', ArtifactList);
