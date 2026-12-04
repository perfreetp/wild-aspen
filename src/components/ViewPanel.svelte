<script lang="ts">
  import { activePreset } from '../stores/app';
  import { VIEW_PRESETS } from '../render/cameraRig';

  let { onSelect }: { onSelect: (id: string) => void } = $props();
</script>

<div class="panel">
  <h3>登记视点</h3>
  <div class="grid">
    {#each VIEW_PRESETS as v (v.id)}
      <button
        class="view"
        class:on={$activePreset === v.id}
        onclick={() => {
          activePreset.set(v.id);
          onSelect(v.id);
        }}
      >
        <span class="idx">{VIEW_PRESETS.indexOf(v) + 1}</span>
        {v.name}
      </button>
    {/each}
  </div>
  <p class="hint">切换时相机路径平滑,剖切位置随视点一并恢复。</p>
</div>

<style>
  h3 {
    margin: 0 0 8px;
    font-size: 14px;
    color: #e8ecf1;
  }
  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  .view {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 9px 8px;
    font-size: 12px;
    border-radius: 8px;
    border: 1px solid #333a42;
    background: #262b32;
    color: #c6cdd6;
    cursor: pointer;
    text-align: left;
  }
  .view.on {
    border-color: #5d7fa3;
    background: #2f3d4d;
    color: #cfe2f8;
  }
  .idx {
    display: inline-flex;
    width: 18px;
    height: 18px;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    background: #3a4450;
    font-family: monospace;
    font-size: 11px;
    flex: none;
  }
  .view.on .idx {
    background: #5d7fa3;
    color: #fff;
  }
  .hint {
    margin: 8px 0 0;
    font-size: 11px;
    color: #8b95a1;
    line-height: 1.5;
  }
</style>
