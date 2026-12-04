// <survey-panel>：现地勘察资料 —— 勘察照片（方位/机高/光照）、地形测量、植被清单
import { UiComponent, defineComponent } from './base';
import { engine } from '../core/engine';
import { SURVEY_PHOTOS, VEGETATION, VEG_CLASS_STYLE, TERRAIN_SURVEY_SUMMARY, TERRAIN_CONTROL_POINTS } from '../core/surveyData';
import { photoThumbUrl } from '../core/photos';

class SurveyPanel extends UiComponent {
  private thumbsSet = new Set<string>();

  protected template(): string {
    const photoCards = SURVEY_PHOTOS.map(
      (p) => `
      <button class="photo-card" data-act="open-photo" data-id="${p.id}" type="button">
        <span class="photo-thumb"><img data-thumb="${p.id}" alt="${p.title}" loading="lazy"/></span>
        <span class="photo-info">
          <span class="photo-title">${p.title}</span>
          <span class="photo-meta">方位 <b>${String(p.bearing).padStart(3, '0')}°</b> · 机高 ${p.camHeightAGL}m</span>
          <span class="photo-meta">${p.lighting.weather} ${p.lighting.time} · 太阳 ${p.lighting.sunAz}°/${p.lighting.sunEl}°</span>
        </span>
      </button>`,
    ).join('');

    const vegRows = VEGETATION.map((v) => {
      const st = VEG_CLASS_STYLE[v.cls];
      return `
      <button class="veg-row" data-act="select-veg" data-id="${v.id}" type="button">
        <span class="veg-dot" style="background:${st.color}"></span>
        <span class="veg-main">
          <span class="veg-name">${v.id} · ${v.name}</span>
          <span class="veg-sub">${st.label} ｜ 冠幅 ${v.radius.toFixed(2)}m ｜ 高 ${v.height.toFixed(2)}m</span>
        </span>
        <span class="veg-arrow">›</span>
      </button>`;
    }).join('');

    return `
    <div class="panel-scroll">
      <div class="panel-head">
        <h2>① 现地勘察复原</h2>
        <p>照片带拍摄方位 / 机位高度 / 光照条件；地形照 RTK 测量数据；植被以色块分类立景。</p>
      </div>

      <section class="card-block">
        <div class="block-title">勘察照片（${SURVEY_PHOTOS.length} 张）<span class="block-hint">点击查看并可进入同方位 3D 核对</span></div>
        <div class="photo-grid">${photoCards}</div>
      </section>

      <section class="card-block">
        <div class="block-title">地形测量成果</div>
        <div class="terrain-grid">
          <div><span>控制点</span><b>${TERRAIN_CONTROL_POINTS.length} 个</b></div>
          <div><span>主坡向</span><b>${TERRAIN_SURVEY_SUMMARY.aspectAz}°（西南）</b></div>
          <div><span>平均坡度</span><b>${TERRAIN_SURVEY_SUMMARY.gradePercent}%（${TERRAIN_SURVEY_SUMMARY.slopeDeg}°）</b></div>
          <div><span>最大高差</span><b>${TERRAIN_SURVEY_SUMMARY.maxReliefM} m</b></div>
        </div>
        <p class="block-note">${TERRAIN_SURVEY_SUMMARY.note}</p>
      </section>

      <section class="card-block">
        <div class="block-title">背景植被清单（${VEGETATION.length} 个对象）<span class="block-hint">点击在 3D 中高亮</span></div>
        <div class="veg-list">${vegRows}</div>
      </section>
    </div>`;
  }

  protected mount(): void {
    this.onAction((act, el) => {
      if (act === 'open-photo') {
        engine.openPhoto(el.dataset.id ?? null);
      }
      if (act === 'select-veg') {
        const id = el.dataset.id ?? null;
        engine.selectVeg(engine.state.selectedVegId === id ? null : id);
      }
    });
  }

  protected update(): void {
    const st = engine.state;
    for (const p of SURVEY_PHOTOS) {
      const img = this.q<HTMLImageElement>(`[data-thumb="${p.id}"]`);
      if (img && !this.thumbsSet.has(p.id)) {
        this.thumbsSet.add(p.id);
        try {
          img.src = photoThumbUrl(p);
        } catch (err) {
          console.warn('照片缩略图生成失败', p.id, err);
        }
      }
      const card = this.q<HTMLElement>(`.photo-card[data-id="${p.id}"]`);
      card?.classList.toggle('active', st.selectedPhotoId === p.id);
    }
    for (const v of VEGETATION) {
      const row = this.q<HTMLElement>(`.veg-row[data-id="${v.id}"]`);
      row?.classList.toggle('selected', st.selectedVegId === v.id);
    }
  }
}

defineComponent('survey-panel', SurveyPanel);
