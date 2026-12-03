// <sat-section-view> 功能8: 沿切面绘制贴图采样条 + 云体内部结构剖面(亮温廓线/
// 分层填充/块分界), 点击或悬停剖面联动选中同一云块, 与地图切面线、三维剖切同步。
import { engine } from '../core/engine';
import { defineComponent } from './common';
import { DATA_W, DATA_H, PX_KM } from '../core/synth';
import { cutChord } from '../core/segment';
import { mapTempToColor } from '../core/colormap';
import { clamp, hash2 } from '../core/rng';

const N_SAMPLES = 280;

function btToKm(t: number): number {
  return clamp((296 - t) / 7.1, 0.6, 15.8);
}

class SatSectionView extends HTMLElement {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private unsub: (() => void) | null = null;
  private ro: ResizeObserver | null = null;
  private raf = 0;
  private hoverI = -1;
  private dpr = 1;

  connectedCallback() {
    this.innerHTML = `
      <section class="card section-card" data-testid="section-card">
        <div class="card-head">
          <span class="title">8 · 切面 A—A′:贴图与云体内部结构对应</span>
          <span class="spacer"></span>
          <span class="chip" data-role="readout-chip">移动/点击剖面可联动云块</span>
        </div>
        <div class="card-body">
          <div class="section-canvas-wrap" data-role="wrap">
            <canvas data-role="canvas" data-testid="section-canvas"></canvas>
          </div>
          <div class="slice-controls">
            <label class="ctrl">方向角
              <input type="range" min="0" max="180" step="1" value="18" data-role="angle" />
              <span class="val" data-role="angle-val">18°</span>
            </label>
            <label class="ctrl">切面位置
              <input type="range" min="0" max="100" step="1" value="50" data-role="pos" />
              <span class="val" data-role="pos-val">50%</span>
            </label>
            <button class="btn btn-sm" data-angle="0">东西向</button>
            <button class="btn btn-sm" data-angle="90">南北向</button>
            <button class="btn btn-sm" data-angle="35">斜切35°</button>
            <label class="switch"><input type="checkbox" data-role="clip3d" /><span class="track"></span>三维剖切</label>
            <span style="flex:1"></span>
            <span class="ctrl" data-role="readout" style="font-family:var(--mono);color:var(--cyan)"></span>
          </div>
        </div>
      </section>`;

    this.canvas = this.querySelector<HTMLCanvasElement>('[data-role="canvas"]')!;
    this.ctx = this.canvas.getContext('2d');
    const wrap = this.querySelector<HTMLElement>('[data-role="wrap"]')!;

    const angle = this.querySelector<HTMLInputElement>('[data-role="angle"]')!;
    const pos = this.querySelector<HTMLInputElement>('[data-role="pos"]')!;
    const clip = this.querySelector<HTMLInputElement>('[data-role="clip3d"]')!;
    angle.addEventListener('input', () => {
      this.querySelector('[data-role="angle-val"]')!.textContent = `${angle.value}°`;
      engine.setSlice({ angleDeg: +angle.value });
    });
    pos.addEventListener('input', () => {
      this.querySelector('[data-role="pos-val"]')!.textContent = `${pos.value}%`;
      engine.setSlice({ pos: +pos.value / 100 });
    });
    clip.addEventListener('change', () => engine.setSlice({ clip3d: clip.checked }));
    this.querySelectorAll<HTMLButtonElement>('button[data-angle]').forEach((b) => {
      b.addEventListener('click', () => {
        const a = +b.dataset.angle!;
        angle.value = String(a);
        this.querySelector('[data-role="angle-val"]')!.textContent = `${a}°`;
        engine.setSlice({ angleDeg: a });
      });
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const i = this.indexFromEvent(e);
      this.hoverI = i;
      this.scheduleDraw();
      this.updateReadout(i);
    });
    this.canvas.addEventListener('pointerleave', () => { this.hoverI = -1; this.updateReadout(-1); this.scheduleDraw(); });
    this.canvas.addEventListener('click', (e) => {
      const i = this.indexFromEvent(e);
      const id = this.blockIdAt(i);
      if (id) engine.selectBlock(engine.selectedId === id ? null : id);
    });

    this.ro = new ResizeObserver(() => this.resizeAndDraw());
    this.ro.observe(wrap);
    this.unsub = engine.subscribe((e) => {
      if (['ready', 'colormap', 'blocks', 'select', 'slice'].includes(e)) {
        if (e === 'slice') this.syncControls();
        this.scheduleDraw();
      }
    });
    this.resizeAndDraw();
  }

  disconnectedCallback() {
    this.unsub?.();
    this.ro?.disconnect();
    cancelAnimationFrame(this.raf);
  }

  private syncControls() {
    const angle = this.querySelector<HTMLInputElement>('[data-role="angle"]');
    if (angle && document.activeElement !== angle) angle.value = String(engine.slice.angleDeg);
    this.querySelector('[data-role="angle-val"]')!.textContent = `${engine.slice.angleDeg}°`;
    const pos = this.querySelector<HTMLInputElement>('[data-role="pos"]');
    const pct = Math.round(engine.slice.pos * 100);
    if (pos && document.activeElement !== pos) pos.value = String(pct);
    this.querySelector('[data-role="pos-val"]')!.textContent = `${pct}%`;
    const clip = this.querySelector<HTMLInputElement>('[data-role="clip3d"]');
    if (clip) clip.checked = engine.slice.clip3d;
  }

  private resizeAndDraw() {
    if (!this.canvas) return;
    const wrap = this.canvas.parentElement!;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = wrap.clientWidth, h = wrap.clientHeight;
    this.canvas.width = Math.max(50, Math.round(w * this.dpr));
    this.canvas.height = Math.max(50, Math.round(h * this.dpr));
    this.scheduleDraw();
  }

  private scheduleDraw() {
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(() => this.draw());
  }

  private sampleAt(i: number): { x: number; y: number; bt: number; blockIndex: number } {
    const c = cutChord(DATA_W, DATA_H, engine.slice.angleDeg, engine.slice.pos);
    const t = i / (N_SAMPLES - 1);
    const gx = c.x0 + (c.x1 - c.x0) * t;
    const gy = c.y0 + (c.y1 - c.y0) * t;
    const d = engine.bt!;
    // 最近邻取亮温/标签(剖面展示足够)
    const ix = clamp(Math.round(gx), 0, DATA_W - 1), iy = clamp(Math.round(gy), 0, DATA_H - 1);
    const bt = d[iy * DATA_W + ix];
    const bi = engine.labelGrid ? engine.labelGrid[iy * DATA_W + ix] - 1 : -1;
    return { x: gx, y: gy, bt, blockIndex: bi };
  }

  private blockIdAt(i: number): string | null {
    if (i < 0) return null;
    const { blockIndex } = this.sampleAt(i);
    return blockIndex >= 0 ? engine.blocks[blockIndex]?.id ?? null : null;
  }

  private indexFromEvent(e: PointerEvent | MouseEvent): number {
    const rect = this.canvas!.getBoundingClientRect();
    const padL = 46, padR = 14;
    const w = rect.width;
    const fx = (e.clientX - rect.left - padL) / (w - padL - padR);
    return clamp(Math.round(fx * (N_SAMPLES - 1)), 0, N_SAMPLES - 1);
  }

  private updateReadout(i: number) {
    const el = this.querySelector<HTMLElement>('[data-role="readout"]');
    if (!el) return;
    if (i < 0 || !engine.bt) { el.textContent = ''; return; }
    const s = this.sampleAt(i);
    const km = (i / (N_SAMPLES - 1)) * cutChord(DATA_W, DATA_H, engine.slice.angleDeg, engine.slice.pos).lenCells * PX_KM;
    const bid = s.blockIndex >= 0 ? engine.blocks[s.blockIndex]?.id : '无分块';
    el.textContent = `距起点 ${km.toFixed(0)}km · BT ${s.bt.toFixed(1)}K · ${bid}`;
  }

  private draw() {
    const ctx = this.ctx;
    const canvas = this.canvas;
    if (!ctx || !canvas || !engine.bt) return;
    const W = canvas.width / this.dpr, H = canvas.height / this.dpr;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const padL = 46, padR = 14, stripY = 6, stripH = 12, plotTop = 30, plotBot = H - 36;
    const plotW = W - padL - padR;
    const plotH = plotBot - plotTop;
    const xOf = (i: number) => padL + (i / (N_SAMPLES - 1)) * plotW;
    const yKm = (km: number) => plotBot - clamp(km / 16, 0, 1) * plotH;

    // 背景
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#081226'); bg.addColorStop(1, '#050b18');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    const samples = Array.from({ length: N_SAMPLES }, (_, i) => this.sampleAt(i));

    // 网格 + 高度轴
    ctx.font = '10px Consolas,monospace';
    ctx.textBaseline = 'middle';
    for (let km = 0; km <= 16; km += 4) {
      const y = yKm(km);
      ctx.strokeStyle = 'rgba(46,74,120,0.35)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
      ctx.fillStyle = '#5f759c'; ctx.textAlign = 'right';
      ctx.fillText(`${km}km`, padL - 6, y);
    }
    // 右侧亮温轴(右对齐避免超出画布)
    ctx.textAlign = 'right';
    for (const t of [200, 220, 240, 260, 280]) {
      const y = yKm(btToKm(t));
      ctx.fillStyle = '#7f9cc9';
      ctx.fillText(`${t}K`, W - 3, y);
    }
    // 底部距离轴
    const chordInfo = cutChord(DATA_W, DATA_H, engine.slice.angleDeg, engine.slice.pos);
    const totalKm = chordInfo.lenCells * PX_KM;
    ctx.textAlign = 'center'; ctx.fillStyle = '#5f759c';
    for (let k = 0; k <= 4; k++) {
      const x = padL + (k / 4) * plotW;
      ctx.fillText(`${((totalKm * k) / 4).toFixed(0)}`, x, plotBot + 13);
    }
    ctx.fillText('沿切面距离(km)', padL + plotW / 2, H - 7);

    // 顶部贴图采样条(与色阶一致的伪彩)
    for (let i = 0; i < N_SAMPLES; i++) {
      const [r, g, b] = mapTempToColor(samples[i].bt, engine.stops);
      ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
      ctx.fillRect(xOf(i), stripY, plotW / N_SAMPLES + 1, stripH);
    }
    ctx.strokeStyle = 'rgba(148,197,255,0.4)'; ctx.strokeRect(padL + 0.5, stripY + 0.5, plotW - 1, stripH - 1);
    ctx.fillStyle = '#9fdcff'; ctx.textAlign = 'left'; ctx.font = '10px "Microsoft YaHei",sans-serif';
    ctx.fillText('切面贴图采样(伪彩)', padL + 4, stripY + stripH + 8);

    // 分块底色带 + 边界
    const runs: { bi: number; i0: number; i1: number }[] = [];
    for (let i = 0; i < N_SAMPLES; i++) {
      const bi = samples[i].blockIndex;
      const last = runs[runs.length - 1];
      if (last && last.bi === bi && bi >= 0) last.i1 = i;
      else if (bi >= 0) runs.push({ bi, i0: i, i1: i });
    }
    const sel = engine.selectedId;
    for (const run of runs) {
      const b = engine.blocks[run.bi];
      if (!b) continue;
      const x0 = xOf(run.i0), x1 = xOf(run.i1);
      const active = b.id === sel;
      ctx.fillStyle = b.color;
      ctx.globalAlpha = active ? 0.22 : 0.09;
      ctx.fillRect(x0, plotTop, Math.max(2, x1 - x0), plotBot - plotTop);
      ctx.globalAlpha = 1;
      // 块边界竖线
      ctx.strokeStyle = b.color; ctx.lineWidth = active ? 2.2 : 1;
      ctx.setLineDash(active ? [] : [4, 3]);
      ctx.beginPath(); ctx.moveTo(x0, plotTop); ctx.lineTo(x0, plotBot); ctx.stroke();
      ctx.setLineDash([]);
      // 块标签
      if (x1 - x0 > 46) {
        ctx.font = 'bold 10px "Microsoft YaHei",sans-serif';
        const label = b.id;
        const tw = ctx.measureText(label).width;
        const lx = (x0 + x1) / 2 - tw / 2;
        ctx.fillStyle = 'rgba(6,12,28,0.85)';
        roundRectPath(ctx, lx - 5, plotTop + 2, tw + 10, 15, 4); ctx.fill();
        ctx.strokeStyle = b.color; ctx.lineWidth = 1; roundRectPath(ctx, lx - 5, plotTop + 2, tw + 10, 15, 4); ctx.stroke();
        ctx.fillStyle = b.color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(label, (x0 + x1) / 2, plotTop + 10);
      }
    }

    // 云体内部柱体(顶色=伪彩, 向下压暗模拟内部)
    const baseY = yKm(1.4);
    const colW = plotW / N_SAMPLES;
    for (let i = 0; i < N_SAMPLES; i++) {
      const s = samples[i];
      const topY = yKm(btToKm(s.bt));
      const [r, g, b] = mapTempToColor(s.bt, engine.stops);
      const grad = ctx.createLinearGradient(0, topY, 0, baseY);
      grad.addColorStop(0, `rgb(${r | 0},${g | 0},${b | 0})`);
      grad.addColorStop(0.55, `rgb(${(r * 0.42) | 0},${(g * 0.5) | 0},${(b * 0.62) | 0})`);
      grad.addColorStop(1, 'rgba(8,16,34,0.95)');
      ctx.fillStyle = grad;
      ctx.fillRect(xOf(i) - colW * 0.5, topY, colW + 0.8, baseY - topY);
      // 内部纹理层(确定性横纹扰动)
      const hsh = hash2(i, 7, 91);
      if (hsh > 0.55) {
        ctx.fillStyle = `rgba(180,220,255,${0.05 + hsh * 0.08})`;
        const ly = topY + (baseY - topY) * (0.3 + hsh * 0.5);
        ctx.fillRect(xOf(i) - colW * 0.5, ly, colW + 0.8, 1.2);
      }
    }

    // 亮温廓线(云顶)
    ctx.beginPath();
    samples.forEach((s, i) => {
      const y = yKm(btToKm(s.bt));
      if (i === 0) ctx.moveTo(xOf(i), y); else ctx.lineTo(xOf(i), y);
    });
    ctx.strokeStyle = '#67e8f9'; ctx.lineWidth = 1.8;
    ctx.shadowColor = 'rgba(103,232,249,0.8)'; ctx.shadowBlur = 6;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // 选中块整体框
    if (sel) {
      const run = runs.find((r) => engine.blocks[r.bi]?.id === sel);
      if (run) {
        const b = engine.blocks[run.bi];
        ctx.strokeStyle = b.color; ctx.lineWidth = 2;
        ctx.strokeRect(xOf(run.i0) - 1, plotTop - 1, xOf(run.i1) - xOf(run.i0) + 2, plotBot - plotTop + 2);
      }
    }

    // 悬停十字线
    if (this.hoverI >= 0) {
      const x = xOf(this.hoverI);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(x, plotTop); ctx.lineTo(x, plotBot); ctx.stroke();
      ctx.setLineDash([]);
      const s = samples[this.hoverI];
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(x, yKm(btToKm(s.bt)), 3.5, 0, Math.PI * 2); ctx.fill();
    }

    // 轴标题
    ctx.fillStyle = '#7f9cc9'; ctx.font = '10px "Microsoft YaHei",sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('高度', 6, plotTop + 4);
  }
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

defineComponent('sat-section-view', SatSectionView);
