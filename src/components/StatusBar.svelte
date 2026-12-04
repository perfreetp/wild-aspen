<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { axisInfo, lockedCount } from '../lib/layout';

  const ax = $derived(axisInfo(store.state));
  const locked = $derived(lockedCount(store.state));
  const pointCount = $derived(store.state.points.length);
  const cursor = $derived(store.state.ui.cursorMm);
</script>

<footer class="statusbar">
  <span class="sb-item"><span class="sb-dot"></span> 就绪</span>
  <span class="sb-item">乐器 <b>{store.state.spec.name}</b>（{store.state.spec.familyName}）</span>
  <span class="sb-item sb-scale">有效弦长 {ax.length.toFixed(1)} mm</span>
  <span class="sb-item">定位点 {pointCount} · 锁定 <b style="color:var(--warn)">{locked}</b></span>
  <span class="spacer"></span>
  <span class="sb-item">
    {#if cursor}
      坐标 ({cursor.x.toFixed(0)}, {cursor.y.toFixed(0)}) mm
    {:else}
      坐标 (—, —)
    {/if}
  </span>
  <span class="sb-item">缩放 {Math.round(store.state.ui.zoom * 100)}%</span>
  <span class="sb-item muted" style="font-family:var(--font)">
    拖点校正并自动锁定 · 空白拖动平移 · 滚轮缩放 · 勾选图层检查均匀度
  </span>
</footer>
