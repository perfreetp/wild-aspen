// <viewport3d>：中央 3D 视口，挂载 SceneController 与 HUD 覆盖层。
import { UiComponent, defineComponent } from './base';
import { SceneController } from '../three/SceneController';
import { engine } from '../core/engine';
import { SURVEY_PHOTOS } from '../core/surveyData';
import { photoThumbUrl } from '../core/photos';

class Viewport3d extends UiComponent {
  private controller: SceneController | null = null;
  private insetPhotoId: string | null = null;

  protected template(): string {
    return `
    <div class="vp-stage">
      <div class="three-mount"></div>
      <div class="label-layer"></div>

      <div class="hud hud-top-left">
        <div class="hud-badge" data-hud="view-badge">全景透视</div>
        <div class="hud-light" data-hud="light-badge"></div>
      </div>

      <div class="hud hud-top-right">
        <div class="compass-wrap">
          <div class="compass" title="指北针">
            <span class="compass-n">N</span>
            <div class="compass-needle" data-hud="compass">
              <svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 2 L17 20 L12 16 L7 20 Z" fill="#e5534b"/><path d="M12 2 L12 16 L7 20 Z" fill="#f3f1e7"/></svg>
            </div>
          </div>
          <div class="hud-dot-row"><span class="hud-dot loading" data-hud="manifold-dot"></span><span class="hud-manifold-text">manifold-3d</span></div>
        </div>
      </div>

      <div class="hud hud-bottom-left">
        <div class="hud-chip" data-hud="selection-chip" hidden></div>
        <div class="hud-hint">左键旋转 · 右键平移 · 滚轮缩放 · 拖拽黄色支撑点改位 · 点击植被查看</div>
      </div>

      <div class="hud hud-bottom-right vp-views">
        <button class="hud-btn" data-act="view-perspective">全景</button>
        <button class="hud-btn" data-act="view-top">俯视</button>
        <button class="hud-btn" data-act="view-photo">照片方位</button>
      </div>

      <figure class="photo-inset" data-photo-inset hidden>
        <img data-photo-inset-img alt="勘察照片方位对照" />
        <figcaption data-photo-inset-cap></figcaption>
      </figure>
    </div>`;
  }

  protected mount(): void {
    this.controller = new SceneController(this);
    this.onAction((act) => {
      if (act === 'view-perspective') engine.setView('perspective');
      if (act === 'view-top') engine.setView('top');
      if (act === 'view-photo') {
        const id = engine.state.photoViewId ?? engine.state.selectedPhotoId ?? 'PH-NE';
        engine.setView('photo', id);
      }
    });
  }

  protected update(): void {
    const st = engine.state;
    // 照片方位对照缩略图
    const inset = this.q<HTMLElement>('[data-photo-inset]');
    const img = this.q<HTMLImageElement>('[data-photo-inset-img]');
    const cap = this.q<HTMLElement>('[data-photo-inset-cap]');
    if (st.view === 'photo' && st.photoViewId) {
      const photo = SURVEY_PHOTOS.find((p) => p.id === st.photoViewId);
      if (photo) {
        inset.hidden = false;
        if (this.insetPhotoId !== photo.id) {
          this.insetPhotoId = photo.id;
          img.src = photoThumbUrl(photo);
        }
        cap.textContent = `${photo.id} · 方位 ${String(photo.bearing).padStart(3, '0')}° · ${photo.lighting.weather} ${photo.lighting.time}`;
      }
    } else {
      inset.hidden = true;
      this.insetPhotoId = null;
    }
    // 视角按钮激活态
    this.qa<HTMLButtonElement>('.vp-views [data-act]').forEach((b) => {
      const map: Record<string, string> = {
        'view-perspective': 'perspective',
        'view-top': 'top',
        'view-photo': 'photo',
      };
      b.classList.toggle('active', st.view === map[b.dataset.act!]);
    });
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.controller?.dispose();
    this.controller = null;
  }
}

defineComponent('viewport-3d', Viewport3d);
