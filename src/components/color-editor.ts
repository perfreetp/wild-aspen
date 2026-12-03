// <sat-color-editor> 功能2: 分段色阶节点拖动(水平改亮温位置)、节点改色/增删、
// 预设色阶; 色条用与内核一致的 smoothstep 密采样, 手柄与色条同一温度轴, 拖动实时重映射。
import { engine } from '../core/engine';
import { defineComponent, toast } from './common';
import { mapTempToColor } from '../core/colormap';
import { COLORMAP_PRESETS } from '../core/colormap';
import type { ColorStop } from '../core/types';

const T_MIN = 188;
const T_MAX = 306;
const AXIS = T_MAX - T_MIN;

class SatColorEditor extends HTMLElement {
  private unsub: (() => void) | null = null;
  private selectedId: string | null = null;
  private track: HTMLElement | null = null;
  private draggingId: string | null = null;

  connectedCallback() {
    this.innerHTML = `
      <section class="card" data-testid="color-editor">
        <div class="card-head">
          <span class="title">2 · 亮温分段色阶</span>
          <span class="spacer"></span>
          <button class="btn btn-sm" data-act="add">＋节点</button>
        </div>
        <div class="card-body">
          <div class="cs-track-wrap" data-role="track-wrap">
            <div class="cs-gradient" data-role="gradient"></div>
            <div data-role="handles"></div>
          </div>
          <div class="cs-node-edit" data-role="node-edit">
            <span class="node-info">点击节点选中, 左右拖动调整温度边界</span>
          </div>
          <div class="preset-row" data-role="presets"></div>
        </div>
      </section>`;

    this.track = this.querySelector('[data-role="track-wrap"]');
    this.querySelector('[data-act="add"]')!.addEventListener('click', () => {
      const id = engine.addStop();
      this.selectedId = id;
      this.sync();
      toast('已在最大间隔处添加色阶节点');
    });
    const presets = this.querySelector('[data-role="presets"]')!;
    presets.innerHTML = COLORMAP_PRESETS.map((p) => `<button class="preset-btn" data-preset="${p.id}">${p.name}</button>`).join('');
    presets.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = COLORMAP_PRESETS.find((x) => x.id === (btn as HTMLElement).dataset.preset)!;
        engine.applyPreset(p.stops);
        this.selectedId = engine.stops[Math.min(4, engine.stops.length - 1)].id;
        presets.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.sync();
        toast(`已应用色阶预设: ${p.name}`);
      });
    });

    this.bindTrackDrag();
    this.unsub = engine.subscribe((e) => { if (e === 'colormap') this.sync(); });
    this.sync();
  }

  disconnectedCallback() { this.unsub?.(); }

  private gradientCssFixed(): string {
    const parts: string[] = [];
    const N = 80;
    for (let i = 0; i <= N; i++) {
      const t = T_MIN + (i / N) * AXIS;
      const [r, g, b] = mapTempToColor(t, engine.stops);
      parts.push(`rgb(${r | 0},${g | 0},${b | 0}) ${((i / N) * 100).toFixed(2)}%`);
    }
    return `linear-gradient(90deg, ${parts.join(',')})`;
  }

  private tToPct(t: number): number { return ((t - T_MIN) / AXIS) * 100; }

  private sync() {
    const grad = this.querySelector<HTMLElement>('[data-role="gradient"]')!;
    grad.style.background = this.gradientCssFixed();
    const host = this.querySelector<HTMLElement>('[data-role="handles"]')!;
    const stops = [...engine.stops].sort((a, b) => a.t - b.t);
    // 重建手柄(拖动中不重建正在拖的节点, 避免丢指针)
    const dragging = this.draggingId;
    host.innerHTML = '';
    for (const s of stops) {
      const handle = document.createElement('div');
      handle.className = `cs-handle${s.id === this.selectedId ? ' selected' : ''}`;
      handle.dataset.id = s.id;
      handle.style.left = `${this.tToPct(s.t)}%`;
      handle.tabIndex = 0;
      handle.setAttribute('role', 'slider');
      handle.setAttribute('aria-label', `色阶节点 ${s.t}K`);
      handle.title = `${s.t.toFixed(1)} K · ${s.color} (拖动调整)`;
      const label = document.createElement('span');
      label.className = 'cs-tick-label';
      label.style.left = `${this.tToPct(s.t)}%`;
      label.textContent = s.t.toFixed(0);
      host.appendChild(handle);
      host.appendChild(label);
      if (s.id === dragging) { /* 保持引用即可, 位置由下次事件同步 */ }
      handle.addEventListener('pointerdown', (e) => this.startDrag(e, s.id));
      handle.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          const step = e.shiftKey ? 5 : 1;
          this.selectedId = s.id;
          engine.setStopT(s.id, s.t + (e.key === 'ArrowRight' ? step : -step));
        }
      });
    }
    this.syncNodeEdit();
  }

  private syncNodeEdit() {
    const box = this.querySelector<HTMLElement>('[data-role="node-edit"]')!;
    const s: ColorStop | undefined = engine.stops.find((x) => x.id === this.selectedId);
    if (!s) {
      box.innerHTML = `<span class="node-info">点击节点选中, 左右拖动调整温度边界; 段间平滑过渡</span>`;
      return;
    }
    box.innerHTML = `
      <span class="node-info">节点 <b data-role="ne-t">${s.t.toFixed(1)} K</b></span>
      <input type="color" data-role="ne-color" value="${s.color}" title="节点颜色" />
      <input type="number" data-role="ne-num" min="${T_MIN}" max="${T_MAX}" step="0.5" value="${s.t.toFixed(1)}" style="width:74px" title="节点温度(K)" />
      <button class="btn btn-sm" data-act="del-node">删除节点</button>`;
    box.querySelector<HTMLInputElement>('[data-role="ne-color"]')!.addEventListener('input', (e) => {
      engine.setStopColor(s.id, (e.target as HTMLInputElement).value);
    });
    box.querySelector<HTMLInputElement>('[data-role="ne-num"]')!.addEventListener('change', (e) => {
      const v = parseFloat((e.target as HTMLInputElement).value);
      if (!Number.isNaN(v)) engine.setStopT(s.id, v);
    });
    box.querySelector('[data-act="del-node"]')!.addEventListener('click', () => {
      if (engine.stops.length <= 3) { toast('至少保留 3 个色阶节点', 'err'); return; }
      engine.removeStop(s.id);
      this.selectedId = null;
      this.sync();
    });
  }

  private bindTrackDrag() {
    // 窗口级移动/释放, 保证拖出手柄也连续
    window.addEventListener('pointermove', (e) => {
      if (!this.draggingId || !this.track) return;
      const rect = this.track.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const t = T_MIN + frac * AXIS;
      engine.setStopT(this.draggingId, t);
    });
    window.addEventListener('pointerup', () => { this.draggingId = null; });
    window.addEventListener('pointercancel', () => { this.draggingId = null; });
  }

  private startDrag(e: PointerEvent, id: string) {
    e.preventDefault();
    e.stopPropagation();
    this.selectedId = id;
    this.draggingId = id;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    this.syncNodeEdit();
    // 拖动中只更新选中样式, 位置由 engine colormap 事件 -> sync 重建
    this.querySelectorAll('.cs-handle').forEach((h) => h.classList.toggle('selected', (h as HTMLElement).dataset.id === id));
  }
}

defineComponent('sat-color-editor', SatColorEditor);
