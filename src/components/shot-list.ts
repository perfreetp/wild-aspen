import { BaseComponent } from './base';
import { store } from '../store';
import { CAMERA_LABEL } from '../types';
import { frameToTimecode } from '../utils/time';

/** 左侧分镜列表:展示镜头表,点击切换当前编辑镜头 */
export class ShotListComponent extends BaseComponent {
  protected override initialRender(): void {
    this.innerHTML = `
      <div class="panel shot-list-panel">
        <div class="panel-header">
          <span>分镜 / 镜头表</span>
          <button class="btn btn-small" data-action="add-shot">+ 镜头</button>
        </div>
        <div class="shot-list" role="list"></div>
      </div>
    `;

    this.addEventListener('click', (e) => {
      const addBtn = (e.target as HTMLElement).closest('[data-action="add-shot"]');
      if (addBtn) {
        const last = store.project.shots[store.project.shots.length - 1];
        const start = last?.endFrame ?? 0;
        const shot = store.createShot({
          code: `SC-${String(store.project.shots.length + 1).padStart(2, '0')}`,
          name: '新镜头',
          startFrame: start,
          endFrame: start + store.fps,
        });
        store.addShot(shot);
        store.selectShot(shot.id);
        return;
      }
      const item = (e.target as HTMLElement).closest<HTMLElement>('[data-shot-id]');
      if (item) {
        store.selectShot(item.dataset.shotId!);
        const shot = store.getShot(item.dataset.shotId!);
        if (shot) store.seek(shot.startFrame);
      }
    });
  }

  protected override update(): void {
    const list = this.querySelector('.shot-list')!;
    const { shots, fps, blocks } = store.project;
    if (shots.length === 0) {
      list.innerHTML = `<div class="empty-hint">暂无镜头<br/>点击「载入示例」或导入分镜表开始</div>`;
      return;
    }
    list.innerHTML = shots
      .map((shot) => {
        const count = blocks.filter((b) => b.shotId === shot.id).length;
        const active = shot.id === store.selectedShotId ? 'active' : '';
        return `
          <div class="shot-item ${active}" data-shot-id="${shot.id}" role="listitem">
            <div class="shot-item-top">
              <span class="shot-code">${shot.code}</span>
              <span class="shot-camera">${CAMERA_LABEL[shot.camera]}</span>
            </div>
            <div class="shot-name">${shot.name}</div>
            <div class="shot-meta">
              ${frameToTimecode(shot.startFrame, fps)} → ${frameToTimecode(shot.endFrame, fps)}
            </div>
            <div class="shot-meta">${shot.endFrame - shot.startFrame} 帧 · ${count} 个文本块</div>
          </div>`;
      })
      .join('');
  }
}
