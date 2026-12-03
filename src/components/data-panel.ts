// <sat-data-panel> 功能1: 双通道载入、投影配准结果、残差统计与残差向量图、处理日志。
import { engine } from '../core/engine';
import { defineComponent, toast, fmt } from './common';
import type { RegResult } from '../core/types';

class SatDataPanel extends HTMLElement {
  private unsub: (() => void) | null = null;
  private fileInput: HTMLInputElement | null = null;

  connectedCallback() {
    this.innerHTML = `
      <section class="card" data-testid="data-panel">
        <div class="card-head">
          <span class="title">1 · 通道载入与投影配准</span>
          <span class="spacer"></span>
          <button class="btn btn-sm" data-act="reload" title="重新生成并载入内置示例双通道数据">↻ 重新载入</button>
          <button class="btn btn-sm btn-primary" data-act="import">导入JSON</button>
          <input type="file" accept=".json,application/json" hidden data-role="file" />
        </div>
        <div class="card-body">
          <div class="channel-card" data-role="ir-card">
            <div class="ch-row">
              <div class="ch-badge ir">IR</div>
              <div style="min-width:0">
                <div class="ch-name" data-role="ir-name">红外亮温通道载入中…</div>
                <div class="ch-meta" data-role="ir-meta">—</div>
              </div>
            </div>
          </div>
          <div class="channel-card" data-role="vis-card">
            <div class="ch-row">
              <div class="ch-badge vis">VIS</div>
              <div style="min-width:0">
                <div class="ch-name" data-role="vis-name">可见光反照率通道载入中…</div>
                <div class="ch-meta" data-role="vis-meta">—</div>
              </div>
            </div>
          </div>
          <div class="stat-grid">
            <div class="stat accent"><div class="k">配准残差 RMS</div><div class="v" data-role="rms">—</div></div>
            <div class="stat"><div class="k">最大检查点残差</div><div class="v" data-role="max">—</div></div>
            <div class="stat warn"><div class="k">配准前 RMS</div><div class="v" data-role="before">—</div></div>
            <div class="stat good"><div class="k">梯度结构相关 NCC</div><div class="v" data-role="ncc">—</div></div>
          </div>
          <div class="reg-vector-wrap" title="控制点配准残差向量(残差放大20倍)">
            <svg data-role="residual-svg" viewBox="0 0 240 180" preserveAspectRatio="xMidYMid meet"></svg>
          </div>
          <div class="field-label" style="margin-top:8px"><span>配准处理日志</span><span data-role="log-count"></span></div>
          <div class="log-box" data-role="log"></div>
        </div>
      </section>`;

    this.fileInput = this.querySelector<HTMLInputElement>('[data-role="file"]');
    this.querySelector('[data-act="reload"]')!.addEventListener('click', async (e) => {
      const btn = e.currentTarget as HTMLButtonElement;
      btn.disabled = true; btn.textContent = '载入中…';
      try { await engine.loadDemo(); toast('示例双通道数据已重新载入并完成配准'); }
      catch (err) { toast(`载入失败: ${(err as Error).message}`, 'err'); }
      finally { btn.disabled = false; btn.textContent = '↻ 重新载入'; }
    });
    this.querySelector('[data-act="import"]')!.addEventListener('click', () => this.fileInput!.click());
    this.fileInput!.addEventListener('change', async () => {
      const f = this.fileInput!.files?.[0];
      if (!f) return;
      try { await engine.importJson(f); toast(`已导入 ${f.name} 并完成处理`); }
      catch (err) { toast(`导入失败: ${(err as Error).message}`, 'err'); }
      this.fileInput!.value = '';
    });

    this.unsub = engine.subscribe((e) => {
      if (e === 'ready' || e === 'log' || e === 'status') this.render();
    });
    this.render();
  }

  disconnectedCallback() { this.unsub?.(); }

  private rangeText(r: [number, number] | null, unit: string): string {
    if (!r) return '—';
    if (unit === 'K') return `亮温 ${r[0].toFixed(1)} ~ ${r[1].toFixed(1)} K`;
    return `反照率 ${r[0].toFixed(2)} ~ ${r[1].toFixed(2)}`;
  }

  private renderResidualSvg(reg: RegResult | null) {
    const svg = this.querySelector<SVGSVGElement>('[data-role="residual-svg"]')!;
    if (!reg) {
      svg.innerHTML = `<text x="120" y="92" text-anchor="middle" fill="#5f759c" font-size="11">导入数据未提供控制点,按投影头对齐</text>`;
      return;
    }
    const S = 180 / 180; // 网格高 180 -> viewBox 高 180
    const exag = 20;
    let inner = `
      <rect x="0" y="0" width="240" height="180" fill="#070f20"/>
      ${[0, 60, 120, 180, 240].map((x) => `<line x1="${x}" y1="0" x2="${x}" y2="180" stroke="#16294a" stroke-width="0.6"/>`).join('')}
      ${[0, 45, 90, 135, 180].map((y) => `<line x1="0" y1="${y}" x2="240" y2="${y}" stroke="#16294a" stroke-width="0.6"/>`).join('')}
      <text x="6" y="14" fill="#5f759c" font-size="9">IR 网格控制点与残差向量(×${exag})</text>`;
    for (const r of reg.gcpResiduals) {
      // 控制点 IR 坐标需要从残差明细拿不到原坐标, 用索引近似不行; 改为在 render 时由 engine.dataset 取
    }
    const ds = engine.dataset;
    const gcps = ds ? ds.gcps : [];
    reg.gcpResiduals.forEach((r, i) => {
      const g = gcps[i];
      if (!g) return;
      const [px, py] = g.ir;
      const x2 = px + r.dxIr * exag;
      const y2 = py + r.dyIr * exag;
      inner += `
        <line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#fbbf24" stroke-width="1.1" opacity="0.9"/>
        <circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="1.8" fill="#fbbf24"/>
        <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="2.6" fill="#38bdf8" stroke="#06121f" stroke-width="0.8"/>`;
    });
    // 比例尺注释
    inner += `<text x="234" y="172" text-anchor="end" fill="#5f759c" font-size="9">RMS ${reg.rmsPx.toFixed(2)}px / ${reg.rmsKm.toFixed(2)}km</text>`;
    svg.innerHTML = inner;
    void S;
  }

  render() {
    const s = engine.snapshot();
    const irName = this.querySelector('[data-role="ir-name"]');
    if (!irName) return;
    irName.textContent = s.irName || '红外亮温通道载入中…';
    this.querySelector('[data-role="ir-meta"]')!.textContent =
      engine.ir ? `${engine.ir.w}×${engine.ir.h} 网格 · ${engine.ir.pxKm}km/px · ${this.rangeText(s.irRange, 'K')}` : '等待数据';
    this.querySelector('[data-role="vis-name"]')!.textContent = s.visName || '可见光反照率通道载入中…';
    this.querySelector('[data-role="vis-meta"]')!.textContent =
      engine.visRaw ? `${engine.visRaw.w}×${engine.visRaw.h} 网格 · ${engine.visRaw.pxKm}km/px · ${this.rangeText(s.visRange, 'A')}` : '等待数据';

    this.querySelector('[data-role="rms"]')!.innerHTML = s.reg
      ? `${fmt(s.reg.rmsKm, 2)}<small>km</small> <span style="font-size:11px;color:var(--muted)">/ ${s.reg.rmsPx.toFixed(2)}px</span>` : '—';
    this.querySelector('[data-role="max"]')!.innerHTML = s.reg
      ? `${fmt(s.reg.maxKm, 2)}<small>km</small> <span style="font-size:11px;color:var(--muted)">/ ${s.reg.maxPx.toFixed(2)}px</span>` : '—';
    this.querySelector('[data-role="before"]')!.innerHTML = s.reg
      ? `${s.reg.beforeRmsPx.toFixed(1)}<small>px</small>` : '—';
    this.querySelector('[data-role="ncc"]')!.textContent = s.reg ? s.reg.ncc.toFixed(3) : '—';

    this.renderResidualSvg(s.reg);

    const log = this.querySelector<HTMLDivElement>('[data-role="log"]')!;
    log.innerHTML = s.log.map((line) => {
      const cls = line.includes('残差 RMS') || line.includes('完成') ? 'log-ok' : line.includes('偏差') ? 'log-warn' : '';
      return `<div class="${cls}">${line.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</div>`;
    }).join('');
    log.scrollTop = log.scrollHeight;
    this.querySelector('[data-role="log-count"]')!.textContent = s.log.length ? `${s.log.length} 条` : '';
  }
}

defineComponent('sat-data-panel', SatDataPanel);
