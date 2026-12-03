// <sat-app> 应用根组件: 三栏工作站布局 + 顶栏状态 + 操作指引 + 启动流程。
// 所有功能面板都是原生 Web Components(自定义元素), 共享同一个 engine 单例。
import { engine } from '../core/engine';
import { defineComponent, toast } from './common';
import './data-panel';
import './color-editor';
import './enhance-panel';
import './block-list';
import './map-view';
import './three-view';
import './section-view';
import './export-dialog';

const HELP_ITEMS: [string, string][] = [
  ['1 载入配准', '左上面板自动载入 IR 亮温与 VIS 反照率双通道, 仿射配准到同一 240×180 网格, 查看残差 RMS 与控制点向量; 也可导入约定 schema 的 JSON。'],
  ['2 色阶拖动', '色阶条上的白色节点可左右拖动改变温度边界, 点选后可改颜色/温度、增删节点或换预设, 低值冷云顶始终走深蓝-青冷色, 段间平滑过渡。'],
  ['3 纹理增强', '调边缘/纹理提亮滑块, 地图上用白色分割线做增强前后擦除对比, 分割线可直接拖。'],
  ['4 云块分块', '调亮温阈值与纹理阈值实时重分割, 列表给出 C01… 编号、云顶最低亮温、面积与贴合偏差。'],
  ['5 轮廓叠加', 'Konva 六层画布按 底图→冷区→轮廓→编号→切面→手柄 顺序合成, 每个块用独立颜色描边, 可用工具条切换图层。'],
  ['6 三维贴图', '伪彩画布作为贴图铺在同源亮温高度场上, 块边界 Tube 与二维轮廓同一坐标, 右侧读数是边界贴合偏差。'],
  ['7 冷值高亮', '调三维面板的冷值阈值, 低温区在三维表面以青色加法高亮, 随轨道旋转始终贴合表面。'],
  ['8 切面联动', '底部剖面沿切面采样贴图色与云体结构, 调方向/位置或点剖面, 同一云块在地图、三维、列表同时高亮; 可开三维剖切。'],
  ['9 导出会商图', '顶栏“导出会商形态图”合成 1680×1180 PNG, 含地图、三维缩略、色阶说明、分块清单与配准参数, 对话框内可下载。'],
];

class SatApp extends HTMLElement {
  private unsub: (() => void) | null = null;

  connectedCallback() {
    this.innerHTML = `
      <header class="app-header">
        <div class="brand">
          <div class="brand-mark" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
              <path d="M12 3l2.2 5.6L20 9.4l-4.5 3.9L17 19l-5-3.2L7 19l1.5-5.7L4 9.4l5.8-.8L12 3z" fill="#e0f2fe"/>
              <circle cx="18.5" cy="5.5" r="1.6" fill="#7dd3fc"/>
            </svg>
          </div>
          <div>
            <h1>卫星云图亮温伪彩与三维云体贴图合成系统</h1>
            <div class="brand-sub">IR Brightness-Temp Pseudocolor · Cloud Block Segmentation · Konva Layer Compositing · WebGL Texture Mapping</div>
          </div>
        </div>
        <div class="header-chips">
          <span class="chip" data-role="status-chip"><span class="dot"></span><span data-role="status-text">正在初始化…</span></span>
          <span class="chip">配准残差 <b data-role="reg-rms" style="color:#7dd3fc;font-family:var(--mono)">—</b></span>
          <span class="chip">云块 <b data-role="block-count" style="color:#fda4af;font-family:var(--mono)">0</b></span>
        </div>
        <div class="header-actions">
          <button class="btn" data-act="help">操作指引</button>
          <button class="btn btn-primary" data-act="export" data-testid="export-btn">⬇ 导出会商形态图</button>
        </div>
      </header>
      <main class="app-main">
        <div class="col-left">
          <sat-data-panel></sat-data-panel>
          <sat-color-editor></sat-color-editor>
          <sat-enhance-panel></sat-enhance-panel>
        </div>
        <div class="col-center">
          <sat-map-view></sat-map-view>
          <sat-section-view></sat-section-view>
        </div>
        <div class="col-right">
          <sat-three-view></sat-three-view>
          <sat-block-list></sat-block-list>
        </div>
      </main>
      <sat-export-dialog></sat-export-dialog>
      <div class="export-dialog-mask" data-role="help-mask" style="display:none">
        <div class="export-dialog" style="width:min(860px,94vw)">
          <div class="dlg-head"><h3>操作指引(对应九项功能)</h3><span style="flex:1"></span><button class="icon-btn" data-act="help-close">✕</button></div>
          <div class="dlg-body" style="display:block;max-height:64vh;overflow:auto">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px 18px" data-role="help-grid"></div>
          </div>
          <div class="dlg-foot"><button class="btn btn-primary" data-act="help-close2">开始研判</button></div>
        </div>
      </div>`;

    const grid = this.querySelector<HTMLElement>('[data-role="help-grid"]')!;
    grid.innerHTML = HELP_ITEMS.map(([t, d]) => `
      <div style="border:1px solid var(--border-soft);border-radius:8px;padding:9px 11px;background:rgba(10,21,38,.6)">
        <div style="font-weight:700;color:#7dd3fc;font-size:12.5px;margin-bottom:4px">${t}</div>
        <div style="font-size:11.5px;color:var(--muted);line-height:1.6">${d}</div>
      </div>`).join('');

    const helpMask = this.querySelector<HTMLElement>('[data-role="help-mask"]')!;
    const openHelp = () => { helpMask.style.display = 'flex'; };
    const closeHelp = () => { helpMask.style.display = 'none'; };
    this.querySelector('[data-act="help"]')!.addEventListener('click', openHelp);
    this.querySelector('[data-act="help-close"]')!.addEventListener('click', closeHelp);
    this.querySelector('[data-act="help-close2"]')!.addEventListener('click', closeHelp);
    helpMask.addEventListener('click', (e) => { if (e.target === helpMask) closeHelp(); });

    const exportBtn = this.querySelector<HTMLButtonElement>('[data-act="export"]')!;
    exportBtn.addEventListener('click', async () => {
      if (engine.status !== 'ready') { toast('数据仍在载入, 请稍候', 'err'); return; }
      exportBtn.disabled = true;
      const old = exportBtn.innerHTML;
      exportBtn.innerHTML = '生成报告中…';
      try {
        await engine.exportReport();
        toast('形态图已生成, 可在预览窗口下载 PNG');
      } catch (err) {
        toast(`导出失败: ${(err as Error).message}`, 'err');
      } finally {
        exportBtn.disabled = false;
        exportBtn.innerHTML = old;
      }
    });

    this.unsub = engine.subscribe(() => this.syncHeader());
    this.syncHeader();

    // 启动数据管线
    void engine.bootstrap().then(() => this.hideBoot());
    // 兜底: 12 秒后无论如何移除启动遮罩
    setTimeout(() => this.hideBoot(), 12000);
  }

  disconnectedCallback() { this.unsub?.(); }

  private bootHidden = false;
  private hideBoot() {
    if (this.bootHidden) return;
    this.bootHidden = true;
    const el = document.getElementById('boot-overlay');
    if (el) {
      el.classList.add('hide');
      setTimeout(() => el.remove(), 500);
    }
  }

  private syncHeader() {
    const statusText = this.querySelector('[data-role="status-text"]');
    if (!statusText) return;
    const chip = this.querySelector<HTMLElement>('[data-role="status-chip"]')!;
    const dot = chip.querySelector('.dot') as HTMLElement;
    if (engine.status === 'ready') {
      statusText.textContent = '数据就绪';
      dot.style.background = 'var(--ok)'; dot.style.boxShadow = '0 0 8px var(--ok)';
      this.hideBoot();
    } else if (engine.status === 'loading') {
      statusText.textContent = '通道载入与配准中…';
      dot.style.background = 'var(--warn)'; dot.style.boxShadow = '0 0 8px var(--warn)';
    } else if (engine.status === 'error') {
      statusText.textContent = '载入异常(见日志)';
      dot.style.background = 'var(--danger)';
      this.hideBoot();
    }
    this.querySelector('[data-role="reg-rms"]')!.textContent = engine.reg ? `${engine.reg.rmsKm.toFixed(2)}km` : '—';
    this.querySelector('[data-role="block-count"]')!.textContent = String(engine.blocks.length);
  }
}

defineComponent('sat-app', SatApp);
