// <photo-viewer>：勘察照片大图查看器，叠加与 3D 投影一致的标注点，
// 可一键切换到同一拍摄方位的 3D 核对视角。
import { UiComponent, defineComponent } from './base';
import { engine } from '../core/engine';
import { SURVEY_PHOTOS } from '../core/surveyData';
import { photoThumbUrl } from '../core/photos';
import type { SurveyPhoto } from '../core/types';

class PhotoViewer extends UiComponent {
  private currentId: string | null = null;

  protected template(): string {
    return `
    <div class="modal-backdrop" data-act="close-photo">
      <div class="photo-modal" role="dialog" aria-modal="true">
        <header class="pm-head">
          <div>
            <h3 data-pv-title></h3>
            <p data-pv-sub></p>
          </div>
          <button class="btn btn-ghost btn-sm" data-act="close-photo" type="button">✕ 关闭</button>
        </header>
        <div class="pm-body">
          <div class="photo-stage">
            <div class="photo-frame">
              <img data-pv-img alt="现地勘察照片" />
              <div class="pv-marker-layer" data-pv-markers></div>
            </div>
          </div>
          <aside class="pm-meta" data-pv-meta></aside>
        </div>
        <footer class="pm-foot">
          <button class="btn btn-primary" data-act="pv-to3d" type="button">🎯 以此方位进入 3D 核对</button>
          <button class="btn btn-ghost" data-act="pv-light" type="button">☀ 用此照片光照驱动场景</button>
          <button class="btn btn-ghost" data-act="pv-markers" type="button" data-pv-marker-btn>显示全部标注</button>
          <span class="pm-hint">标注点由勘察数据按同一相机投影生成，与 3D 场景地物一一对应</span>
        </footer>
      </div>
    </div>`;
  }

  protected mount(): void {
    this.onAction((act) => {
      const id = engine.state.selectedPhotoId;
      if (act === 'close-photo') engine.openPhoto(null);
      if (act === 'pv-to3d' && id) {
        engine.setView('photo', id);
        engine.openPhoto(null);
      }
      if (act === 'pv-light' && id) {
        engine.patch({ lightingPhotoId: id });
        engine.toast(`场景光照已同步为 ${id} 的拍摄光照条件`);
      }
      if (act === 'pv-markers') engine.toggleFlag('showPhotoMarkers');
    });
    // Esc 关闭
    document.addEventListener('keydown', this.onKey);
  }

  private onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && engine.state.selectedPhotoId) engine.openPhoto(null);
  };

  disconnectedCallback(): void {
    super.disconnectedCallback();
    document.removeEventListener('keydown', this.onKey);
  }

  private renderPhoto(photo: SurveyPhoto): void {
    const img = this.q<HTMLImageElement>('[data-pv-img]');
    if (img && img.getAttribute('src') !== photo.id) {
      img.src = photoThumbUrl(photo);
      img.dataset.photoId = photo.id;
    }
    this.q<HTMLElement>('[data-pv-title]').textContent = photo.title;
    this.q<HTMLElement>('[data-pv-sub]').textContent =
      `拍摄方位 ${String(photo.bearing).padStart(3, '0')}° ｜ 机位 (E${photo.camE}, N${photo.camN}) ｜ 相机离地 ${photo.camHeightAGL}m ｜ 水平视场 ${photo.fov}°`;
    const l = photo.lighting;
    this.q<HTMLElement>('[data-pv-meta]').innerHTML = `
      <div class="meta-block"><h4>光照条件</h4>
        <dl>
          <dt>天气</dt><dd>${l.weather}</dd>
          <dt>时刻</dt><dd>${l.time}</dd>
          <dt>太阳方位</dt><dd>${l.sunAz}°</dd>
          <dt>太阳高度</dt><dd>${l.sunEl}°</dd>
          <dt>照度</dt><dd>${l.illuminance}</dd>
        </dl>
      </div>
      <div class="meta-block"><h4>勘察判读</h4><p>${photo.summary}</p></div>
      <div class="meta-block"><h4>重点核对地物</h4>
        <ul>${photo.focusIds.map((id) => `<li>${id}</li>`).join('')}</ul>
      </div>`;

    const showAll = engine.state.showPhotoMarkers;
    const layer = this.q<HTMLElement>('[data-pv-markers]');
    const labelShift: Record<string, string> = { S04: 'translateY(-15px)', T02: 'translateY(13px)', S10: 'translateY(28px)' };
    const markers = photo.markers.filter((m) => {
      if (showAll) return true;
      if (m.kind === 'reticle') return true;
      return !!m.refId && photo.focusIds.includes(m.refId) && m.id.endsWith('-top');
    });
    layer.innerHTML = markers
      .map((m) => {
        const cls = m.kind === 'reticle' ? 'pv-marker reticle' : `pv-marker ${m.refId === 'S04' ? 'key' : ''}`;
        const shift = m.refId && labelShift[m.refId] && m.id.endsWith('-top') ? ` style="--lbl-shift:${labelShift[m.refId]}"` : '';
        return `<span class="${cls}" style="left:${(m.x * 100).toFixed(2)}%;top:${(m.y * 100).toFixed(2)}%">
          <i></i><label${shift}>${escapeHtml(m.label)}</label></span>`;
      })
      .join('');
    const btn = this.q<HTMLButtonElement>('[data-pv-marker-btn]');
    btn.textContent = showAll ? '只看重点标注' : '显示全部标注';
    btn.classList.toggle('active', showAll);
  }

  protected update(): void {
    const id = engine.state.selectedPhotoId;
    this.hidden = !id;
    if (!id) {
      this.currentId = null;
      return;
    }
    const photo = SURVEY_PHOTOS.find((p) => p.id === id);
    if (!photo) return;
    this.renderPhoto(photo);
    this.currentId = id;
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

defineComponent('photo-viewer', PhotoViewer);
