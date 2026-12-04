<script lang="ts">
  import { store } from '../lib/store.svelte';
  import {
    buildSVG,
    buildGroupedJSON,
    exportPNG,
    downloadText,
    DEFAULT_EXPORT_OPTIONS,
    type ExportGroupOptions,
  } from '../lib/exporter';

  let opts = $state<ExportGroupOptions>({ ...DEFAULT_EXPORT_OPTIONS });
  let busyPng = $state(false);
  let projectInput: HTMLInputElement | null = null;

  const groupRows: { key: keyof ExportGroupOptions; name: string; desc: string }[] = [
    { key: 'outline', name: '结构轮廓组', desc: '琴筒 / 琴杆 / 琴头矢量轮廓' },
    { key: 'strings', name: '弦层组', desc: '各弦连线 + 两个弦枕定位点' },
    { key: 'positions', name: '弦位标记组', desc: '音阶 / 品位标记与标签（含锁定态）' },
    { key: 'holes', name: '音孔组', desc: '按比例与音阶关系排布的音孔' },
    { key: 'ghosts', name: '偏差虚影组', desc: '手工拖走点的原位置对照' },
    { key: 'dimensions', name: '尺寸标注组', desc: '有效弦长与琴筒尺寸' },
  ];

  function doSVG() {
    const svg = buildSVG(store.state, opts);
    downloadText(`instrument-markers-${store.state.instrumentId}.svg`, svg, 'image/svg+xml');
    store.toast('已导出按部件分组的 SVG 标记层（透明背景，mm 坐标）');
  }

  async function doPNG() {
    busyPng = true;
    try {
      await exportPNG(store.state, opts, 4);
      store.toast('已导出透明背景 PNG 标记层（4 px/mm）');
    } catch (e) {
      store.toast(e instanceof Error ? e.message : 'PNG 导出失败');
    } finally {
      busyPng = false;
    }
  }

  function doGroupedJSON() {
    const json = JSON.stringify(buildGroupedJSON(store.state), null, 2);
    downloadText(`instrument-layout-groups-${store.state.instrumentId}.json`, json, 'application/json');
    store.toast('已导出按部件分组的排布 JSON');
  }

  function doProjectExport() {
    downloadText(`instrument-project-${store.state.instrumentId}.json`, store.exportProjectJSON(), 'application/json');
    store.toast('工程文件已导出（含底图与全部校正）');
  }

  async function onProjectImport(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const text = await file.text();
    store.importProjectJSON(text);
    input.value = '';
  }
</script>

{#if store.state.ui.exportOpen}
  <div class="modal-backdrop" onclick={() => store.setExportOpen(false)}>
    <div class="modal" role="dialog" aria-modal="true" aria-label="导出标记层" onclick={(e) => e.stopPropagation()}>
      <h2>⬇ 导出排布标记层</h2>
      <p class="sub">
        所有导出均以 mm 为坐标单位、按部件分组，可直接叠加到结构讲解镜头（SVG 可导入剪辑/设计软件并按组显隐；PNG 为透明位图）。
      </p>

      <div style="display:flex;flex-direction:column;gap:6px">
        {#each groupRows as row}
          <label class="opt-check">
            <input type="checkbox" checked={opts[row.key]} onchange={(e) => (opts[row.key] = (e.currentTarget as HTMLInputElement).checked)} />
            <span style="flex:1">
              <b>{row.name}</b>
              <span class="muted small" style="margin-left:8px">{row.desc}</span>
            </span>
          </label>
        {/each}
      </div>

      <div class="export-grid">
        <button class="btn export-card" onclick={doSVG}>
          <span class="ec-icon">🧩</span>
          <span class="ec-title">SVG 分组标记层</span>
          <span class="ec-desc">矢量、透明、含 layer-* 分组与 data 属性，适合叠加讲解镜头</span>
        </button>
        <button class="btn export-card" disabled={busyPng} onclick={doPNG}>
          <span class="ec-icon">🖼</span>
          <span class="ec-title">{busyPng ? '栅格化中…' : 'PNG 透明位图'}</span>
          <span class="ec-desc">按 4 px/mm 栅格化所选分组，可直接作为视频叠加层</span>
        </button>
        <button class="btn export-card" onclick={doGroupedJSON}>
          <span class="ec-icon">📦</span>
          <span class="ec-title">分组排布 JSON</span>
          <span class="ec-desc">按部件分组的坐标 / 锁定 / 虚影数据，供二次开发</span>
        </button>
      </div>

      <div class="divider"></div>
      <p class="sub" style="margin:0">工程备份（含导入的照片/图纸与全部状态）：</p>
      <div class="row wrap">
        <button class="btn" onclick={doProjectExport}>💾 导出工程 JSON</button>
        <input bind:this={projectInput} type="file" accept="application/json,.json" hidden onchange={onProjectImport} />
        <button class="btn" onclick={() => projectInput?.click()}>📂 导入工程 JSON</button>
        <button class="btn danger" onclick={() => { if (confirm('确定重置为初始示例工程？当前底图与校正将被清空。')) store.resetAll(); }}>
          ↺ 重置整个工程
        </button>
      </div>

      <div class="modal-footer">
        <button class="btn primary" onclick={() => store.setExportOpen(false)}>完成</button>
      </div>
    </div>
  </div>
{/if}
