<script lang="ts">
  import { goodsDisplay } from '../stores/app';
  import type { GoodsDisplay as Mode, GoodsSpec } from '../types';

  let { goods }: { goods: GoodsSpec[] } = $props();

  const modes: Array<{ id: Mode; name: string }> = [
    { id: 'all', name: '一键全显' },
    { id: 'plan-only', name: '仅原位图编号' },
    { id: 'hidden', name: '全部隐藏' },
  ];

  const planCount = $derived(goods.filter((g) => g.planId).length);
  const movedCount = $derived(goods.length - planCount);
</script>

<div class="panel">
  <h3>随葬品分组</h3>
  <div class="modes">
    {#each modes as m (m.id)}
      <button
        class="mode"
        class:on={$goodsDisplay === m.id}
        onclick={() => goodsDisplay.set(m.id)}
      >
        {m.name}
      </button>
    {/each}
  </div>
  <ul class="list">
    {#each goods as g (g.id)}
      <li class:muted={!g.planId && $goodsDisplay === 'plan-only'}>
        <span class="no">{g.id}</span>
        <span class="label">{g.label}</span>
        {#if g.planId}
          <span class="plan">{g.planId}</span>
        {:else}
          <span class="moved-tag">已揭取·无原位号</span>
        {/if}
      </li>
    {/each}
  </ul>
  <p class="summary">原位图编号 {planCount} 件,已揭取 {movedCount} 件</p>
</div>

<style>
  .panel h3 {
    margin: 0 0 8px;
    font-size: 14px;
    color: #e8ecf1;
  }
  .modes {
    display: flex;
    gap: 6px;
    margin-bottom: 10px;
  }
  .mode {
    flex: 1;
    padding: 7px 4px;
    font-size: 12px;
    border-radius: 7px;
    border: 1px solid #333a42;
    background: #262b32;
    color: #c6cdd6;
    cursor: pointer;
  }
  .mode.on {
    border-color: #5d7fa3;
    background: #2f3d4d;
    color: #cfe2f8;
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 210px;
    overflow-y: auto;
  }
  li {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    color: #c6cdd6;
    padding: 4px 6px;
    border-radius: 6px;
    background: #23282e;
  }
  li.muted {
    opacity: 0.4;
  }
  .no {
    font-family: monospace;
    color: #8ec6ff;
    flex: none;
  }
  .label {
    flex: 1;
  }
  .plan {
    font-family: monospace;
    font-size: 11px;
    color: #9ad0a0;
    background: #243024;
    padding: 1px 6px;
    border-radius: 4px;
  }
  .moved-tag {
    font-size: 11px;
    color: #d8a48f;
    background: #3a2a22;
    padding: 1px 6px;
    border-radius: 4px;
  }
  .summary {
    margin: 8px 0 0;
    font-size: 11px;
    color: #8b95a1;
  }
</style>
