import {
  DEFAULT_STYLE,
  DEFAULT_TRANSITION,
  MIN_BLOCK_DURATION,
  STORAGE_KEY,
} from './constants';
import type {
  BlockStyle,
  ProjectData,
  Shot,
  SubtitleBlock,
  TransitionConfig,
} from './types';
import { clamp } from './utils/geometry';
import { uid } from './utils/misc';

export interface PlaybackState {
  playing: boolean;
  currentFrame: number;
  totalFrames: number;
}

export class ProjectStore extends EventTarget {
  project: ProjectData = { name: '未命名项目', fps: 25, shots: [], blocks: [] };
  selectedShotId: string | null = null;
  selectedBlockId: string | null = null;
  playback: PlaybackState = { playing: false, currentFrame: 0, totalFrames: 0 };

  private rafId = 0;
  private lastTs = 0;

  constructor() {
    super();
    this.load();
  }

  // ---------- 事件 ----------
  emit(type: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(type, { detail }));
    // 统一的刷新事件,组件只监听这一个也可以
    this.dispatchEvent(new CustomEvent('change', { detail: { type } }));
  }

  on(type: string, handler: (e: Event) => void): () => void {
    this.addEventListener(type, handler);
    return () => this.removeEventListener(type, handler);
  }

  // ---------- 持久化 ----------
  private storageAvailable(): boolean {
    try {
      return typeof localStorage !== 'undefined' && !!localStorage;
    } catch {
      return false;
    }
  }

  load(): boolean {
    if (!this.storageAvailable()) return false;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw) as ProjectData;
      if (!Array.isArray(data.shots) || !Array.isArray(data.blocks)) return false;
      this.project = data;
      this.selectedShotId = data.shots[0]?.id ?? null;
      this.recalcTotal();
      return true;
    } catch {
      return false;
    }
  }

  save(): void {
    if (this.storageAvailable()) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.project));
      } catch {
        // 配额满或隐私模式:本次仅保留内存态
      }
    }
    this.emit('persist');
  }

  loadProject(data: ProjectData): void {
    this.project = structuredClone(data);
    this.selectedShotId = this.project.shots[0]?.id ?? null;
    this.selectedBlockId = null;
    this.stop();
    this.playback.currentFrame = 0;
    this.recalcTotal();
    this.save();
    this.emit('project-loaded');
  }

  exportProject(): ProjectData {
    return structuredClone(this.project);
  }

  // ---------- 选择 ----------
  selectShot(id: string | null): void {
    if (this.selectedShotId === id) return;
    this.selectedShotId = id;
    this.emit('selection');
  }

  selectBlock(id: string | null): void {
    if (this.selectedBlockId === id) return;
    this.selectedBlockId = id;
    if (id) {
      const b = this.getBlock(id);
      if (b) this.selectedShotId = b.shotId;
    }
    this.emit('selection');
  }

  // ---------- 镜头 ----------
  getShot(id: string): Shot | undefined {
    return this.project.shots.find((s) => s.id === id);
  }

  getBlock(id: string): SubtitleBlock | undefined {
    return this.project.blocks.find((b) => b.id === id);
  }

  blocksOfShot(shotId: string): SubtitleBlock[] {
    return this.project.blocks.filter((b) => b.shotId === shotId);
  }

  shotAtFrame(frame: number): Shot | undefined {
    return this.project.shots.find(
      (s) => frame >= s.startFrame && frame < s.endFrame,
    );
  }

  addShot(shot: Shot): void {
    this.project.shots.push(shot);
    this.project.shots.sort((a, b) => a.startFrame - b.startFrame);
    this.recalcTotal();
    this.save();
    this.emit('shots-changed');
  }

  updateShot(id: string, patch: Partial<Shot>): void {
    const shot = this.getShot(id);
    if (!shot) return;
    Object.assign(shot, patch);
    this.save();
    this.emit('shots-changed');
  }

  removeShot(id: string): void {
    this.project.shots = this.project.shots.filter((s) => s.id !== id);
    this.project.blocks = this.project.blocks.filter((b) => b.shotId !== id);
    if (this.selectedShotId === id) {
      this.selectedShotId = this.project.shots[0]?.id ?? null;
    }
    this.recalcTotal();
    this.save();
    this.emit('shots-changed');
  }

  // ---------- 字幕块 ----------
  addBlock(block: SubtitleBlock): void {
    this.project.blocks.push(block);
    this.selectedBlockId = block.id;
    this.save();
    this.emit('blocks-changed');
  }

  updateBlock(id: string, patch: Partial<SubtitleBlock>): void {
    const block = this.getBlock(id);
    if (!block || block.locked) return;
    Object.assign(block, patch);
    this.save();
    this.emit('blocks-changed');
  }

  /** 拖动过程中的高频更新:不落盘、发轻量事件,减少 localStorage 写入 */
  patchBlockLive(id: string, patch: Partial<SubtitleBlock>): void {
    const block = this.getBlock(id);
    if (!block || block.locked) return;
    Object.assign(block, patch);
    this.emit('block-live');
  }

  endLiveEdit(): void {
    this.save();
    this.emit('blocks-changed');
  }

  removeBlock(id: string): void {
    const block = this.getBlock(id);
    if (!block || block.locked) return;
    this.project.blocks = this.project.blocks.filter((b) => b.id !== id);
    if (this.selectedBlockId === id) this.selectedBlockId = null;
    this.save();
    this.emit('blocks-changed');
  }

  /**
   * 功能 5:改一个块的字号/行距,同镜头内同角色的字幕块统一联动
   */
  applyCharacterStyle(
    sourceBlockId: string,
    patch: Pick<BlockStyle, 'fontSize' | 'lineHeight'>,
  ): number {
    const source = this.getBlock(sourceBlockId);
    if (!source) return 0;
    const targets = this.project.blocks.filter(
      (b) =>
        b.shotId === source.shotId &&
        b.kind === 'subtitle' &&
        b.character === source.character &&
        !b.locked,
    );
    for (const b of targets) {
      Object.assign(b.style, patch);
    }
    this.save();
    this.emit('blocks-changed');
    return targets.length;
  }

  // ---------- 时间轴(功能 6) ----------
  /** 拖动块起止帧,clamp 到合法范围;返回是否与分镜边界冲突 */
  trimBlock(id: string, edge: 'start' | 'end' | 'move', frame: number, live = false): boolean {
    const block = this.getBlock(id);
    if (!block || block.locked) return block ? this.hasTimelineConflict(block) : false;
    const shot = this.getShot(block.shotId);
    if (!shot) return false;

    if (edge === 'start') {
      block.startFrame = clamp(
        frame,
        shot.startFrame,
        block.endFrame - MIN_BLOCK_DURATION,
      );
    } else if (edge === 'end') {
      block.endFrame = clamp(
        frame,
        block.startFrame + MIN_BLOCK_DURATION,
        shot.endFrame,
      );
    } else {
      const duration = block.endFrame - block.startFrame;
      const start = clamp(frame, shot.startFrame, shot.endFrame - duration);
      block.startFrame = start;
      block.endFrame = start + duration;
    }

    const conflict = this.hasTimelineConflict(block);
    if (live) this.emit('block-live');
    else {
      this.save();
      this.emit('blocks-changed');
    }
    return conflict;
  }

  /** 越过分镜边界(含偏移后的口型区间)即冲突 */
  hasTimelineConflict(block: SubtitleBlock): boolean {
    const shot = this.getShot(block.shotId);
    if (!shot) return true;
    const effStart = block.startFrame + block.offsetFrames;
    const effEnd = block.endFrame + block.offsetFrames;
    return effStart < shot.startFrame || effEnd > shot.endFrame;
  }

  // ---------- 口型偏移与锁定(功能 8) ----------
  nudgeBlock(id: string, deltaFrames: number): void {
    const block = this.getBlock(id);
    if (!block || block.locked) return;
    block.offsetFrames += deltaFrames;
    this.save();
    this.emit('blocks-changed');
  }

  setBlockLocked(id: string, locked: boolean): void {
    const block = this.getBlock(id);
    if (!block) return;
    block.locked = locked;
    this.save();
    this.emit('blocks-changed');
  }

  // ---------- 转场 ----------
  effectiveTransition(block: SubtitleBlock): TransitionConfig {
    if (block.transition) return block.transition;
    return this.getShot(block.shotId)?.transition ?? DEFAULT_TRANSITION;
  }

  setBlockTransition(id: string, transition: TransitionConfig | undefined): void {
    const block = this.getBlock(id);
    if (!block || block.locked) return;
    block.transition = transition;
    this.save();
    this.emit('blocks-changed');
  }

  // ---------- 播放时钟 ----------
  private recalcTotal(): void {
    this.playback.totalFrames = this.project.shots.reduce(
      (max, s) => Math.max(max, s.endFrame),
      0,
    );
    this.playback.currentFrame = clamp(
      this.playback.currentFrame,
      0,
      Math.max(0, this.playback.totalFrames - 1),
    );
  }

  get fps(): number {
    return this.project.fps;
  }

  seek(frame: number): void {
    this.playback.currentFrame = clamp(
      Math.round(frame),
      0,
      Math.max(0, this.playback.totalFrames - 1),
    );
    this.emit('tick');
  }

  play(): void {
    if (this.playback.playing || this.playback.totalFrames === 0) return;
    this.playback.playing = true;
    this.lastTs = 0;
    this.emit('play-state');
    const tick = (ts: number) => {
      if (!this.playback.playing) return;
      if (!this.lastTs) this.lastTs = ts;
      const elapsed = ts - this.lastTs;
      if (elapsed >= 1000 / this.fps) {
        const steps = Math.floor(elapsed / (1000 / this.fps));
        this.lastTs += steps * (1000 / this.fps);
        this.playback.currentFrame += steps;
        if (this.playback.currentFrame >= this.playback.totalFrames) {
          this.playback.currentFrame = 0;
        }
        this.emit('tick');
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop(): void {
    if (!this.playback.playing) return;
    this.playback.playing = false;
    cancelAnimationFrame(this.rafId);
    this.emit('play-state');
  }

  togglePlay(): void {
    this.playback.playing ? this.stop() : this.play();
  }

  // ---------- 工厂 ----------
  createBlock(partial: Partial<SubtitleBlock> & Pick<SubtitleBlock, 'shotId' | 'kind' | 'text'>): SubtitleBlock {
    const shot = this.getShot(partial.shotId)!;
    const styleBase: BlockStyle =
      partial.kind === 'narration'
        ? { ...DEFAULT_STYLE, fontSize: 30, lineHeight: 1.5, color: '#ffe9a8' }
        : partial.kind === 'ui-hint'
          ? { ...DEFAULT_STYLE, fontSize: 24, lineHeight: 1.3, color: '#9be7ff', bold: true }
          : { ...DEFAULT_STYLE };
    const block: SubtitleBlock = {
      id: uid('blk'),
      startFrame: shot.startFrame,
      endFrame: Math.min(shot.endFrame, shot.startFrame + this.fps),
      x: shot.safeMarginX + (shot.width - shot.safeMarginX * 2) * 0.2,
      y: shot.height - shot.safeMarginY - 80,
      width: (shot.width - shot.safeMarginX * 2) * 0.6,
      offsetFrames: 0,
      locked: false,
      maxLines: partial.kind === 'narration' ? 3 : 2,
      ...partial,
      style: { ...styleBase, ...(partial.style ?? {}) },
    };
    return block;
  }

  createShot(partial: Partial<Shot> & Pick<Shot, 'code' | 'name' | 'startFrame' | 'endFrame'>): Shot {
    return {
      id: uid('shot'),
      width: 1920,
      height: 1080,
      safeMarginX: 192,
      safeMarginY: 108,
      camera: 'static',
      cameraAmount: 0.12,
      transition: { ...DEFAULT_TRANSITION },
      ...partial,
    };
  }
}

export const store = new ProjectStore();
