// <drill-dock>：既定作业剧情的一键推演控制台（步骤条 + 实时日志）
import { UiComponent, defineComponent } from './base';
import { engine } from '../core/engine';
import { DRILL_STEPS, runDrill, stopDrill } from '../core/drill';
import type { DrillLogEntry } from '../core/state';

const KIND_ICON: Record<DrillLogEntry['kind'], string> = {
  info: '·',
  action: '▶',
  finding: '⚠',
  ok: '✓',
  warn: '!',
};

class DrillDock extends UiComponent {
  private lastLogCount = -1;

  protected template(): string {
    const chips = DRILL_STEPS.map(
      (s) => `<span class="drill-chip" data-step="${s.step}"><b>${s.step}</b>${s.title}</span>`,
    ).join('');
    return `
    <section class="drill-dock">
      <div class="drill-head">
        <div class="drill-title">
          <span class="drill-live-dot" data-drill-live></span>
          作业推演脚本（任务书规定节拍）
        </div>
        <div class="drill-chips">${chips}</div>
        <div class="drill-actions">
          <button class="btn btn-primary btn-sm" data-act="drill-run">▶ 一键推演</button>
          <button class="btn btn-ghost btn-sm" data-act="drill-stop">停止</button>
          <button class="btn btn-ghost btn-sm" data-act="drill-clear">清日志</button>
        </div>
      </div>
      <div class="drill-log" data-log></div>
    </section>`;
  }

  protected mount(): void {
    this.onAction((act) => {
      if (act === 'drill-run') {
        if (!engine.state.drillRunning) void runDrill();
      }
      if (act === 'drill-stop') stopDrill();
      if (act === 'drill-clear') engine.clearLog();
    });
  }

  protected update(): void {
    const st = engine.state;
    const live = this.q<HTMLElement>('[data-drill-live]');
    live.classList.toggle('running', st.drillRunning);
    const runBtn = this.q<HTMLButtonElement>('[data-act="drill-run"]');
    runBtn.disabled = st.drillRunning;
    runBtn.textContent = st.drillRunning ? '推演进行中…' : '▶ 一键推演';

    // 步骤高亮：取日志中出现过的最大 step
    const maxStep = st.drillLog.reduce((m, e) => Math.max(m, e.step), 0);
    this.qa<HTMLElement>('.drill-chip').forEach((chip) => {
      const step = Number(chip.dataset.step);
      chip.classList.toggle('done', step <= maxStep && st.drillLog.length > 0);
      chip.classList.toggle('active', step === maxStep && st.drillRunning);
    });

    const logEl = this.q<HTMLElement>('[data-log]');
    if (st.drillLog.length !== this.lastLogCount) {
      this.lastLogCount = st.drillLog.length;
      const atBottom = logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 40;
      logEl.innerHTML = st.drillLog
        .map(
          (e) =>
            `<div class="log-line log-${e.kind}">
              <span class="log-time">${e.at}</span>
              <span class="log-icon">${KIND_ICON[e.kind]}</span>
              <span class="log-text">${escapeHtml(e.text)}</span>
            </div>`,
        )
        .join('');
      if (atBottom || st.drillRunning) logEl.scrollTop = logEl.scrollHeight;
    }
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

defineComponent('drill-dock', DrillDock);
