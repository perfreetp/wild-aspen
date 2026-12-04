<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { SCALES, TEMPERAMENTS } from '../lib/music';
  import { positionGapRows, lockedCount } from '../lib/layout';
  import { viewControls } from '../lib/viewApi';
  import type { LayerId, MarkerPoint } from '../lib/types';

  const LAYER_DEFS: { id: LayerId; name: string; color: string }[] = [
    { id: 'images', name: '底图（照片 / 图纸）', color: '#8b5cf6' },
    { id: 'outline', name: '琴筒琴杆轮廓', color: '#93a6d6' },
    { id: 'strings', name: '弦线与弦枕定位点', color: '#e6ecfb' },
    { id: 'positions', name: '弦位 / 音位标记', color: '#6ea8fe' },
    { id: 'holes', name: '音孔', color: '#34d399' },
    { id: 'ghosts', name: '拖点偏差虚影', color: '#ff6b81' },
    { id: 'labels', name: '间距 / 尺寸标注', color: '#9fb0d8' },
  ];

  const HOLE_PATTERNS = [
    { id: 'single', name: '单孔' },
    { id: 'sym-pair', name: '对称双孔' },
    { id: 'three', name: '三孔排列' },
    { id: 'five', name: '五孔围列' },
  ] as const;

  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  const music = $derived(store.state.music);
  const scaleDef = $derived(SCALES.find((s) => s.id === music.scaleId) ?? SCALES[0]);
  const gapRows = $derived(positionGapRows(store.state));
  const lockN = $derived(lockedCount(store.state));

  const orderedPoints = $derived.by<MarkerPoint[]>(() => {
    return [...store.state.points].sort((a, b) => {
      if (a.group !== b.group) return a.group === 'string-positions' ? -1 : 1;
      const na = Number(a.slotKey.split('-')[1] ?? 0);
      const nb = Number(b.slotKey.split('-')[1] ?? 0);
      return na - nb;
    });
  });

  const alignOptions = $derived(
    store.state.points
      .filter((p) => p.group === 'string-positions')
      .sort((a, b) => Number(a.slotKey.split('-')[1]) - Number(b.slotKey.split('-')[1])),
  );

  const gapStats = $derived.by(() => {
    if (gapRows.length < 2) return null;
    const gs = gapRows.map((r) => r.gapMm);
    const mn = Math.min(...gs);
    const mx = Math.max(...gs);
    return { mn, mx, ratio: mx / Math.max(0.01, mn) };
  });

  function ptLocked(id: string): boolean {
    return store.state.points.find((p) => p.id === id)?.locked ?? false;
  }
</script>

<aside class="panel right">
  <!-- 音阶与调式（功能 3） -->
  <section class="section">
    <h3>音阶 · 调式 · 律制</h3>
    <div class="grid--2" style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
      <div class="field">
        <label>音阶体系</label>
        <select
          value={music.scaleId}
          onchange={(e) => store.updateMusic({ scaleId: (e.currentTarget as HTMLSelectElement).value as never })}
        >
          {#each SCALES as sc}
            <option value={sc.id}>{sc.name}</option>
          {/each}
        </select>
      </div>
      <div class="field">
        <label>调式</label>
        <select
          value={music.modeId}
          onchange={(e) => store.updateMusic({ modeId: (e.currentTarget as HTMLSelectElement).value })}
        >
          {#each scaleDef.modes as m}
            <option value={m.id}>{m.name}</option>
          {/each}
        </select>
      </div>
    </div>
    <div class="field">
      <label>律制（间距比例算法）</label>
      <select
        value={music.temperament}
        onchange={(e) => store.updateMusic({ temperament: (e.currentTarget as HTMLSelectElement).value as never })}
      >
        {#each TEMPERAMENTS as t}
          <option value={t.id}>{t.name} — {t.hint}</option>
        {/each}
      </select>
    </div>
    <div class="field">
      <label>标记数量 <span class="val">{music.markerCount} 个</span></label>
      <input
        type="range" min="4" max="40" step="1"
        value={music.markerCount}
        oninput={(e) => store.updateMusic({ markerCount: Number((e.currentTarget as HTMLInputElement).value) })}
      />
    </div>
    <div class="grid-2">
      <div class="field">
        <label>标签样式</label>
        <select
          value={music.labelStyle}
          onchange={(e) => store.updateMusic({ labelStyle: (e.currentTarget as HTMLSelectElement).value as never })}
        >
          <option value="degree">音级 / 阶名</option>
          <option value="semitone">半音 / 品位号</option>
          <option value="note">音名</option>
        </select>
      </div>
      <div class="field">
        <label>基准音 <span class="val">{NOTE_NAMES[((music.rootMidi % 12) + 12) % 12]}</span></label>
        <input
          type="number" min="36" max="84" step="1"
          value={music.rootMidi}
          onchange={(e) => store.updateMusic({ rootMidi: Number((e.currentTarget as HTMLInputElement).value) || 60 })}
        />
      </div>
    </div>
    <p class="hint">标记位置按弦长比例 <code>x = L·(1 − 1/r)</code> 实时重算；拖动弦枕点改变 L 时全部未锁定点联动。</p>
  </section>

  <!-- 音孔排布（功能 4） -->
  <section class="section">
    <h3>音孔排布 · 相对关系</h3>
    <div class="seg" style="flex-wrap:wrap">
      {#each HOLE_PATTERNS as hp}
        <button
          class={music.holePattern === hp.id ? 'active' : ''}
          onclick={() => store.updateMusic({ holePattern: hp.id })}
        >{hp.name}</button>
      {/each}
    </div>
    <div class="field">
      <label>纵向位置（占箱体长度） <span class="val">{(music.holeAxialRatio * 100).toFixed(0)}%</span></label>
      <input
        type="range" min="0.05" max="0.95" step="0.01"
        value={music.holeAxialRatio}
        oninput={(e) => store.updateMusic({ holeAxialRatio: Number((e.currentTarget as HTMLInputElement).value) })}
      />
    </div>
    <div class="field">
      <label>横向展开（占半箱宽） <span class="val">{(music.holeLateralRatio * 100).toFixed(0)}%</span></label>
      <input
        type="range" min="0" max="1" step="0.01"
        value={music.holeLateralRatio}
        oninput={(e) => store.updateMusic({ holeLateralRatio: Number((e.currentTarget as HTMLInputElement).value) })}
      />
    </div>
    <div class="field">
      <label>孔半径（占箱宽） <span class="val">{(music.holeRadiusRatio * 100).toFixed(1)}%</span></label>
      <input
        type="range" min="0.02" max="0.3" step="0.005"
        value={music.holeRadiusRatio}
        oninput={(e) => store.updateMusic({ holeRadiusRatio: Number((e.currentTarget as HTMLInputElement).value) })}
      />
    </div>
    <div class="field">
      <label>孔间相对间距系数 <span class="val">×{music.holeSpacing.toFixed(2)}</span></label>
      <input
        type="range" min="0.5" max="2" step="0.05"
        value={music.holeSpacing}
        oninput={(e) => store.updateMusic({ holeSpacing: Number((e.currentTarget as HTMLInputElement).value) })}
      />
    </div>
    <div class="field">
      <label>音阶关系对齐（孔位纵向跟随某音位）</label>
      <select
        value={music.holeAlignMarkerKey ?? ''}
        onchange={(e) => store.updateMusic({ holeAlignMarkerKey: (e.currentTarget as HTMLSelectElement).value || null })}
      >
        <option value="">— 按共鸣箱比例 —</option>
        {#each alignOptions as p}
          <option value={p.slotKey}>对齐 {p.label}（{p.slotKey}）</option>
        {/each}
      </select>
    </div>
  </section>

  <!-- 图层（功能 7） -->
  <section class="section">
    <h3>图层开关</h3>
    <div class="row wrap">
      <button class="btn sm" onclick={() => store.soloLayer('positions')}>👁 只看音位标记</button>
      <button class="btn sm" onclick={() => store.soloLayer('holes')}>只看音孔</button>
      <button class="btn sm ghost" onclick={() => store.showAllLayers()}>全部显示</button>
    </div>
    <div style="display:flex;flex-direction:column;gap:5px">
      {#each LAYER_DEFS as def}
        {@const layer = store.state.layers[def.id]}
        <div class="layer-row {layer.visible ? '' : 'off'}">
          <button
            class="eye {layer.visible ? 'on' : ''}"
            title={layer.visible ? '隐藏图层' : '显示图层'}
            onclick={() => store.toggleLayer(def.id)}
          >{layer.visible ? '👁' : '—'}</button>
          <span class="lname">
            <span class="swatch" style="background:{def.color}"></span>
            {def.name}
          </span>
          <input
            type="range" min="0.1" max="1" step="0.05"
            value={layer.opacity}
            title="图层不透明度"
            oninput={(e) => store.setLayerOpacity(def.id, Number((e.currentTarget as HTMLInputElement).value))}
          />
          <span class="opv">{Math.round(layer.opacity * 100)}</span>
        </div>
      {/each}
    </div>
    <div class="row wrap">
      <button class="btn sm {store.state.ui.showGapLabels ? 'active' : ''}" onclick={() => store.toggleGapLabels()}>
        间距数值标签
      </button>
      <button class="btn sm {store.state.ui.showDimensions ? 'active' : ''}" onclick={() => store.toggleDimensions()}>
        尺寸标注
      </button>
      <button class="btn sm" onclick={() => viewControls()?.fit()}>⛶ 适应视图</button>
    </div>
  </section>

  <!-- 均匀性检查（功能 7 延伸） -->
  <section class="section">
    <h3>排布均匀性检查</h3>
    {#if gapStats}
      <p class="hint" style="margin:0">
        相邻标记当前间距：最小 <b style="color:var(--good)">{gapStats.mn.toFixed(1)} mm</b>
        / 最大 <b style="color:var(--accent-2)">{gapStats.mx.toFixed(1)} mm</b>
        （极差比 {gapStats.ratio.toFixed(2)}）。平均律品位间距按等比收缩属正常现象；
        切到「只看音位标记」可目视检查。
      </p>
    {/if}
    <div style="display:flex;flex-direction:column;gap:4px;max-height:220px;overflow-y:auto;padding-right:2px">
      {#each gapRows as row}
        <div class="gap-row {ptLocked(row.key) ? 'locked' : ''}" title="标准间距 {row.canonicalGapMm.toFixed(1)} mm">
          <span class="g-label">{row.label}</span>
          <span class="gap-bar"><i style="width:{Math.max(3, row.ratio * 100)}%"></i></span>
          <span class="g-val">{row.gapMm.toFixed(1)}</span>
        </div>
      {/each}
    </div>
  </section>

  <!-- 校正点列表（功能 5、6） -->
  <section class="section">
    <h3>校正点 / 锁定管理（{store.state.points.length} 点 · {lockN} 锁定）</h3>
    <div class="row wrap">
      <button class="btn sm good" onclick={() => store.unlockAllAndRecompute()}>↻ 全部解除锁定并重排</button>
    </div>
    {#if orderedPoints.length === 0}
      <p class="empty-note">暂无标记点。选择音阶后会自动铺出弦位标记，选择音孔形制后生成音孔。</p>
    {:else}
      <div style="display:flex;flex-direction:column;gap:4px;max-height:260px;overflow-y:auto;padding-right:2px">
        {#each orderedPoints as p}
          <div
            class="pt-item {store.state.ui.selectedPointId === p.id ? 'selected' : ''}"
            onclick={() => store.selectPoint(p.id)}
            role="button" tabindex="0"
            onkeydown={(e) => e.key === 'Enter' && store.selectPoint(p.id)}
          >
            <span class="lock-badge" title={p.locked ? '已锁定：重算不覆盖' : '未锁定'}>{p.locked ? '🔒' : '◯'}</span>
            <span class="pt-label" title={p.holeRole ?? p.label}>
              {p.label}
              <span class="pt-group">{p.group === 'sound-holes' ? ` · 音孔${p.holeRole ? `（${p.holeRole}）` : ''}` : ' · 弦位'}</span>
              {#if p.ghost} <span style="color:var(--bad)">· 有虚影</span>{/if}
            </span>
            <span class="pt-actions">
              <button
                class="btn sm icon"
                title={p.locked ? '解锁并回到自动位置' : '锁定该点（重算保留）'}
                onclick={(e) => { e.stopPropagation(); store.toggleLock(p.id); }}
              >{p.locked ? '🔓' : '🔒'}</button>
              <button
                class="btn sm icon"
                title="恢复到自动计算位置"
                onclick={(e) => { e.stopPropagation(); store.resetPoint(p.id); }}
              >↺</button>
              <button
                class="btn sm icon danger"
                title="删除该点"
                onclick={(e) => { e.stopPropagation(); store.deletePoint(p.id); }}
              >✕</button>
            </span>
          </div>
        {/each}
      </div>
    {/if}
    <p class="hint">在画布上直接拖动任意自动点：拖走后原位留下粉色虚影，松开即自动加锁，改弦长/音阶也不会被覆盖。</p>
  </section>
</aside>
