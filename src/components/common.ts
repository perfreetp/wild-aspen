// 组件共享小工具: toast 提示与自定义元素基类。
export function toast(message: string, kind: 'info' | 'err' = 'info', ms = 3200): void {
  let host = document.querySelector<HTMLDivElement>('.toast-host');
  if (!host) {
    host = document.createElement('div');
    host.className = 'toast-host';
    document.body.appendChild(host);
  }
  const el = document.createElement('div');
  el.className = `toast${kind === 'err' ? ' err' : ''}`;
  el.textContent = message;
  host.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity .3s';
    setTimeout(() => el.remove(), 320);
  }, ms);
}

/** 注册自定义元素的简写 */
export function defineComponent(name: string, cls: { new (): HTMLElement }): void {
  if (!customElements.get(name)) customElements.define(name, cls);
}

export function fmt(v: number | null | undefined, digits = 1, suffix = ''): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  return `${v.toFixed(digits)}${suffix}`;
}
