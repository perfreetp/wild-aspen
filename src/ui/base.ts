// Web Component 基类：一次性渲染静态骨架，状态变化时只做 DOM 同步，
// 避免滑块拖拽过程中 innerHTML 重建导致焦点/拖拽中断。
import { engine } from '../core/engine';
import type { EngineEvent } from '../core/state';

export abstract class UiComponent extends HTMLElement {
  private unsub: (() => void) | null = null;
  private queued = false;
  private lastReason: EngineEvent = 'state';
  private built = false;

  connectedCallback(): void {
    if (!this.built) {
      this.innerHTML = this.template();
      this.built = true;
      this.mount();
    }
    this.unsub?.();
    this.unsub = engine.subscribe((reason) => {
      this.lastReason = reason;
      if (this.queued) return;
      this.queued = true;
      requestAnimationFrame(() => {
        this.queued = false;
        if (this.isConnected) this.update(this.lastReason);
      });
    });
    this.update('state');
  }

  disconnectedCallback(): void {
    this.unsub?.();
    this.unsub = null;
  }

  /** 静态骨架 HTML（仅在连接时设置一次） */
  protected abstract template(): string;
  /** 骨架挂载后绑定事件 */
  protected mount(): void {}
  /** 状态同步（rAF 合并） */
  protected update(_reason: EngineEvent): void {}

  protected q<T extends HTMLElement = HTMLElement>(selector: string): T {
    return this.querySelector(selector) as T;
  }
  protected qa<T extends HTMLElement = HTMLElement>(selector: string): T[] {
    return Array.from(this.querySelectorAll(selector)) as T[];
  }

  /** 事件委托：click/input/change，元素用 data-act / data-input / data-change 标识 */
  protected onAction(
    handler: (act: string, el: HTMLElement, ev: Event) => void,
    opts: { input?: boolean; change?: boolean } = { input: true, change: true },
  ): void {
    this.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (el && this.contains(el)) handler(el.dataset.act!, el, e);
    });
    if (opts.input) {
      this.addEventListener('input', (e) => {
        const el = (e.target as HTMLElement).closest<HTMLElement>('[data-input]');
        if (el && this.contains(el)) handler(el.dataset.input!, el, e);
      });
    }
    if (opts.change) {
      this.addEventListener('change', (e) => {
        const el = (e.target as HTMLElement).closest<HTMLElement>('[data-change]');
        if (el && this.contains(el)) handler(el.dataset.change!, el, e);
      });
    }
  }

  /** 数值滑块同步（拖拽中不回写，避免抢焦点） */
  protected syncRange(selector: string, value: number, decimals = 2): void {
    const input = this.q<HTMLInputElement>(selector);
    if (input && document.activeElement !== input) input.value = String(value);
    const out = this.q<HTMLElement>(`[data-readout="${selector.slice(1)}"]`);
    if (out) out.textContent = value.toFixed(decimals);
  }
}

export function defineComponent(tag: string, cls: new () => HTMLElement): void {
  if (!customElements.get(tag)) customElements.define(tag, cls);
}
