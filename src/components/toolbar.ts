import { BaseComponent } from './base';
import { store } from '../store';
import { createSampleProject } from '../sample-data';
import { exportProjectJson, importProjectJson, importShotsCsv } from '../importers';

/**
 * 顶部工具栏:导入 JSON / 导入 CSV / 载入示例 / 导出 / 播放控制
 */
export class ToolbarComponent extends BaseComponent {
  protected override initialRender(): void {
    this.innerHTML = `
      <div class="toolbar">
        <div class="brand">🎬 分镜字幕排版系统</div>
        <div class="project-name" title="项目名"></div>
        <div class="spacer"></div>
        <button data-action="sample" class="btn">载入示例</button>
        <button data-action="import-json" class="btn">导入 JSON</button>
        <button data-action="import-csv" class="btn">导入 CSV 镜头表</button>
        <button data-action="export" class="btn">导出 JSON</button>
        <input type="file" accept=".json,application/json" data-file="json" hidden />
        <input type="file" accept=".csv,text/csv" data-file="csv" hidden />
      </div>
    `;

    this.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === 'sample') {
        store.loadProject(createSampleProject());
      } else if (action === 'import-json') {
        this.querySelector<HTMLInputElement>('[data-file="json"]')!.click();
      } else if (action === 'import-csv') {
        this.querySelector<HTMLInputElement>('[data-file="csv"]')!.click();
      } else if (action === 'export') {
        this.downloadJson();
      }
    });

    this.querySelector<HTMLInputElement>('[data-file="json"]')!.addEventListener('change', async (e) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        store.loadProject(importProjectJson(text));
        this.flash(`已导入 ${store.project.shots.length} 个镜头`);
      } catch (err) {
        this.flash(`导入失败:${(err as Error).message}`, true);
      }
      input.value = '';
    });

    this.querySelector<HTMLInputElement>('[data-file="csv"]')!.addEventListener('change', async (e) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const { shots, blocks } = importShotsCsv(text, store.fps || 25);
        store.loadProject({ name: file.name.replace(/\.[^.]+$/, ''), fps: store.fps || 25, shots, blocks });
        this.flash(`CSV 解析出 ${shots.length} 个镜头、${blocks.length} 条文本`);
      } catch (err) {
        this.flash(`CSV 解析失败:${(err as Error).message}`, true);
      }
      input.value = '';
    });
  }

  protected override update(): void {
    this.querySelector('.project-name')!.textContent = store.project.name;
  }

  private downloadJson(): void {
    if (store.project.shots.length === 0) {
      this.flash('项目为空,没有可导出的内容', true);
      return;
    }
    const blob = new Blob([exportProjectJson(store.exportProject())], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${store.project.name || 'project'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    this.flash('已导出项目 JSON');
  }

  private flash(message: string, error = false): void {
    const el = document.createElement('div');
    el.className = `toast ${error ? 'toast-error' : ''}`;
    el.textContent = message;
    document.body.appendChild(el);
    setTimeout(() => el.classList.add('show'), 10);
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 300);
    }, 2600);
  }
}
