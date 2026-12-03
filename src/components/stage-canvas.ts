import Konva from 'konva';
import { BaseComponent } from './base';
import { store } from '../store';
import {
  AVOIDANCE_THRESHOLD,
  LAYER_Z,
  SNAP_THRESHOLD,
} from '../constants';
import type { BlockKind, Rect, Shot, SubtitleBlock } from '../types';
import { BLOCK_KIND_LABEL, KIND_TO_LAYER } from '../types';
import { BLOCK_PADDING, layoutBlock } from '../block-layout';
import {
  cameraStateAt,
  computeAvoidance,
  estimateBlockHeight,
  isBlockActive,
  isBlockOutOfSafe,
  transitionProgress,
} from '../selectors';
import { safeRectOf, snapToSafe } from '../utils/geometry';

interface BlockNodes {
  group: Konva.Group;
  plate: Konva.Rect;
  text: Konva.Text;
  tag: Konva.Text;
  border: Konva.Rect;
  lockIcon: Konva.Text;
}

const KIND_COLORS: Record<BlockKind, string> = {
  subtitle: '#4a90e2',
  narration: '#d9a441',
  'ui-hint': '#36b5d4',
};

/**
 * 画布舞台(功能 1/2/3/4/7)
 * - 每格镜头生成字幕安全框,块拖入自动吸附
 * - 旁白按宽度标点优先断行(block-layout)
 * - 转场淡入淡出、相机推拉跟随、出安全框标黄
 * - 拖动时层间避让提示
 */
export class StageCanvasComponent extends BaseComponent {
  private stage!: Konva.Stage;
  private bgLayer!: Konva.Layer;
  private blockLayer!: Konva.Layer;
  private guideLayer!: Konva.Layer;
  private fit = 1;
  private nodes = new Map<string, BlockNodes>();
  private container!: HTMLDivElement;
  private hintEl!: HTMLDivElement;
  private resizeObserver?: ResizeObserver;
  private dragHint = '';

  protected initialRender(): void {
    this.innerHTML = `
      <div class="stage-wrap">
        <div class="block-palette">
          <span class="palette-title">拖入画布:</span>
          <button class="chip chip-subtitle" draggable="true" data-new-kind="subtitle">字幕块</button>
          <button class="chip chip-narration" draggable="true" data-new-kind="narration">旁白块</button>
          <button class="chip chip-ui" draggable="true" data-new-kind="ui-hint">UI 提示块</button>
        </div>
        <div class="stage-container"></div>
        <div class="stage-hint" hidden></div>
      </div>
    `;

    this.container = this.querySelector('.stage-container') as HTMLDivElement;
    this.hintEl = this.querySelector('.stage-hint') as HTMLDivElement;

    this.stage = new Konva.Stage({ container: this.container, width: 800, height: 450 });
    this.bgLayer = new Konva.Layer();
    this.blockLayer = new Konva.Layer();
    this.guideLayer = new Konva.Layer();
    this.stage.add(this.bgLayer, this.blockLayer, this.guideLayer);

    this.stage.on('click', (e) => {
      if (e.target === this.stage) store.selectBlock(null);
    });

    this.setupPalette();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    requestAnimationFrame(() => this.resize());
  }

  protected override onConnected(): void {
    const offTick = store.on('tick', () => this.renderBlocks());
    const offLive = store.on('block-live', () => this.renderBlocks());
    this.disposers.push(offTick, offLive);
  }

  public override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.resizeObserver?.disconnect();
    this.stage.destroy();
  }

  // ---------- 尺寸适配 ----------
  private resize(): void {
    const shot = store.selectedShotId ? store.getShot(store.selectedShotId) : undefined;
    const w = this.container.clientWidth || 800;
    const h = this.container.clientHeight || 450;
    this.stage.size({ width: w, height: h });
    const designW = shot?.width ?? 1920;
    const designH = shot?.height ?? 1080;
    this.fit = Math.min(w / designW, h / designH);
    this.renderBackground();
    this.renderBlocks();
  }

  private toDesign(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.container.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this.stageOffsetX()) / this.fit,
      y: (clientY - rect.top - this.stageOffsetY()) / this.fit,
    };
  }

  private stageOffsetX(): number {
    const shot = this.currentShot();
    const designW = shot?.width ?? 1920;
    return (this.stage.width() - designW * this.fit) / 2;
  }
  private stageOffsetY(): number {
    const shot = this.currentShot();
    const designH = shot?.height ?? 1080;
    return (this.stage.height() - designH * this.fit) / 2;
  }

  private currentShot(): Shot | undefined {
    return store.selectedShotId ? store.getShot(store.selectedShotId) : store.project.shots[0];
  }

  // ---------- 新建块面板(功能 1 入口) ----------
  private setupPalette(): void {
    this.addEventListener('dragstart', (e) => {
      const chip = (e.target as HTMLElement).closest<HTMLElement>('[data-new-kind]');
      if (!chip || !e.dataTransfer) return;
      e.dataTransfer.setData('text/new-block', chip.dataset.newKind!);
      e.dataTransfer.effectAllowed = 'copy';
    });

    this.container.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    });

    this.container.addEventListener('drop', (e) => {
      e.preventDefault();
      const kind = e.dataTransfer?.getData('text/new-block') as BlockKind | '';
      if (!kind) return;
      const shot = this.currentShot();
      if (!shot) return;
      const pos = this.toDesign(e.clientX, e.clientY);
      const block = store.createBlock({
        shotId: shot.id,
        kind,
        text: kind === 'narration' ? '双击编辑旁白文本,系统将按画面宽度自动标点断行。' : kind === 'ui-hint' ? '【UI】双击编辑提示内容' : '双击编辑字幕文本',
      });
      block.x = pos.x - block.width / 2;
      block.y = pos.y - 40;
      const snapped = snapToSafe(
        { x: block.x, y: block.y, width: block.width, height: estimateBlockHeight(block) },
        safeRectOf(shot),
        SNAP_THRESHOLD / this.fit,
      );
      block.x = snapped.x;
      block.y = snapped.y;
      store.addBlock(block);
    });
  }

  // ---------- 背景:画面 + 安全框 ----------
  private renderBackground(): void {
    this.bgLayer.destroyChildren();
    const shot = this.currentShot();
    const ox = this.stageOffsetX();
    const oy = this.stageOffsetY();

    if (!shot) {
      const empty = new Konva.Text({
        x: this.stage.width() / 2,
        y: this.stage.height() / 2,
        text: '请先导入分镜表或载入示例',
        fontSize: 20,
        fill: '#8a93a6',
        align: 'center',
      });
      empty.offsetX(empty.width() / 2);
      this.bgLayer.add(empty);
      this.bgLayer.batchDraw();
      return;
    }

    const root = new Konva.Group({ x: ox, y: oy, scaleX: this.fit, scaleY: this.fit });
    this.bgLayer.add(root);

    root.add(new Konva.Rect({
      x: 0, y: 0, width: shot.width, height: shot.height,
      fill: '#141821', stroke: '#3a4356', strokeWidth: 2 / this.fit,
    }));

    const safe = safeRectOf(shot);
    root.add(new Konva.Rect({
      x: safe.x, y: safe.y, width: safe.width, height: safe.height,
      stroke: '#57d9a3', strokeWidth: 3 / this.fit, dash: [16 / this.fit, 10 / this.fit],
      listening: false,
    }));
    const safeLabel = new Konva.Text({
      x: safe.x + 8, y: safe.y + 6,
      text: '字幕安全框', fontSize: 20, fill: '#57d9a3', listening: false,
    });
    root.add(safeLabel);

    // 十字参考线(安全框中线)
    const midLine = (points: number[]) => new Konva.Line({
      points, stroke: '#2c3648', strokeWidth: 1 / this.fit,
      dash: [6 / this.fit, 8 / this.fit], listening: false,
    });
    root.add(midLine([safe.x + safe.width / 2, safe.y, safe.x + safe.width / 2, safe.y + safe.height]));
    root.add(midLine([safe.x, safe.y + safe.height / 2, safe.x + safe.width, safe.y + safe.height / 2]));

    this.bgLayer.batchDraw();
  }

  // ---------- 块渲染 ----------
  protected override onStoreChange(): void {
    // 镜头切换需要重绘背景
    this.renderBackground();
    this.renderBlocks();
  }

  private renderBlocks(): void {
    const shot = this.currentShot();
    this.guideLayer.destroyChildren();
    if (!shot) {
      this.blockLayer.destroyChildren();
      this.nodes.clear();
      this.blockLayer.batchDraw();
      this.guideLayer.batchDraw();
      return;
    }

    const ox = this.stageOffsetX();
    const oy = this.stageOffsetY();
    const frame = store.playback.currentFrame;
    const playing = store.playback.playing;
    const camera = playing ? cameraStateAt(shot, (frame - shot.startFrame) / (shot.endFrame - shot.startFrame)) : { scale: 1, x: 0, y: 0 };
    const blocks = store.blocksOfShot(shot.id).slice().sort(
      (a, b) => LAYER_Z[KIND_TO_LAYER[a.kind]] - LAYER_Z[KIND_TO_LAYER[b.kind]],
    );

    const alive = new Set<string>();
    for (const block of blocks) {
      alive.add(block.id);
      const nodes = this.getOrCreateNodes(block);
      this.updateBlockNodes(block, nodes, shot, camera, frame, playing);
    }
    for (const [id, nodes] of this.nodes) {
      if (!alive.has(id)) {
        nodes.group.destroy();
        this.nodes.delete(id);
      }
    }

    // 拖动中的吸附参考线
    const guides = this.pendingGuides;
    if (guides) {
      const g = new Konva.Group({ x: ox, y: oy, scaleX: this.fit, scaleY: this.fit });
      if (guides.vertical !== undefined) {
        g.add(new Konva.Line({
          points: [guides.vertical, 0, guides.vertical, shot.height],
          stroke: '#ffd54a', strokeWidth: 2 / this.fit, dash: [10 / this.fit, 6 / this.fit],
        }));
      }
      if (guides.horizontal !== undefined) {
        g.add(new Konva.Line({
          points: [0, guides.horizontal, shot.width, guides.horizontal],
          stroke: '#ffd54a', strokeWidth: 2 / this.fit, dash: [10 / this.fit, 6 / this.fit],
        }));
      }
      this.guideLayer.add(g);
    }

    this.blockLayer.batchDraw();
    this.guideLayer.batchDraw();
  }

  private pendingGuides: { vertical?: number; horizontal?: number } | null = null;

  private getOrCreateNodes(block: SubtitleBlock): BlockNodes {
    const existing = this.nodes.get(block.id);
    if (existing) return existing;

    const group = new Konva.Group({ draggable: !block.locked });
    const plate = new Konva.Rect({
      cornerRadius: 8, fillEnabled: true, fill: 'rgba(18,24,36,0.72)',
      strokeEnabled: false,
    });
    const text = new Konva.Text({
      fontFamily: block.style.fontFamily,
      fill: block.style.color,
      align: 'center',
      width: block.width - BLOCK_PADDING * 2,
      x: BLOCK_PADDING,
      y: BLOCK_PADDING,
    });
    const tag = new Konva.Text({ fontSize: 16, fill: KIND_COLORS[block.kind], y: -24 });
    const border = new Konva.Rect({ cornerRadius: 8, stroke: KIND_COLORS[block.kind], strokeWidth: 2 });
    const lockIcon = new Konva.Text({ fontSize: 18, fill: '#ff8f8f', text: '🔒' });

    group.add(plate, text, tag, border, lockIcon);
    this.blockLayer.add(group);

    group.on('dragstart', () => this.onDragStart(block));
    group.on('dragmove', () => this.onDragMove(block, group));
    group.on('dragend', () => this.onDragEnd(block));
    group.on('dblclick dbltap', () => this.editText(block));
    group.on('click tap', () => store.selectBlock(block.id));

    const nodes = { group, plate, text, tag, border, lockIcon };
    this.nodes.set(block.id, nodes);
    return nodes;
  }

  private updateBlockNodes(
    block: SubtitleBlock,
    nodes: BlockNodes,
    shot: Shot,
    camera: { scale: number; x: number; y: number },
    frame: number,
    playing: boolean,
  ): void {
    const layout = layoutBlock(block);
    const { group, plate, text, tag, border, lockIcon } = nodes;
    const ox = this.stageOffsetX();
    const oy = this.stageOffsetY();

    // 相机变换作用在整个块组上(功能 7:字幕随镜头推拉位移)
    group.position({
      x: ox + (camera.x + block.x * camera.scale) * this.fit,
      y: oy + (camera.y + block.y * camera.scale) * this.fit,
    });
    group.scale({ x: camera.scale * this.fit, y: camera.scale * this.fit });
    group.draggable(!block.locked && !playing);

    text.width(block.width - BLOCK_PADDING * 2);
    text.text(layout.wrap.lines.join('\n'));
    text.fontSize(block.style.fontSize);
    text.fontStyle(block.style.bold ? 'bold' : 'normal');
    text.lineHeight(block.style.lineHeight);
    text.fill(block.style.color);
    text.fontFamily(block.style.fontFamily);

    plate.width(block.width);
    plate.height(layout.height);
    border.width(block.width);
    border.height(layout.height);

    const kindLabel = BLOCK_KIND_LABEL[block.kind];
    tag.text(block.character ? `${kindLabel} · ${block.character}` : kindLabel);
    tag.y(-24);
    lockIcon.visible(block.locked);
    lockIcon.position({ x: block.width - 26, y: -26 });

    // 转场:透明度 + 位移(功能 3)
    const effFrame = frame - block.offsetFrames;
    const active = isBlockActive(block, frame);
    const transition = store.effectiveTransition(block);
    const t = playing && active
      ? transitionProgress(block, transition, effFrame)
      : { opacity: 1, offsetX: 0, offsetY: 0, scale: 1 };
    group.opacity(playing && !active ? 0 : t.opacity);
    // 播放中不可见的块不拦截指针,避免选到"隐身块"
    group.listening(playing ? active : true);
    text.y(BLOCK_PADDING + t.offsetY);
    plate.y(t.offsetY);
    group.scale({
      x: camera.scale * this.fit * t.scale,
      y: camera.scale * this.fit * t.scale,
    });

    // 选中描边 / 冲突红边 / 出安全框黄边(功能 6、7)
    const selected = store.selectedBlockId === block.id;
    const timelineConflict = store.hasTimelineConflict(block);
    const outOfSafe = playing && isBlockOutOfSafe(block, shot, camera);

    border.strokeWidth(selected ? 4 : 2);
    if (timelineConflict) {
      border.stroke('#ff4d4f');
      border.dash([12, 6]);
    } else if (outOfSafe) {
      border.stroke('#ffd54a');
      border.dash([12, 6]);
    } else {
      border.stroke(KIND_COLORS[block.kind]);
      border.dash(selected ? [10, 6] : []);
    }
    if (selected) plate.fill('rgba(74,144,226,0.22)');
    else plate.fill('rgba(18,24,36,0.72)');
  }

  // ---------- 拖拽:吸附 + 避让(功能 1、4) ----------
  private onDragStart(block: SubtitleBlock): void {
    store.selectBlock(block.id);
    this.dragHint = '';
  }

  private onDragMove(block: SubtitleBlock, group: Konva.Group): void {
    const shot = this.currentShot();
    if (!shot) return;
    // group 位置含 fit/camera 缩放,反算回设计坐标
    const designX = (group.x() - this.stageOffsetX()) / this.fit;
    const designY = (group.y() - this.stageOffsetY()) / this.fit;
    const layout = layoutBlock(block);
    const rect: Rect = { x: designX, y: designY, width: block.width, height: layout.height };

    const snapped = snapToSafe(rect, safeRectOf(shot), SNAP_THRESHOLD / this.fit);
    this.pendingGuides = { vertical: snapped.vertical, horizontal: snapped.horizontal };

    const finalRect: Rect = { ...rect, x: snapped.x, y: snapped.y };
    const siblings = store.blocksOfShot(shot.id);
    const hints = computeAvoidance(block, finalRect, siblings, AVOIDANCE_THRESHOLD / this.fit);

    store.patchBlockLive(block.id, { x: snapped.x, y: snapped.y });

    if (hints.length > 0) {
      this.dragHint = hints.map((h) => h.message).join(' ｜ ');
      this.showHint(this.dragHint, hints.some((h) => h.overlaps));
      // 重叠者在 guide 层画红框提示
      this.renderOverlapGuides(shot, hints, siblings);
    } else {
      this.hideHint();
      this.dragHint = '';
    }
  }

  private renderOverlapGuides(
    shot: Shot,
    hints: ReturnType<typeof computeAvoidance>,
    siblings: SubtitleBlock[],
  ): void {
    const ox = this.stageOffsetX();
    const oy = this.stageOffsetY();
    const g = new Konva.Group({ x: ox, y: oy, scaleX: this.fit, scaleY: this.fit });
    for (const hint of hints) {
      const other = siblings.find((b) => b.id === hint.otherId);
      if (!other) continue;
      const h = layoutBlock(other).height;
      g.add(new Konva.Rect({
        x: other.x, y: other.y, width: other.width, height: h,
        stroke: hint.overlaps ? '#ff4d4f' : '#ffd54a',
        strokeWidth: 3 / this.fit,
        dash: [10 / this.fit, 6 / this.fit],
        listening: false,
      }));
    }
    this.guideLayer.add(g);
    void shot;
  }

  private onDragEnd(block: SubtitleBlock): void {
    this.pendingGuides = null;
    this.hideHint();
    store.endLiveEdit();
    void block;
  }

  private showHint(message: string, danger: boolean): void {
    this.hintEl.hidden = false;
    this.hintEl.textContent = message;
    this.hintEl.classList.toggle('danger', danger);
  }
  private hideHint(): void {
    this.hintEl.hidden = true;
  }

  // ---------- 双击编辑文本 ----------
  private editText(block: SubtitleBlock): void {
    if (block.locked) return;
    const text = window.prompt('编辑文本(旁白会自动按宽度断行,最多三行):', block.text);
    if (text !== null && text.trim()) {
      store.updateBlock(block.id, { text: text.trim() });
    }
  }
}
