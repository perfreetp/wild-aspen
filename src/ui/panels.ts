import { ARTIFACTS, MURAL_SAFE_DISTANCE, TOMB } from '../data/excavation';
import { angleDiff, recordOf, store } from '../state/store';
import { computeOverlaps, deviations, fmt, muralDistances, nearestMural, placedList } from '../scene/analysis';
import { buildPlateSvg, downloadPlate } from './plate';

function el(tag: string, cls = '', text = ''): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

abstract class Panel extends HTMLElement {
  private unsub?: () => void;
  connectedCallback() {
    this.classList.add('panel');
    this.build();
    this.unsub = store.subscribe(() => this.refresh());
    this.refresh();
  }
  disconnectedCallback() { this.unsub?.(); }
  protected abstract build(): void;
  protected abstract refresh(): void;
}

function selectedInfo(): { id: string; rec: ReturnType<typeof recordOf>; azDev: number; posDev: number } | null {
  const id = store.state.selectedId;
  if (!id || !store.state.artifacts[id].placed) return null;
  const rec = recordOf(id);
  const a = store.state.artifacts[id];
  return {
    id, rec,
    azDev: angleDiff(a.azimuth, rec.recordedAzimuth),
    posDev: Math.hypot(a.x - rec.recorded.x, a.z - rec.recorded.z),
  };
}

function overlapsBlock(): HTMLElement {
  const box = el('div', 'overlaps');
  box.appendChild(el('div', 'panel-sub', '叠压关系(按投影相交与底面高程推定)'));
  const pairs = computeOverlaps();
  if (pairs.length === 0) {
    box.appendChild(el('div', 'dim', '已落位器物投影均不相交,无叠压。'));
    return box;
  }
  const ul = el('ul', 'overlap-list');
  for (const p of pairs) {
    const li = el('li', p.consistent ? '' : 'bad');
    li.innerHTML = `<b>${p.above.record.shortId} ${p.above.record.name}</b> 压于 <b>${p.below.record.shortId} ${p.below.record.name}</b> 之上`
      + `<span class="dim">(相交 ${p.area.toFixed(3)} m²)</span>`
      + (p.consistent ? '<span class="ok-text">✓ 与层位记录一致</span>' : '<span class="bad-text">✗ 与层位记录不符</span>');
    ul.appendChild(li);
  }
  box.appendChild(ul);
  return box;
}

/* ---------------- 第一屏:落位 ---------------- */

export class PanelPlace extends Panel {
  private selCard = el('div', 'sel-card');
  private overlapHost = el('div');

  protected build() {
    this.appendChild(el('div', 'panel-title', '① 空间基准与落位'));
    this.appendChild(el('p', 'dim',
      `墓圹、墓道、四壁与穹窿顶已按全站仪测量建立:净尺寸 ${TOMB.width}×${TOMB.length} m,`
      + `壁高 ${TOMB.wallHeight} m,顶面按矢高 ${TOMB.vaultRise} m 抛物线拟合。`
      + '点击左侧编号将器物落位到发掘记录坐标(绿圈为记录位置),拖动占位体微调。'));
    this.appendChild(this.selCard);
    this.appendChild(this.overlapHost);
  }

  protected refresh() {
    this.selCard.innerHTML = '';
    const info = selectedInfo();
    if (!info) {
      this.selCard.appendChild(el('div', 'dim', '未选中器物。'));
    } else {
      const a = store.state.artifacts[info.id];
      this.selCard.appendChild(el('div', 'panel-sub', `选中:${info.rec.id} ${info.rec.name}(${info.rec.layer})`));
      this.selCard.appendChild(el('div', 'coord', `当前 X ${fmt(a.x)}  Y ${fmt(a.y)}  Z ${fmt(a.z)}`));
      this.selCard.appendChild(el('div', 'coord dim', `记录 X ${fmt(info.rec.recorded.x)}  Y ${fmt(info.rec.recorded.y)}  Z ${fmt(info.rec.recorded.z)}`));
      const dev = el('div', 'coord ' + (info.posDev > 0.02 ? 'bad-text' : 'ok-text'),
        `平面偏差 ${info.posDev.toFixed(3)} m`);
      this.selCard.appendChild(dev);
      const row = el('div', 'btn-row');
      const reset = el('button', '', '回到记录坐标') as HTMLButtonElement;
      reset.addEventListener('click', () => store.resetArtifact(info.id));
      row.appendChild(reset);
      this.selCard.appendChild(row);
    }
    this.overlapHost.innerHTML = '';
    this.overlapHost.appendChild(overlapsBlock());
  }
}

/* ---------------- 第二屏:朝向 ---------------- */

export class PanelOrient extends Panel {
  private host = el('div');

  protected build() {
    this.appendChild(el('div', 'panel-title', '② 朝向校正'));

    const snapRow = el('div', 'field-row');
    snapRow.appendChild(el('span', 'field-label', '角度吸附'));
    for (const step of [1, 0.5] as const) {
      const label = el('label', 'radio');
      const input = document.createElement('input');
      input.type = 'radio'; input.name = 'snap'; input.value = String(step);
      input.checked = store.state.snapStep === step;
      input.addEventListener('change', () => { store.state.snapStep = step; store.emit(); });
      label.append(input, document.createTextNode(step === 1 ? '整度' : '半度'));
      snapRow.appendChild(label);
    }
    this.appendChild(snapRow);

    const groupRow = el('label', 'field-row checkbox');
    const group = document.createElement('input');
    group.type = 'checkbox';
    group.checked = store.state.groupByLayer;
    group.addEventListener('change', () => { store.state.groupByLayer = group.checked; store.emit(); });
    groupRow.append(group, document.createTextNode('同层位器物成组联动旋转'));
    this.appendChild(groupRow);

    this.appendChild(this.host);
  }

  protected refresh() {
    this.host.innerHTML = '';
    const info = selectedInfo();
    if (!info) {
      this.host.appendChild(el('div', 'dim', '在场景中点击一件已落位器物开始校正朝向。'));
      return;
    }
    const s = store.state;
    const a = s.artifacts[info.id];

    this.host.appendChild(el('div', 'panel-sub', `选中:${info.rec.id} ${info.rec.name}(${info.rec.layer})`));

    // 方位角滑杆(0–360,按吸附步长)
    const azRow = el('div', 'field-row');
    azRow.appendChild(el('span', 'field-label', '方位角'));
    const slider = document.createElement('input');
    slider.type = 'range'; slider.min = '0'; slider.max = '360'; slider.step = String(s.snapStep);
    slider.value = String(a.azimuth);
    const readout = el('span', 'az-readout', `${a.azimuth.toFixed(1)}°`);
    slider.addEventListener('input', () => store.setAzimuth(info.id, parseFloat(slider.value)));
    azRow.append(slider, readout);
    this.host.appendChild(azRow);

    // 与记录偏差
    const dev = info.azDev;
    const devEl = el('div', 'coord ' + (Math.abs(dev) <= s.snapStep / 2 + 1e-6 ? 'ok-text' : 'bad-text'));
    devEl.textContent = `记录方位角 ${info.rec.recordedAzimuth.toFixed(1)}°,偏差 ${dev > 0 ? '+' : ''}${dev.toFixed(1)}°`
      + (Math.abs(dev) <= s.snapStep / 2 + 1e-6 ? ' ✓ 已对齐' : ' — 未对齐');
    this.host.appendChild(devEl);

    const row = el('div', 'btn-row');
    const align = el('button', '', '对齐记录方位角') as HTMLButtonElement;
    align.addEventListener('click', () => store.setAzimuth(info.id, info.rec.recordedAzimuth));
    row.appendChild(align);
    this.host.appendChild(row);

    // 同层位组员
    const mates = ARTIFACTS.filter(r => r.layer === info.rec.layer && r.id !== info.id && s.artifacts[r.id].placed);
    if (mates.length) {
      const grp = el('div', 'field-row');
      grp.appendChild(el('span', 'field-label', `同层(${info.rec.layer})`));
      for (const m of mates) {
        const chip = el('button', 'chip', `${m.shortId} ${m.name}`) as HTMLButtonElement;
        chip.addEventListener('click', () => store.select(m.id));
        grp.appendChild(chip);
      }
      this.host.appendChild(grp);
    }

    // 与壁画间距
    this.host.appendChild(el('div', 'panel-sub', '与壁画壁面间距'));
    const placed = placedList().find(p => p.record.id === info.id)!;
    const ul = el('ul', 'mural-list');
    for (const d of muralDistances(placed)) {
      const li = el('li', d.tooClose ? 'bad' : '');
      li.textContent = `${d.muralName}:${d.distance.toFixed(2)} m`
        + (d.tooClose ? ` — 小于安全间距 ${MURAL_SAFE_DISTANCE} m!` : '');
      ul.appendChild(li);
    }
    this.host.appendChild(ul);
    const near = nearestMural(placed);
    if (near.tooClose) {
      this.host.appendChild(el('div', 'bad-text', `⚠ 距${near.muralName}仅 ${near.distance.toFixed(2)} m,请调整位置或朝向。`));
    }
  }
}

/* ---------------- 第三屏:剖切 ---------------- */

export class PanelSection extends Panel {
  private host = el('div');

  protected build() {
    this.appendChild(el('div', 'panel-title', '③ 剖切核对'));
    this.appendChild(el('p', 'dim',
      '移动剖切面横切墓室,核对器物与壁画、壁面的前后关系。剖切状态下仍可点击选中器物并拖动改位置,改完点「整体视角」比对。'));
    this.appendChild(this.host);
  }

  protected refresh() {
    this.host.innerHTML = '';
    const s = store.state;
    const sec = s.section;

    const axisRow = el('div', 'field-row');
    axisRow.appendChild(el('span', 'field-label', '剖切方向'));
    for (const [axis, label] of [['x', '东西向剖(沿 X)'], ['z', '南北向剖(沿 Z)']] as const) {
      const lab = el('label', 'radio');
      const input = document.createElement('input');
      input.type = 'radio'; input.name = 'sec-axis'; input.checked = sec.axis === axis;
      input.addEventListener('change', () => { sec.axis = axis; store.emit(); });
      lab.append(input, document.createTextNode(label));
      axisRow.appendChild(lab);
    }
    this.host.appendChild(axisRow);

    const half = sec.axis === 'x' ? TOMB.width / 2 : TOMB.length / 2;
    const posRow = el('div', 'field-row');
    posRow.appendChild(el('span', 'field-label', '剖面位置'));
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = String(-half); slider.max = String(half); slider.step = '0.01';
    slider.value = String(sec.pos);
    const readout = el('span', 'az-readout', `${sec.pos.toFixed(2)} m`);
    slider.addEventListener('input', () => { sec.pos = parseFloat(slider.value); store.emit(); });
    posRow.append(slider, readout);
    this.host.appendChild(posRow);

    const row = el('div', 'btn-row');
    const toggle = el('button', '', sec.enabled ? '整体视角比对' : '恢复剖切') as HTMLButtonElement;
    toggle.addEventListener('click', () => { sec.enabled = !sec.enabled; store.emit(); });
    row.appendChild(toggle);
    this.host.appendChild(row);

    const info = selectedInfo();
    if (info) {
      const a = store.state.artifacts[info.id];
      this.host.appendChild(el('div', 'coord', `选中 ${info.rec.shortId} ${info.rec.name}:X ${fmt(a.x)}  Z ${fmt(a.z)}`));
    } else {
      this.host.appendChild(el('div', 'dim', '未选中器物。'));
    }

    this.host.appendChild(overlapsBlock());
  }
}

/* ---------------- 第四屏:图版与交接 ---------------- */

const CHECK_ITEMS: [string, string][] = [
  ['dims', '墓室空间基准已核对(尺寸 / 顶面曲率)'],
  ['place', '全部器物已按记录落位'],
  ['orient', '朝向已按日记方位角校正'],
  ['overlap', '叠压顺序已与层位记录核对'],
  ['section', '剖面前后关系已复核'],
];

export class PanelPlate extends Panel {
  private host = el('div');

  protected build() {
    this.appendChild(el('div', 'panel-title', '④ 原位布置图版与交接'));
    this.appendChild(this.host);
  }

  protected refresh() {
    this.host.innerHTML = '';
    const s = store.state;

    // 偏差核对表
    this.host.appendChild(el('div', 'panel-sub', '与发掘记录的偏差'));
    const devs = deviations();
    if (devs.length === 0) {
      this.host.appendChild(el('div', 'dim', '尚无器物落位。'));
    } else {
      const table = el('table', 'dev-table');
      table.innerHTML = '<tr><th>编号</th><th>名称</th><th>Δ位置(m)</th><th>Δ方位(°)</th><th>状态</th></tr>';
      for (const d of devs) {
        const ok = d.posDev <= 0.02 && Math.abs(d.azDev) <= 0.5;
        const tr = el('tr', ok ? '' : 'bad');
        tr.innerHTML = `<td>${d.record.shortId}</td><td>${d.record.name}</td>`
          + `<td>${d.posDev.toFixed(3)}</td><td>${d.azDev > 0 ? '+' : ''}${d.azDev.toFixed(1)}</td>`
          + `<td>${ok ? '✓' : '有偏差'}</td>`;
        table.appendChild(tr);
      }
      this.host.appendChild(table);
    }

    // 叠压一致性
    const badPairs = computeOverlaps().filter(p => !p.consistent);
    this.host.appendChild(el('div', badPairs.length ? 'bad-text' : 'ok-text',
      badPairs.length ? `✗ ${badPairs.length} 组叠压关系与层位记录不符` : '✓ 叠压关系与层位记录一致'));

    // 交接核对清单
    this.host.appendChild(el('div', 'panel-sub', '交接核对(领队)'));
    for (const [key, label] of CHECK_ITEMS) {
      const row = el('label', 'field-row checkbox');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !!s.checklist[key];
      cb.addEventListener('change', () => store.toggleCheck(key));
      row.append(cb, document.createTextNode(label));
      this.host.appendChild(row);
    }

    // 操作按钮
    const row = el('div', 'btn-row');
    const exportBtn = el('button', 'primary', '导出图版 SVG') as HTMLButtonElement;
    exportBtn.addEventListener('click', () => downloadPlate());
    const saveBtn = el('button', '', '保存记录') as HTMLButtonElement;
    saveBtn.addEventListener('click', () => store.save());
    const resetBtn = el('button', 'danger', '全部重置') as HTMLButtonElement;
    resetBtn.addEventListener('click', () => store.resetAll());
    row.append(exportBtn, saveBtn, resetBtn);
    this.host.appendChild(row);

    if (s.savedAt) {
      this.host.appendChild(el('div', 'dim', `已保存:${new Date(s.savedAt).toLocaleString()}`));
    }

    // 图版预览
    this.host.appendChild(el('div', 'panel-sub', '图版预览'));
    const preview = el('div', 'plate-preview');
    preview.innerHTML = buildPlateSvg();
    this.host.appendChild(preview);
  }
}

customElements.define('panel-place', PanelPlace);
customElements.define('panel-orient', PanelOrient);
customElements.define('panel-section', PanelSection);
customElements.define('panel-plate', PanelPlate);
