import { BaseComponent } from './base';
import { store } from '../store';

/** 三栏布局外壳:左镜头表 / 中画布+时间标尺 / 右检查器 */
export class AppShell extends BaseComponent {
  protected override initialRender(): void {
    this.innerHTML = `
      <div class="app">
        <toolbar-component></toolbar-component>
        <main class="workspace">
          <aside class="sidebar sidebar-left">
            <shot-list-component></shot-list-component>
          </aside>
          <section class="center-pane">
            <stage-canvas-component></stage-canvas-component>
            <timeline-ruler-component></timeline-ruler-component>
          </section>
          <aside class="sidebar sidebar-right">
            <inspector-component></inspector-component>
          </aside>
        </main>
        <div class="status-bar" data-role="status"></div>
      </div>
    `;

    window.addEventListener('keydown', (e) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        store.togglePlay();
      }
      const block = store.selectedBlockId ? store.getBlock(store.selectedBlockId) : undefined;
      if (block && !block.locked && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        store.nudgeBlock(block.id, e.key === 'ArrowLeft' ? -1 : 1);
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && block && !block.locked) {
        store.removeBlock(block.id);
      }
    });
  }

  protected override update(): void {
    const status = this.querySelector('[data-role="status"]');
    if (!status) return;
    const { shots, blocks } = store.project;
    const conflicts = blocks.filter((b) => store.hasTimelineConflict(b)).length;
    status.innerHTML = `
      <span>${shots.length} 个镜头 · ${blocks.length} 个文本块 · ${store.fps} fps</span>
      <span class="${conflicts ? 'status-conflict' : ''}">${conflicts ? `⚠ ${conflicts} 个块越过分镜边界` : '✓ 无时间轴冲突'}</span>
      <span>空格播放/暂停 · 方向键微调口型帧 · Delete 删除选中块</span>
    `;
  }
}
