<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { StageView } from '../pixi/StageView';
  import { store } from '../lib/store.svelte';
  import { registerViewControls, viewControls } from '../lib/viewApi';

  let host: HTMLDivElement | null = null;
  let view: StageView | null = null;
  let calMm = $state('');

  const tools = [
    { id: 'select', icon: '✥', title: '选择 / 拖动点位（空白处拖动平移）' },
    { id: 'image', icon: '🖼', title: '底图对位：拖动照片/图纸，滑块调缩放旋转' },
    { id: 'calibrate', icon: '📏', title: '比例尺标定：在底图上点两个已知距离位置' },
  ] as const;

  const cal = $derived(store.state.ui.calibration);
  const calReady = $derived(!!cal && 'p2Pixel' in cal && Boolean((cal as { p2Pixel?: unknown }).p2Pixel));

  onMount(async () => {
    if (!host) return;
    view = new StageView(host);
    await view.init();
    registerViewControls(view.controls);
    (window as unknown as { __view?: unknown }).__view = view;
  });

  onDestroy(() => {
    view?.destroy();
    registerViewControls(null);
    (window as unknown as { __view?: unknown }).__view = null;
  });

  function applyCalib() {
    const mm = Number(calMm);
    if (!Number.isFinite(mm) || mm <= 0) {
      store.toast('请输入已知距离的毫米数');
      return;
    }
    store.applyCalibration(mm);
    calMm = '';
  }
</script>

<div class="stage-wrap">
  <div class="stage-host" bind:this={host}></div>

  <!-- 左侧工具条 -->
  <div class="stage-toolbar" role="toolbar" aria-label="画布工具">
    {#each tools as t}
      <button
        class="btn icon {store.state.ui.tool === t.id ? 'active' : ''}"
        title={t.title}
        aria-label={t.title}
        onclick={() => store.setTool(t.id)}
      >
        <span style="font-size:17px;line-height:1">{t.icon}</span>
      </button>
    {/each}
    <div class="sep"></div>
    <button class="btn icon" title="适应窗口" onclick={() => viewControls()?.fit()}>⤢</button>
  </div>

  <!-- 标定输入条 -->
  {#if cal}
    <div class="calib-bar">
      <span class="cal-title">📏 比例尺标定</span>
      {#if calReady}
        <span class="hint">两点已取，输入真实距离：</span>
        <input
          type="number"
          min="1"
          placeholder="如 100"
          bind:value={calMm}
          onkeydown={(e) => e.key === 'Enter' && applyCalib()}
        />
        <span class="hint">mm</span>
        <button class="btn primary sm" onclick={applyCalib}>应用标定</button>
      {:else}
        <span class="hint">请在底图上点击第 2 个点（第 1 点已记录）</span>
      {/if}
      <button class="btn danger sm" onclick={() => store.cancelCalibration()}>取消</button>
    </div>
  {/if}

  <!-- 右下缩放簇 -->
  <div class="zoom-cluster">
    <button class="btn" title="缩小" onclick={() => viewControls()?.zoomOut()}>−</button>
    <span class="zoom-pct">{Math.round(store.state.ui.zoom * 100)}%</span>
    <button class="btn" title="放大" onclick={() => viewControls()?.zoomIn()}>+</button>
    <button class="btn" title="适应窗口" onclick={() => viewControls()?.fit()}>⛶</button>
  </div>
</div>
