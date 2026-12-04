// <catalog-panel>：厂家产品目录，选款后图案/遮光率带入场景
import { UiComponent, defineComponent } from './base';
import { engine } from '../core/engine';
import { PRODUCT_CATALOG } from '../core/surveyData';
import { renderProductThumb } from '../core/pattern';

class CatalogPanel extends UiComponent {
  private thumbs = new Set<string>();

  protected template(): string {
    const cards = PRODUCT_CATALOG.map(
      (p) => `
      <article class="product-card" data-product="${p.id}">
        <button class="product-select" data-act="select-product" data-id="${p.id}" type="button">
          <span class="product-thumb"><img data-product-thumb="${p.id}" alt="${p.model}"/></span>
          <span class="product-body">
            <span class="product-brand">${p.brand}</span>
            <span class="product-name">${p.model} · ${p.name}</span>
            <span class="product-tags">
              <em>遮光 ${(p.shadeRate * 100).toFixed(0)}%</em>
              <em>${p.patternKind}</em>
              <em>${p.panelW}×${p.panelH}m</em>
              <em>拼缝 ${p.seamPitch}m</em>
              <em>${p.massGsm}g/m²</em>
            </span>
            <span class="product-spec">${p.spec}</span>
          </span>
          <span class="product-check" data-product-check="${p.id}">✓ 已选</span>
        </button>
      </article>`,
    ).join('');
    return `
    <div class="panel-scroll">
      <div class="panel-head">
        <h2>② 厂家产品目录选型</h2>
        <p>选定一款网面进入场景：迷彩图案随纹理带入，遮光率参与多层遮光与补缝计算。</p>
      </div>
      <div class="product-list">${cards}</div>
      <div class="card-block tip-block">
        <div class="block-title">选型提示</div>
        <p class="block-note">本阵地以冷绿—橄榄绿植被为主、存在 2.4–2.7m 灌木顶高差；HD-LD85 林地数码在配色与斑块尺度上最匹配，HD-HM70 荒漠配色色差大不建议。</p>
      </div>
    </div>`;
  }

  protected mount(): void {
    this.onAction((act, el) => {
      if (act === 'select-product') engine.setProduct(el.dataset.id!);
    });
  }

  protected update(): void {
    const id = engine.state.productId;
    for (const p of PRODUCT_CATALOG) {
      const img = this.q<HTMLImageElement>(`[data-product-thumb="${p.id}"]`);
      if (img && !this.thumbs.has(p.id)) {
        this.thumbs.add(p.id);
        try {
          img.src = renderProductThumb(p, 140);
        } catch (err) {
          console.warn('产品缩略图失败', p.id, err);
        }
      }
      const card = this.q<HTMLElement>(`[data-product="${p.id}"]`);
      card?.classList.toggle('selected', id === p.id);
      const check = this.q<HTMLElement>(`[data-product-check="${p.id}"]`);
      if (check) check.style.visibility = id === p.id ? 'visible' : 'hidden';
    }
  }
}

defineComponent('catalog-panel', CatalogPanel);
