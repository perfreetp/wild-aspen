import { BaseComponent } from './base';
import { store } from '../store';
import {
  CAMERA_LABEL,
  TRANSITION_LABEL,
} from '../types';
import type { CameraMove, TransitionType } from '../types';
import { frameToTimecode } from '../utils/time';

/**
 * 右侧检查器:
 * - 选中块:文本/角色/字号/行距(同镜头同角色联动,功能 5)、口型帧偏移与锁定(功能 8)、转场
 * - 否则:镜头参数(相机运动、安全边距、默认转场)
 */
export class InspectorComponent extends BaseComponent {
  protected override initialRender(): void {
    this.innerHTML = `<div class="panel inspector-panel"><div class="panel-body"></div></div>`;
    this.addEventListener('change', (e) => this.onChange(e));
    this.addEventListener('click', (e) => this.onClick(e));
  }

  protected override update(): void {
    const body = this.querySelector('.panel-body') as HTMLElement;
    const block = store.selectedBlockId ? store.getBlock(store.selectedBlockId) : undefined;
    if (block) {
      body.innerHTML = this.blockForm(block);
    } else if (store.selectedShotId) {
      const shot = store.getShot(store.selectedShotId);
      body.innerHTML = shot ? this.shotForm(shot) : '<div class="empty-hint">未选择镜头</div>';
    } else {
      body.innerHTML = '<div class="empty-hint">选中画布上的块编辑样式,<br/>或选中镜头编辑镜头参数</div>';
    }
  }

  // ---------- 块表单 ----------
  private blockForm(block: NonNullable<ReturnType<typeof store.getBlock>>): string {
    const shot = store.getShot(block.shotId)!;
    const conflict = store.hasTimelineConflict(block);
    const transition = store.effectiveTransition(block);
    const effStart = block.startFrame + block.offsetFrames;
    const effEnd = block.endFrame + block.offsetFrames;
    return `
      <h3 class="form-title">${block.locked ? '🔒 ' : ''}文本块设置</h3>
      <label class="field">
        <span>文本内容</span>
        <textarea data-field="text" rows="3" ${block.locked ? 'disabled' : ''}>${escapeHtml(block.text)}</textarea>
      </label>
      ${block.kind === 'subtitle' ? `
      <label class="field">
        <span>角色</span>
        <input data-field="character" value="${escapeHtml(block.character ?? '')}" ${block.locked ? 'disabled' : ''} placeholder="如:林夏" />
      </label>` : ''}
      <div class="field-row">
        <label class="field">
          <span>字号 px</span>
          <input type="number" min="10" max="120" data-field="fontSize" value="${block.style.fontSize}" ${block.locked ? 'disabled' : ''} />
        </label>
        <label class="field">
          <span>行距倍数</span>
          <input type="number" min="1" max="3" step="0.05" data-field="lineHeight" value="${block.style.lineHeight}" ${block.locked ? 'disabled' : ''} />
        </label>
      </div>
      ${block.kind === 'subtitle' && block.character ? `
        <div class="sync-tip">📌 字号/行距改动将同步到本镜头内角色「${escapeHtml(block.character)}」的全部字幕</div>` : ''}
      <div class="field-row">
        <label class="field">
          <span>颜色</span>
          <input type="color" data-field="color" value="${toHex(block.style.color)}" ${block.locked ? 'disabled' : ''} />
        </label>
        <label class="field">
          <span>加粗</span>
          <input type="checkbox" data-field="bold" ${block.style.bold ? 'checked' : ''} ${block.locked ? 'disabled' : ''} />
        </label>
      </div>

      <h3 class="form-title">时间与口型(功能 8)</h3>
      <div class="field-row">
        <label class="field"><span>起始帧</span><input type="number" data-field="startFrame" value="${block.startFrame}" ${block.locked ? 'disabled' : ''} /></label>
        <label class="field"><span>结束帧</span><input type="number" data-field="endFrame" value="${block.endFrame}" ${block.locked ? 'disabled' : ''} /></label>
      </div>
      <div class="nudge-row">
        <span>口型对齐偏移</span>
        <div class="nudge-btns">
          <button class="btn btn-small" data-action="nudge" data-delta="-5" ${block.locked ? 'disabled' : ''}>-5f</button>
          <button class="btn btn-small" data-action="nudge" data-delta="-1" ${block.locked ? 'disabled' : ''}>-1f</button>
          <b class="offset-value ${block.offsetFrames !== 0 ? 'active' : ''}">${block.offsetFrames > 0 ? '+' : ''}${block.offsetFrames} 帧</b>
          <button class="btn btn-small" data-action="nudge" data-delta="1" ${block.locked ? 'disabled' : ''}>+1f</button>
          <button class="btn btn-small" data-action="nudge" data-delta="5" ${block.locked ? 'disabled' : ''}>+5f</button>
        </div>
      </div>
      <div class="time-readout">
        实际区间:${frameToTimecode(effStart, store.fps)} → ${frameToTimecode(effEnd, store.fps)}
        <span class="${conflict ? 'conflict-badge' : 'ok-badge'}">${conflict ? '⚠ 越过分镜边界' : '✓ 在镜头内'}</span>
      </div>
      <div class="field-row">
        <button class="btn" data-action="toggle-lock">${block.locked ? '🔓 解锁块' : '🔒 锁定块'}</button>
        <button class="btn btn-danger" data-action="delete-block" ${block.locked ? 'disabled' : ''}>删除块</button>
      </div>

      <h3 class="form-title">转场(功能 3)</h3>
      <label class="field">
        <span>进出方式</span>
        <select data-field="transitionType">
          ${(Object.keys(TRANSITION_LABEL) as TransitionType[]).map((t) =>
            `<option value="${t}" ${transition.type === t ? 'selected' : ''}>${TRANSITION_LABEL[t]}</option>`).join('')}
        </select>
      </label>
      <div class="field-row">
        <label class="field"><span>淡入帧</span><input type="number" min="0" data-field="inFrames" value="${transition.inFrames}" /></label>
        <label class="field"><span>淡出帧</span><input type="number" min="0" data-field="outFrames" value="${transition.outFrames}" /></label>
      </div>
      <div class="field-readout">所属镜头:${shot.code} ${shot.name}</div>
    `;
  }

  // ---------- 镜头表单 ----------
  private shotForm(shot: NonNullable<ReturnType<typeof store.getShot>>): string {
    return `
      <h3 class="form-title">镜头设置</h3>
      <div class="field-row">
        <label class="field"><span>编号</span><input data-field="shot-code" value="${escapeHtml(shot.code)}" /></label>
        <label class="field"><span>名称</span><input data-field="shot-name" value="${escapeHtml(shot.name)}" /></label>
      </div>
      <div class="field-row">
        <label class="field"><span>起始帧</span><input type="number" data-field="shot-startFrame" value="${shot.startFrame}" /></label>
        <label class="field"><span>结束帧</span><input type="number" data-field="shot-endFrame" value="${shot.endFrame}" /></label>
      </div>
      <div class="field-row">
        <label class="field"><span>画面宽</span><input type="number" data-field="shot-width" value="${shot.width}" /></label>
        <label class="field"><span>画面高</span><input type="number" data-field="shot-height" value="${shot.height}" /></label>
      </div>
      <div class="field-row">
        <label class="field"><span>安全框 X</span><input type="number" data-field="shot-safeMarginX" value="${shot.safeMarginX}" /></label>
        <label class="field"><span>安全框 Y</span><input type="number" data-field="shot-safeMarginY" value="${shot.safeMarginY}" /></label>
      </div>
      <label class="field">
        <span>相机运动(功能 7)</span>
        <select data-field="shot-camera">
          ${(Object.keys(CAMERA_LABEL) as CameraMove[]).map((c) =>
            `<option value="${c}" ${shot.camera === c ? 'selected' : ''}>${CAMERA_LABEL[c]}</option>`).join('')}
        </select>
      </label>
      <label class="field">
        <span>运动量 ${Math.round(shot.cameraAmount * 100)}%</span>
        <input type="range" min="0" max="0.4" step="0.01" data-field="shot-cameraAmount" value="${shot.cameraAmount}" />
      </label>
      <h3 class="form-title">镜头默认转场</h3>
      <label class="field">
        <span>进出方式</span>
        <select data-field="shot-transitionType">
          ${(Object.keys(TRANSITION_LABEL) as TransitionType[]).map((t) =>
            `<option value="${t}" ${shot.transition.type === t ? 'selected' : ''}>${TRANSITION_LABEL[t]}</option>`).join('')}
        </select>
      </label>
      <div class="field-row">
        <label class="field"><span>淡入帧</span><input type="number" min="0" data-field="shot-inFrames" value="${shot.transition.inFrames}" /></label>
        <label class="field"><span>淡出帧</span><input type="number" min="0" data-field="shot-outFrames" value="${shot.transition.outFrames}" /></label>
      </div>
      <button class="btn btn-danger" data-action="delete-shot">删除镜头及其文本块</button>
    `;
  }

  // ---------- 事件 ----------
  private onChange(e: Event): void {
    const target = e.target as HTMLElement;
    if (!(target instanceof HTMLElement) || !target.hasAttribute('data-field')) return;
    const field = target.getAttribute('data-field')!;
    const block = store.selectedBlockId ? store.getBlock(store.selectedBlockId) : undefined;
    const shot = store.selectedShotId ? store.getShot(store.selectedShotId) : undefined;

    if (block) {
      if (target instanceof HTMLInputElement && target.type === 'number') {
        const value = Number(target.value);
        if (field === 'fontSize') {
          const n = store.applyCharacterStyle(block.id, { fontSize: value, lineHeight: block.style.lineHeight });
          this.flash(`已同步 ${n} 个同角色字幕块`);
        } else if (field === 'lineHeight') {
          const n = store.applyCharacterStyle(block.id, { fontSize: block.style.fontSize, lineHeight: value });
          this.flash(`已同步 ${n} 个同角色字幕块`);
        } else if (field === 'startFrame') {
          store.trimBlock(block.id, 'start', value);
        } else if (field === 'endFrame') {
          store.trimBlock(block.id, 'end', value);
        } else if (field === 'inFrames' || field === 'outFrames') {
          const t = { ...store.effectiveTransition(block), [field]: value };
          store.setBlockTransition(block.id, t);
        }
      } else if (target instanceof HTMLInputElement && target.type === 'color') {
        store.updateBlock(block.id, { style: { ...block.style, color: target.value } });
      } else if (target instanceof HTMLInputElement && target.type === 'checkbox') {
        store.updateBlock(block.id, { style: { ...block.style, bold: target.checked } });
      } else if (target instanceof HTMLTextAreaElement && field === 'text') {
        store.updateBlock(block.id, { text: target.value });
      } else if (target instanceof HTMLInputElement && field === 'character') {
        store.updateBlock(block.id, { character: target.value.trim() || undefined });
      } else if (target instanceof HTMLSelectElement && field === 'transitionType') {
        const t = { ...store.effectiveTransition(block), type: target.value as TransitionType };
        store.setBlockTransition(block.id, t);
      }
    } else if (shot) {
      this.handleShotField(shot, field, target);
    }
  }

  private handleShotField(shot: NonNullable<ReturnType<typeof store.getShot>>, field: string, target: HTMLElement): void {
    const num = (el: HTMLElement) => Number((el as HTMLInputElement).value);
    const patch: Record<string, unknown> = {};
    switch (field) {
      case 'shot-code': patch.code = (target as HTMLInputElement).value; break;
      case 'shot-name': patch.name = (target as HTMLInputElement).value; break;
      case 'shot-startFrame': patch.startFrame = Math.min(num(target), shot.endFrame - 1); break;
      case 'shot-endFrame': patch.endFrame = Math.max(num(target), shot.startFrame + 1); break;
      case 'shot-width': patch.width = Math.max(320, num(target)); break;
      case 'shot-height': patch.height = Math.max(240, num(target)); break;
      case 'shot-safeMarginX': patch.safeMarginX = Math.max(0, num(target)); break;
      case 'shot-safeMarginY': patch.safeMarginY = Math.max(0, num(target)); break;
      case 'shot-camera': patch.camera = (target as HTMLSelectElement).value; break;
      case 'shot-cameraAmount': patch.cameraAmount = num(target); break;
      case 'shot-transitionType':
        store.updateShot(shot.id, { transition: { ...shot.transition, type: (target as HTMLSelectElement).value as TransitionType } });
        return;
      case 'shot-inFrames':
        store.updateShot(shot.id, { transition: { ...shot.transition, inFrames: num(target) } });
        return;
      case 'shot-outFrames':
        store.updateShot(shot.id, { transition: { ...shot.transition, outFrames: num(target) } });
        return;
      default: return;
    }
    store.updateShot(shot.id, patch);
  }

  private onClick(e: Event): void {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (!btn) return;
    const block = store.selectedBlockId ? store.getBlock(store.selectedBlockId) : undefined;
    const shot = store.selectedShotId ? store.getShot(store.selectedShotId) : undefined;

    if (btn.dataset.action === 'nudge' && block) {
      store.nudgeBlock(block.id, Number(btn.dataset.delta));
    } else if (btn.dataset.action === 'toggle-lock' && block) {
      store.setBlockLocked(block.id, !block.locked);
    } else if (btn.dataset.action === 'delete-block' && block) {
      store.removeBlock(block.id);
    } else if (btn.dataset.action === 'delete-shot' && shot) {
      if (window.confirm(`确认删除镜头 ${shot.code} 及其全部文本块?`)) {
        store.removeShot(shot.id);
      }
    }
  }

  private flash(message: string): void {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    document.body.appendChild(el);
    setTimeout(() => el.classList.add('show'), 10);
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 300);
    }, 1800);
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] as string);
}

function toHex(color: string): string {
  if (/^#[0-9a-f]{6}$/i.test(color)) return color;
  const probe = document.createElement('div');
  probe.style.color = color;
  document.body.appendChild(probe);
  const rgb = getComputedStyle(probe).color.match(/\d+/g);
  probe.remove();
  if (!rgb || rgb.length < 3) return '#ffffff';
  return '#' + rgb.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('');
}
