// <sat-export-dialog> 功能9: 展示合成的会商形态图, 提供 PNG 下载。
// 订阅 engine 的 report 事件自动打开; 报告由 core/report.ts 用当前全部结果合成。
import { engine } from '../core/engine';
import { defineComponent, toast } from './common';

class SatExportDialog extends HTMLElement {
  private mask: HTMLDivElement | null = null;
  private img: HTMLImageElement | null = null;
  private unsub: (() => void) | null = null;

  connectedCallback() {
    this.innerHTML = `
      <div class="export-dialog-mask" data-role="mask" role="dialog" aria-modal="true" aria-label="导出形态图预览">
        <div class="export-dialog">
          <div class="dlg-head">
            <span style="font-size:18px">🖼</span>
            <h3>云体形态图(含分块与色阶说明) · 会商导出预览</h3>
            <span style="flex:1"></span>
            <button class="icon-btn" data-act="close" title="关闭">✕</button>
          </div>
          <div class="dlg-body">
            <img data-role="img" alt="导出的云体形态图" />
          </div>
          <div class="dlg-foot">
            <span class="dlg-note">PNG 1680×1180 · 含伪彩底图、分块轮廓清单、色阶节点说明、配准残差与三维缩略图</span>
            <button class="btn" data-act="close2">关闭</button>
            <button class="btn btn-primary" data-act="download">⬇ 下载 PNG</button>
          </div>
        </div>
      </div>`;
    this.mask = this.querySelector<HTMLDivElement>('[data-role="mask"]')!;
    this.img = this.querySelector<HTMLImageElement>('[data-role="img"]')!;
    this.querySelector('[data-act="close"]')!.addEventListener('click', () => this.close());
    this.querySelector('[data-act="close2"]')!.addEventListener('click', () => this.close());
    this.mask.addEventListener('click', (e) => { if (e.target === this.mask) this.close(); });
    this.querySelector('[data-act="download"]')!.addEventListener('click', () => this.download());
    this.unsub = engine.subscribe((e) => {
      if (e === 'report' && engine.reportUrl) this.open(engine.reportUrl);
    });
  }

  disconnectedCallback() { this.unsub?.(); }

  open(url: string) {
    if (this.img) this.img.src = url;
    this.mask?.classList.add('open');
  }
  close() { this.mask?.classList.remove('open'); }

  private download() {
    const url = engine.reportUrl;
    if (!url) { toast('报告尚未生成', 'err'); return; }
    const a = document.createElement('a');
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    a.href = url;
    a.download = `卫星云图形态图_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast('形态图 PNG 已开始下载');
  }
}

defineComponent('sat-export-dialog', SatExportDialog);
