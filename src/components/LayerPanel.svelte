<script lang="ts">
  import { layerVisibility } from '../stores/app';
  import type { LayerId } from '../types';

  const layers: Array<{ id: LayerId; name: string; hint: string; color: string }> = [
    { id: 'pit', name: '墓圹土层', hint: '生土/墓道沟槽', color: '#8a6f4d' },
    { id: 'brick', name: '券砖层', hint: '墙身·起券·穹窿', color: '#b07a4e' },
    { id: 'plaster', name: '白灰地仗层', hint: '内壁白灰面', color: '#e6e0d2' },
    { id: 'fragments', name: '壁画残片', hint: '揭取块编号挂接', color: '#d8b878' },
    { id: 'goods', name: '随葬品', hint: '单独分组控制', color: '#9c7a48' },
  ];

  function toggle(id: LayerId) {
    layerVisibility.update((v) => ({ ...v, [id]: !v[id] }));
  }
</script>

<div class="panel">
  <h3>图层显隐</h3>
  <p class="tip">看壁画藏券砖,看结构藏残片——各层独立,不做合并。</p>
  {#each layers as l (l.id)}
    <button class="row" class:on={$layerVisibility[l.id]} onclick={() => toggle(l.id)}>
      <span class="swatch" style={`background:${l.color}`}></span>
      <span class="text">
        <strong>{l.name}</strong>
        <small>{l.hint}</small>
      </span>
      <span class="switch">{$layerVisibility[l.id] ? '◉' : '○'}</span>
    </button>
  {/each}
</div>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  h3 {
    margin: 0 0 2px;
    font-size: 14px;
    color: #e8ecf1;
  }
  .tip {
    margin: 0 0 6px;
    font-size: 11px;
    color: #8b95a1;
    line-height: 1.5;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 8px;
    border: 1px solid #333a42;
    background: #262b32;
    color: #c6cdd6;
    cursor: pointer;
    text-align: left;
  }
  .row.on {
    border-color: #5d7fa3;
    background: #2c3540;
  }
  .swatch {
    width: 14px;
    height: 14px;
    border-radius: 4px;
    flex: none;
  }
  .text {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
  }
  .text strong {
    font-size: 13px;
  }
  .text small {
    color: #8b95a1;
    font-size: 11px;
  }
  .switch {
    font-size: 16px;
    color: #7fb0e6;
  }
  .row:not(.on) .switch {
    color: #5a636d;
  }
</style>
