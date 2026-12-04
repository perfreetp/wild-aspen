// <app-topbar>：应用标题、manifold 状态、全局操作
import { UiComponent, defineComponent } from './base';
import { engine } from '../core/engine';

class AppTopbar extends UiComponent {
  protected template(): string {
    return `
    <header class="topbar">
      <div class="brand">
        <svg class="brand-mark" viewBox="0 0 40 40" width="34" height="34" aria-hidden="true">
          <rect x="2" y="2" width="36" height="36" rx="8" fill="#24401f" stroke="#7fb069" stroke-width="1.5"/>
          <path d="M8 26 L16 14 L22 22 L26 17 L32 26 Z" fill="#7fb069"/>
          <circle cx="28" cy="11" r="3" fill="#ffd24a"/>
          <path d="M8 30 H32" stroke="#cfe3c2" stroke-width="1.6" stroke-dasharray="3 3"/>
        </svg>
        <div class="brand-text">
          <h1>阵地伪装网布置系统</h1>
          <span class="brand-sub">现地勘察复原 · 产品选型 · 架设仿真 · 加密补缝 · 布置图交付</span>
        </div>
      </div>
      <div class="topbar-meta">
        <span class="meta-chip" title="坐标基准：阵地中心 O，E 东 / N 北，单位 m">坐标 O=(0,0) · 单位 m</span>
        <span class="meta-chip" id="top-manifold">
          <span class="hud-dot loading" data-top-dot></span>
          <span data-top-manifold-text>manifold-3d 初始化…</span>
        </span>
      </div>
      <div class="topbar-actions">
        <button class="btn btn-ghost" data-act="reset">↺ 恢复初始布置</button>
        <button class="btn btn-primary" data-act="goto-deliver">生成布置图 / 结论 →</button>
      </div>
    </header>`;
  }

  protected mount(): void {
    this.onAction((act) => {
      if (act === 'reset') engine.resetLayout();
      if (act === 'goto-deliver') engine.setTab('deliver');
    });
  }

  protected update(): void {
    const st = engine.state;
    const dot = this.q<HTMLElement>('[data-top-dot]');
    const txt = this.q<HTMLElement>('[data-top-manifold-text]');
    if (dot) dot.className = `hud-dot ${st.manifoldStatus}`;
    if (txt) {
      txt.textContent =
        st.manifoldStatus === 'ready' ? 'manifold-3d 布尔分析就绪'
        : st.manifoldStatus === 'error' ? 'manifold-3d 不可用（几何回退）'
        : 'manifold-3d 加载中…';
    }
  }
}

defineComponent('app-topbar', AppTopbar);
