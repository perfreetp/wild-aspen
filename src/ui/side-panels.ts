/**
 * 右侧面板组（Web Components）：
 *  <scenario-guide> 任务书演示脚本（抬 h0 -> 切东壁 -> 调灰缝 -> 回正立面 -> 导出）
 *  <inspector-panel> 选中砖详情 + 四壁交圈校核列表
 *  <legend-panel> 图例与鼠标操作提示
 */
import { store } from './store';
import type { StudioState } from './store';
import type { LayoutModel, WallId } from '../core/types';
import { WALL_IDS } from '../core/geometry';

interface StepDef {
  title: string;
  desc: string;
  actionLabel: string;
  run: () => void;
  done: (s: StudioState, m: LayoutModel) => boolean;
}

const STEPS: StepDef[] = [
  {
    title: '确认勘测基准方案',
    desc: '按全站仪曲率 R=2.60m 与墓室形制（L=4.0 / W=3.6m）核定起券高度 2.30m、层数，程序生成一圈圈券砖。',
    actionLabel: '恢复基准方案',
    run: () => store.resetAll(),
    done: (s) => Math.abs(s.params.springHeight - 2.3) < 0.001 && s.view === 'plan',
  },
  {
    title: '起券高度抬高约 20cm',
    desc: 'h₀ 2.30 → 2.50m，砖层数按券弧模数与起券联动重新核定，整顶自动重排。',
    actionLabel: '抬高 h₀ +20cm',
    run: () => store.actionRaiseSpring(),
    done: (s) => s.params.springHeight >= 2.49,
  },
  {
    title: '沿墓道方向切到东壁',
    desc: '切口 y 移到 +W/2（东壁），切面处砖被截断；观察墙顶皮与穹窿底圈的交圈错缝。',
    actionLabel: '切到东壁',
    run: () => store.actionCutEast(),
    done: (s, m) => s.view === 'section' && s.params.cutY >= m.params.chamberWidth / 2 - 0.03,
  },
  {
    title: '调灰缝走向补齐交圈',
    desc: '东壁交圈错缝约 125mm（半砖）。拖动左栏「灰缝走向相位」到 50%，或点一键求解，灰缝走向补偿后缝位对齐。',
    actionLabel: '自动对缝（求解相位）',
    run: () => store.actionAutoAlign('east'),
    done: (_s, m) => m.junctions.east.aligned,
  },
  {
    title: '切回正立面确认排布',
    desc: '回到正立面检查各层券砖错缝顺直、交圈闭合、排布顺畅。',
    actionLabel: '切回正立面',
    run: () => store.actionBackElevation(),
    done: (s) => s.view === 'elevation',
  },
  {
    title: '导出线图底图交付',
    desc: '把这版参数与对缝结果导出为 SVG/DXF 线图底图，交绘图人员描结构示意与剖切图。',
    actionLabel: '导出 SVG 排布底图',
    run: () => document.dispatchEvent(new CustomEvent('dome-export', { detail: { kind: 'plan-svg' } })),
    done: (s) => s.exported,
  },
];

export class ScenarioGuide extends HTMLElement {
  private unsub: (() => void) | null = null;
  private listEl: HTMLElement | null = null;
  private playBtn: HTMLButtonElement | null = null;

  connectedCallback(): void {
    if (this.childElementCount > 0) return;
    this.className = 'panel guide-panel';
    this.innerHTML = `
      <div class="panel-head">
        <h2>现场校核演示脚本</h2>
        <button class="btn btn-primary btn-xs" data-act="play">▶ 一键演示</button>
      </div>
      <p class="guide-intro">按任务书流程逐步操作；每步可单独执行，状态实时校核。也可直接在图上拖动红线、改参数。</p>
      <ol class="step-list" id="step-list"></ol>
    `;
    this.listEl = this.querySelector('#step-list');
    this.playBtn = this.querySelector<HTMLButtonElement>('[data-act="play"]');
    this.playBtn!.addEventListener('click', () => this.playAll());
    this.unsub = store.subscribe(() => this.sync());
    this.sync();
  }

  disconnectedCallback(): void {
    this.unsub?.();
  }

  private sync(): void {
    if (!this.listEl) return;
    const s = store.state;
    const m = store.model;
    this.listEl.innerHTML = STEPS.map((step, i) => {
      const done = step.done(s, m);
      const active = !done && STEPS.slice(0, i).every((st) => st.done(s, m));
      return `
        <li class="step ${done ? 'done' : active ? 'active' : ''}">
          <div class="step-mark">${done ? '✓' : i + 1}</div>
          <div class="step-body">
            <div class="step-title">${step.title}</div>
            <div class="step-desc">${step.desc}</div>
            <button class="btn btn-xs ${done ? 'btn-ghost' : 'btn-secondary'}" data-step="${i}" ${done ? '' : ''}>${done ? '重新执行' : step.actionLabel}</button>
          </div>
        </li>`;
    }).join('');
    this.listEl.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((btn) => {
      btn.addEventListener('click', () => STEPS[Number(btn.dataset.step)].run());
    });
    if (this.playBtn) this.playBtn.textContent = s.guideRunning ? '演示中…' : '▶ 一键演示';
  }

  private async playAll(): Promise<void> {
    if (store.state.guideRunning) return;
    store.setGuideRunning(true);
    store.resetAll();
    await wait(900);
    for (let i = 0; i < STEPS.length; i++) {
      store.setGuideStep(i);
      STEPS[i].run();
      await wait(i === 3 ? 1600 : 1500);
    }
    store.setGuideRunning(false);
    store.toast('演示流程完成：这版排布底图可导出交付', 'ok', 5000);
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export class InspectorPanel extends HTMLElement {
  private unsub: (() => void) | null = null;

  connectedCallback(): void {
    if (this.childElementCount > 0) return;
    this.className = 'panel inspector-panel';
    this.innerHTML = `<div class="panel-head"><h2>选中构件 / 交圈校核</h2></div><div id="inspector-body"></div>`;
    this.unsub = store.subscribe(() => this.sync());
    this.sync();
  }

  disconnectedCallback(): void {
    this.unsub?.();
  }

  private sync(): void {
    const body = this.querySelector<HTMLElement>('#inspector-body');
    if (!body) return;
    const m = store.model;
    const id = store.state.selectedId;

    let detail = '';
    if (id) {
      const brick = m.domeBricks.find((b) => b.id === id);
      if (brick) {
        const sideName: Record<string, string> = { py: '东壁侧', ny: '西壁侧', px: '墓道端侧', nx: '后壁侧' };
        detail = `
          <div class="sel-card">
            <div class="sel-title">穹窿券砖 #${brick.no}${brick.corner ? '（角砖/找头）' : ''}</div>
            <table class="kv">
              <tr><td>层位</td><td>第 ${brick.layer + 1} 层（0 为起券底圈）</td></tr>
              <tr><td>环边</td><td>${sideName[brick.side]}</td></tr>
              <tr><td>中心坐标</td><td>X ${brick.cx.toFixed(3)} · Y ${brick.cy.toFixed(3)} · Z ${brick.cz.toFixed(3)} m</td></tr>
              <tr><td>砖面尺寸</td><td>${(brick.len * 1000).toFixed(0)} × ${(brick.wid * 1000).toFixed(0)} × ${(brick.thick * 1000).toFixed(0)} mm</td></tr>
              <tr><td>灰缝走向角</td><td>${((brick.jointAngle * 180) / Math.PI).toFixed(1)}°（世界 XY）</td></tr>
            </table>
            <button class="btn btn-ghost btn-xs" data-clear="1">取消选中</button>
          </div>`;
      } else if (id.startsWith('W-')) {
        let wb = null as null | (typeof m.walls)[WallId]['bricks'][number];
        let wid: WallId = 'east';
        for (const w of WALL_IDS) {
          const found = m.walls[w.id].bricks.find((b) => b.id === id);
          if (found) { wb = found; wid = w.id; break; }
        }
        if (wb) {
          detail = `
            <div class="sel-card">
              <div class="sel-title">${m.walls[wid].name} · 第 ${wb.course + 1} 皮 · 第 ${wb.indexInCourse + 1} 块</div>
              <table class="kv">
                <tr><td>墙面坐标</td><td>u ${wb.u.toFixed(3)} · z ${wb.z.toFixed(3)} m</td></tr>
                <tr><td>砖面尺寸</td><td>${(wb.len * 1000).toFixed(0)} × ${(wb.thick * 1000).toFixed(0)} mm（长×皮高）</td></tr>
                <tr><td>交圈皮</td><td>${wb.topCourse ? '是（墙顶交圈皮）' : '否'}</td></tr>
              </table>
              <button class="btn btn-ghost btn-xs" data-clear="1">取消选中</button>
            </div>`;
        }
      } else if (id.startsWith('J')) {
        detail = `<div class="sel-card"><div class="sel-title">切口正对灰缝</div><p class="hint">当前切口落在某条竖向灰缝上，剖面以灰缝条显示；拖动切口可观察砖面/灰缝交替。</p><button class="btn btn-ghost btn-xs" data-clear="1">取消选中</button></div>`;
      }
    } else {
      detail = `<p class="hint">在任一视图中点击砖块，可查看编号、层位、坐标与灰缝走向。图上空白处拖动可平移，滚轮缩放，双击复位。</p>`;
    }

    const juncRows = WALL_IDS.map((w) => {
      const j = m.junctions[w.id];
      return `
        <button class="junc-row ${j.aligned ? 'ok' : 'bad'} ${store.state.params.activeWall === w.id ? 'current' : ''}" data-wall="${w.id}">
          <span class="junc-dot"></span>
          <span class="junc-name">${w.name}</span>
          <span class="junc-dev">${j.aligned ? '合格' : '错缝'} ${j.maxDeviationMm} mm</span>
        </button>`;
    }).join('');

    body.innerHTML = `
      ${detail}
      <div class="stat-grid">
        <div class="stat"><b>${m.stats.layerCount}</b><span>穹窿层数</span></div>
        <div class="stat"><b>${m.stats.domeBrickCount}</b><span>穹窿券砖</span></div>
        <div class="stat"><b>${m.stats.wallBrickCount}</b><span>四壁砖</span></div>
        <div class="stat"><b>${m.stats.mortarTotalLengthM.toFixed(0)}</b><span>灰缝长 m</span></div>
      </div>
      <div class="junc-title">四壁—穹窿交圈校核（点击切换墙面）</div>
      <div class="junc-list">${juncRows}</div>
    `;
    body.querySelector('[data-clear]')?.addEventListener('click', () => store.select(null));
    body.querySelectorAll<HTMLButtonElement>('[data-wall]').forEach((btn) => {
      btn.addEventListener('click', () => {
        store.patchParams({ activeWall: btn.dataset.wall as WallId });
        store.setView('walls');
      });
    });
  }
}

export class LegendPanel extends HTMLElement {
  connectedCallback(): void {
    if (this.childElementCount > 0) return;
    this.className = 'panel legend-panel';
    this.innerHTML = `
      <div class="panel-head"><h2>图例与操作</h2></div>
      <ul class="legend-list">
        <li><i class="sw sw-brick"></i>穹窿券砖（按层着色）</li>
        <li><i class="sw sw-wall"></i>四壁砌砖 / 墙带</li>
        <li><i class="sw sw-top"></i>墙顶交圈皮</li>
        <li><i class="sw sw-joint"></i>灰缝走向线</li>
        <li><i class="sw sw-cut"></i>剖切位置（可拖动）</li>
        <li><i class="sw sw-junction"></i>交圈标记（绿=对缝合格 / 红=错缝）</li>
        <li><i class="sw sw-dim"></i>尺寸标注</li>
        <li><i class="sw sw-arc"></i>设计券弧 / 曲率 R</li>
      </ul>
      <div class="ops-hint">
        <p>· 滚轮：缩放　· 空白拖动：平移　· 双击：复位视图</p>
        <p>· 平面图中拖动红色切口线/圆点改变 y</p>
        <p>· 点击砖块查看详情；参数改动即时整顶重排</p>
      </div>
    `;
  }
}

customElements.define('scenario-guide', ScenarioGuide);
customElements.define('inspector-panel', InspectorPanel);
customElements.define('legend-panel', LegendPanel);
