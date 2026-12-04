import type { AppStore } from '../store';
import type { BaseView } from '../views/BaseView';

/** 视图构造器类型 */
export type ViewCtor = new (host: HTMLElement, store: AppStore) => BaseView;

/**
 * 视图宿主 Web Component：在带标题的卡片里挂载 PixiJS 视图，
 * 连接时用内部挂载点实例化视图，断开时销毁，避免画布泄漏。
 */
export class ViewHost extends HTMLElement {
  private store: AppStore;
  private ViewCtor: ViewCtor;
  private view: BaseView | null = null;

  constructor(store: AppStore, ViewCtor: ViewCtor) {
    super();
    this.store = store;
    this.ViewCtor = ViewCtor;
    const shadow = this.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        :host { display:flex; flex-direction:column; background:#11151c; border:1px solid #2a3140; border-radius:10px; overflow:hidden; min-height:0; height:100%; }
        .head { display:flex; justify-content:space-between; align-items:center; padding:8px 12px; background:#161b24; border-bottom:1px solid #2a3140; }
        .title { font-family:ui-monospace,Menlo,Consolas,monospace; font-size:12px; color:#88c0d0; letter-spacing:.5px; }
        .stage { flex:1; min-height:260px; position:relative; }
        .mount { width:100%; height:100%; }
        canvas { display:block; }
      </style>
      <div class="head"><span class="title"><slot name="title">视图</slot></span><slot name="toolbar"></slot></div>
      <div class="stage"><div class="mount"></div></div>`;
  }

  connectedCallback(): void {
    const mount = this.shadowRoot!.querySelector('.mount') as HTMLDivElement;
    this.view = new this.ViewCtor(mount, this.store);
    void this.view.init();
  }

  disconnectedCallback(): void {
    this.view?.destroy();
    this.view = null;
  }

  getView(): BaseView | null {
    return this.view;
  }
}
