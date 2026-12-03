import { store } from '../store';

/**
 * 轻量组件基类(light DOM):
 * - 统一订阅 store 的 change 事件并触发 render
 * - 首次连接时渲染,组件自己决定是否需要在每次变更时重绘
 */
export abstract class BaseComponent extends HTMLElement {
  protected disposers: Array<() => void> = [];
  private rendered = false;

  connectedCallback(): void {
    if (!this.rendered) {
      this.rendered = true;
      this.initialRender();
    }
    const off = store.on('change', () => this.onStoreChange());
    this.disposers.push(off);
    this.onConnected();
  }

  disconnectedCallback(): void {
    for (const off of this.disposers) off();
    this.disposers = [];
  }

  /** 首次渲染:构建 DOM */
  protected abstract initialRender(): void;

  /** store 任意变更时的默认行为:重绘;组件可覆盖做局部更新 */
  protected onStoreChange(): void {
    this.update();
  }

  protected update(): void {
    // 默认空实现,由子类覆盖
  }

  protected onConnected(): void {
    // 可选钩子
  }

  protected $(selector: string): HTMLElement {
    const el = this.querySelector(selector);
    if (!el) throw new Error(`${selector} 未找到`);
    return el as HTMLElement;
  }

  protected $all<T extends HTMLElement>(selector: string): T[] {
    return Array.from(this.querySelectorAll(selector)) as T[];
  }
}
