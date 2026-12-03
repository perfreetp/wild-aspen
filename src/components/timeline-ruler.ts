import { BaseComponent } from './base';
import { store } from '../store';
import {
  TIMELINE_PX_PER_FRAME,
} from '../constants';
import { BLOCK_KIND_LABEL } from '../types';
import { frameToTimecode } from '../utils/time';

const RULER_H = 34;
const TRACK_H = 30;
const PLAYHEAD_H = 30;

type DragMode =
  | { type: 'playhead' }
  | { type: 'block-move'; blockId: string }
  | { type: 'block-start'; blockId: string }
  | { type: 'block-end'; blockId: string };

/**
 * 时间标尺(功能 6)
 * - 镜头分镜区间着色,边界画竖线
 * - 块条可整体移动 / 拖起止边
 * - 块(含口型偏移)越过分镜边界时整条亮红
 */
export class TimelineRulerComponent extends BaseComponent {
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private drag: DragMode | null = null;
  private hoverBlockId: string | null = null;
  private pxPerFrame = TIMELINE_PX_PER_FRAME;

  protected override initialRender(): void {
    this.innerHTML = `
      <div class="timeline-panel">
        <div class="timeline-toolbar">
          <button class="btn btn-small" data-action="play">▶ 播放</button>
          <button class="btn btn-small" data-action="stop">■ 停止</button>
          <span class="timeline-time" data-role="time"></span>
          <span class="timeline-legend">
            <i class="dot dot-sub"></i>字幕
            <i class="dot dot-nar"></i>旁白
            <i class="dot dot-ui"></i>UI提示
            <i class="dot dot-conflict"></i>边界冲突
          </span>
          <div class="spacer"></div>
          <button class="btn btn-small" data-action="zoom-out">－</button>
          <button class="btn btn-small" data-action="zoom-in">＋</button>
        </div>
        <div class="timeline-scroll">
          <canvas class="timeline-canvas"></canvas>
        </div>
      </div>
    `;

    this.canvas = this.querySelector('.timeline-canvas') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;

    this.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!btn) return;
      if (btn.dataset.action === 'play') store.togglePlay();
      if (btn.dataset.action === 'stop') {
        store.stop();
        store.seek(0);
      }
      if (btn.dataset.action === 'zoom-in') { this.pxPerFrame = Math.min(20, this.pxPerFrame + 1); this.draw(); }
      if (btn.dataset.action === 'zoom-out') { this.pxPerFrame = Math.max(1, this.pxPerFrame - 1); this.draw(); }
    });

    this.canvas.addEventListener('mousedown', (e) => this.onMouseDown(e));
    this.boundMouseMove = (e: MouseEvent) => this.onMouseMove(e);
    this.boundMouseUp = () => this.onMouseUp();
    window.addEventListener('mousemove', this.boundMouseMove);
    window.addEventListener('mouseup', this.boundMouseUp);
    this.canvas.addEventListener('mousemove', (e) => this.onHover(e));

    const offTick = store.on('tick', () => this.draw());
    this.disposers.push(offTick);
  }

  private boundMouseMove: (e: MouseEvent) => void = () => {};
  private boundMouseUp: () => void = () => {};

  public override disconnectedCallback(): void {
    super.disconnectedCallback();
    window.removeEventListener('mousemove', this.boundMouseMove);
    window.removeEventListener('mouseup', this.boundMouseUp);
  }

  // ---------- 几何 ----------
  private frameToX(frame: number): number {
    return frame * this.pxPerFrame;
  }
  private xToFrame(x: number): number {
    return Math.round(x / this.pxPerFrame);
  }
  private totalWidth(): number {
    return Math.max(this.frameToX(store.playback.totalFrames) + 80, this.canvas.parentElement!.clientWidth);
  }
  private totalHeight(): number {
    return RULER_H + PLAYHEAD_H + this.trackCount() * TRACK_H + 12;
  }
  private trackCount(): number {
    return Math.max(3, store.project.shots.length);
  }

  // ---------- 绘制 ----------
  protected override update(): void {
    this.draw();
  }

  private draw(): void {
    const dpr = window.devicePixelRatio || 1;
    const width = this.totalWidth();
    const height = this.totalHeight();
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const ctx = this.ctx;
    ctx.clearRect(0, 0, width, height);
    this.drawShots(ctx);
    this.drawRuler(ctx, width);
    this.drawBlocks(ctx);
    this.drawPlayhead(ctx, height);
    this.updateTimeLabel();
  }

  private drawShots(ctx: CanvasRenderingContext2D): void {
    const top = RULER_H + PLAYHEAD_H;
    store.project.shots.forEach((shot, i) => {
      const x = this.frameToX(shot.startFrame);
      const w = this.frameToX(shot.endFrame - shot.startFrame);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(90,120,170,0.14)' : 'rgba(90,120,170,0.07)';
      ctx.fillRect(x, top, w, this.totalHeight() - top);
      ctx.strokeStyle = '#4a5878';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, RULER_H);
      ctx.lineTo(x, this.totalHeight());
      ctx.stroke();
      ctx.fillStyle = '#8fa3c8';
      ctx.font = '12px sans-serif';
      ctx.fillText(`${shot.code} ${shot.name}`, x + 6, top + 16);
    });
  }

  private drawRuler(ctx: CanvasRenderingContext2D, width: number): void {
    ctx.fillStyle = '#1b2230';
    ctx.fillRect(0, 0, width, RULER_H);
    const fps = store.fps;
    const step = this.pxPerFrame >= 8 ? 5 : this.pxPerFrame >= 4 ? 10 : 25;
    ctx.strokeStyle = '#3c4760';
    ctx.fillStyle = '#7e8db0';
    ctx.font = '11px sans-serif';
    ctx.textBaseline = 'top';
    for (let f = 0; f <= store.playback.totalFrames; f += step) {
      const x = this.frameToX(f);
      ctx.beginPath();
      ctx.moveTo(x, RULER_H - 8);
      ctx.lineTo(x, RULER_H);
      ctx.stroke();
      if (f % fps === 0) {
        ctx.fillText(frameToTimecode(f, fps), x + 3, 4);
      } else {
        ctx.fillText(String(f), x + 2, 4);
      }
    }
  }

  private drawBlocks(ctx: CanvasRenderingContext2D): void {
    const top = RULER_H + PLAYHEAD_H;
    const shotIndex = new Map(store.project.shots.map((s, i) => [s.id, i]));
    const colors: Record<string, string> = {
      subtitle: '#4a90e2',
      narration: '#d9a441',
      'ui-hint': '#36b5d4',
    };

    for (const block of store.project.blocks) {
      const track = shotIndex.get(block.shotId) ?? 0;
      const y = top + 22 + track * TRACK_H;
      const conflict = store.hasTimelineConflict(block);
      const color = conflict ? '#ff4d4f' : colors[block.kind];
      const x = this.frameToX(block.startFrame);
      const w = Math.max(6, this.frameToX(block.endFrame - block.startFrame));
      const selected = store.selectedBlockId === block.id;
      const hover = this.hoverBlockId === block.id;

      ctx.save();
      if (block.locked) ctx.globalAlpha = 0.65;
      ctx.fillStyle = conflict ? 'rgba(255,77,79,0.28)' : 'rgba(40,55,85,0.9)';
      this.roundRect(ctx, x, y, w, TRACK_H - 6, 5);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = selected || hover ? 2.5 : 1.5;
      ctx.stroke();

      // 口型偏移后的实际区间(浅色虚影)
      if (block.offsetFrames !== 0) {
        const ox = this.frameToX(block.startFrame + block.offsetFrames);
        const ow = w;
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = conflict ? '#ff8f8f' : '#9be7ff';
        this.roundRect(ctx, ox, y + 2, ow, TRACK_H - 10, 4);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 起止拖动手柄
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 4, TRACK_H - 6);
      ctx.fillRect(x + w - 4, y, 4, TRACK_H - 6);

      ctx.fillStyle = conflict ? '#ffd6d6' : '#dce6ff';
      ctx.font = '12px sans-serif';
      ctx.textBaseline = 'middle';
      const label = `${block.character ? block.character + '·' : ''}${BLOCK_KIND_LABEL[block.kind]} ${block.offsetFrames !== 0 ? `(偏移${block.offsetFrames > 0 ? '+' : ''}${block.offsetFrames}f)` : ''}${block.locked ? ' 🔒' : ''}`;
      ctx.fillText(this.truncate(ctx, label, w - 12), x + 8, y + (TRACK_H - 6) / 2);
      ctx.restore();
    }
  }

  private drawPlayhead(ctx: CanvasRenderingContext2D, height: number): void {
    const x = this.frameToX(store.playback.currentFrame);
    ctx.strokeStyle = '#ffd54a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, RULER_H);
    ctx.lineTo(x, height);
    ctx.stroke();
    ctx.fillStyle = '#ffd54a';
    ctx.beginPath();
    ctx.moveTo(x - 7, RULER_H);
    ctx.lineTo(x + 7, RULER_H);
    ctx.lineTo(x, RULER_H + 10);
    ctx.closePath();
    ctx.fill();
  }

  private updateTimeLabel(): void {
    const el = this.querySelector('[data-role="time"]');
    if (el) {
      el.textContent = `${frameToTimecode(store.playback.currentFrame, store.fps)} / 帧 ${store.playback.currentFrame}`;
    }
    const playBtn = this.querySelector('[data-action="play"]');
    if (playBtn) playBtn.textContent = store.playback.playing ? '❚❚ 暂停' : '▶ 播放';
  }

  // ---------- 交互 ----------
  private hitTest(mouseX: number, mouseY: number): DragMode | null {
    const top = RULER_H + PLAYHEAD_H;
    if (mouseY <= RULER_H + PLAYHEAD_H) return { type: 'playhead' };
    const shotIndex = new Map(store.project.shots.map((s, i) => [s.id, i]));
    for (const block of store.project.blocks) {
      const track = shotIndex.get(block.shotId) ?? 0;
      const y = top + 22 + track * TRACK_H;
      const x = this.frameToX(block.startFrame);
      const w = this.frameToX(block.endFrame - block.startFrame);
      if (mouseY >= y && mouseY <= y + TRACK_H - 6 && mouseX >= x && mouseX <= x + w) {
        if (block.locked) return null;
        if (mouseX <= x + 8) return { type: 'block-start', blockId: block.id };
        if (mouseX >= x + w - 8) return { type: 'block-end', blockId: block.id };
        return { type: 'block-move', blockId: block.id };
      }
    }
    return null;
  }

  private localX(e: MouseEvent): number {
    const rect = this.canvas.getBoundingClientRect();
    return e.clientX - rect.left;
  }
  private localY(e: MouseEvent): number {
    const rect = this.canvas.getBoundingClientRect();
    return e.clientY - rect.top;
  }

  private onMouseDown(e: MouseEvent): void {
    const hit = this.hitTest(this.localX(e), this.localY(e));
    if (!hit) return;
    e.preventDefault();
    this.drag = hit;
    if (hit.type !== 'playhead') {
      store.selectBlock(hit.blockId);
    }
  }

  private onMouseMove(e: MouseEvent): void {
    if (!this.drag) return;
    const frame = this.xToFrame(this.localX(e));
    if (this.drag.type === 'playhead') {
      store.stop();
      store.seek(frame);
      return;
    }
    const block = store.getBlock(this.drag.blockId);
    if (!block) return;
    if (this.drag.type === 'block-start') {
      const conflict = store.trimBlock(block.id, 'start', frame, true);
      this.flashConflict(conflict);
    } else if (this.drag.type === 'block-end') {
      const conflict = store.trimBlock(block.id, 'end', frame, true);
      this.flashConflict(conflict);
    } else {
      const conflict = store.trimBlock(block.id, 'move', frame, true);
      this.flashConflict(conflict);
    }
  }

  private onMouseUp(): void {
    if (this.drag && this.drag.type !== 'playhead') {
      store.endLiveEdit();
    }
    this.drag = null;
    this.canvas.style.cursor = '';
  }

  private onHover(e: MouseEvent): void {
    const hit = this.hitTest(this.localX(e), this.localY(e));
    if (hit?.type === 'block-start' || hit?.type === 'block-end') {
      this.canvas.style.cursor = 'ew-resize';
      this.hoverBlockId = hit.blockId;
    } else if (hit?.type === 'block-move') {
      this.canvas.style.cursor = 'grab';
      this.hoverBlockId = hit.blockId;
    } else {
      this.canvas.style.cursor = hit?.type === 'playhead' ? 'pointer' : '';
      this.hoverBlockId = null;
    }
    this.draw();
  }

  private conflictFlash = false;
  private flashConflict(conflict: boolean): void {
    this.classList.toggle('timeline-conflict', conflict);
    if (conflict && !this.conflictFlash) {
      this.conflictFlash = true;
      setTimeout(() => {
        this.conflictFlash = false;
        this.classList.remove('timeline-conflict');
      }, 600);
    }
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  private truncate(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(t + '…').width > maxWidth) {
      t = t.slice(0, -1);
    }
    return t + '…';
  }
}
