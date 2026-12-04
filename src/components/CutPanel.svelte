<script lang="ts">
  import { cutState, cutPerf } from '../stores/app';
  import PlanView from './PlanView.svelte';
  import type { FragmentSpec, SurveySpec } from '../types';

  let {
    survey,
    bounds,
    fragments,
  }: {
    survey: SurveySpec;
    bounds: { min: number[]; max: number[] };
    fragments: FragmentSpec[];
  } = $props();

  const cut = $derived($cutState);
  const perf = $derived($cutPerf);

  const xRange = $derived<[number, number]>([bounds.min[0], bounds.max[0]]);
  const zRange = $derived<[number, number]>([bounds.min[2], bounds.max[2]]);
</script>

<div class="panel">
  <h3>剖切控制(两条可拖动控制线)</h3>
  <PlanView {survey} {bounds} {fragments} />

  <div class="modes">
    <button class:on={cut.mode === 'none'} onclick={() => cutState.update((c) => ({ ...c, mode: 'none' }))}>
      不剖
    </button>
    <button
      class:on={cut.mode === 'longitudinal'}
      onclick={() => cutState.update((c) => ({ ...c, mode: 'longitudinal' }))}
    >
      纵剖
    </button>
    <button
      class:on={cut.mode === 'transverse'}
      onclick={() => cutState.update((c) => ({ ...c, mode: 'transverse' }))}
    >
      横剖
    </button>
    <button class:on={cut.mode === 'both'} onclick={() => cutState.update((c) => ({ ...c, mode: 'both' }))}>
      双剖
    </button>
  </div>

  <label class="slider">
    <span>
      纵剖面 X
      <em class="long">{cut.longitudinalX.toFixed(2)} m</em>
      <small>沿墓道中线推进</small>
    </span>
    <input
      type="range"
      min={xRange[0]}
      max={xRange[1]}
      step="0.02"
      value={cut.longitudinalX}
      oninput={(e) =>
        cutState.update((c) => ({
          ...c,
          mode: c.mode === 'transverse' ? 'both' : 'longitudinal',
          longitudinalX: Number(e.currentTarget.value),
        }))}
    />
    <span class="keep">
      保留
      <button
        class:on={cut.longitudinalKeep === 'positive'}
        onclick={() => cutState.update((c) => ({ ...c, longitudinalKeep: 'positive' }))}
      >
        东半
      </button>
      <button
        class:on={cut.longitudinalKeep === 'negative'}
        onclick={() => cutState.update((c) => ({ ...c, longitudinalKeep: 'negative' }))}
      >
        西半
      </button>
    </span>
  </label>

  <label class="slider">
    <span>
      横剖面 Z
      <em class="trans">{cut.transverseZ.toFixed(2)} m</em>
      <small>墓室里平移</small>
    </span>
    <input
      type="range"
      min={zRange[0]}
      max={zRange[1]}
      step="0.02"
      value={cut.transverseZ}
      oninput={(e) =>
        cutState.update((c) => ({
          ...c,
          mode: c.mode === 'longitudinal' ? 'both' : 'transverse',
          transverseZ: Number(e.currentTarget.value),
        }))}
    />
    <span class="keep">
      保留
      <button
        class:on={cut.transverseKeep === 'positive'}
        onclick={() => cutState.update((c) => ({ ...c, transverseKeep: 'positive' }))}
      >
        后侧
      </button>
      <button
        class:on={cut.transverseKeep === 'negative'}
        onclick={() => cutState.update((c) => ({ ...c, transverseKeep: 'negative' }))}
      >
        前侧
      </button>
    </span>
  </label>

  <p class="perf">
    本轮 manifold 布尔:剖切 {perf.meshCount} 个实体,耗时 {perf.elapsed} ms(Worker 并行,不阻塞渲染)
  </p>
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
    margin: 10px 0;
  }
  .modes button {
    flex: 1;
    padding: 6px 0;
    font-size: 12px;
    border-radius: 7px;
    border: 1px solid #333a42;
    background: #262b32;
    color: #c6cdd6;
    cursor: pointer;
  }
  .modes button.on {
    border-color: #5d7fa3;
    background: #2f3d4d;
    color: #cfe2f8;
  }
  .slider {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 10px 0;
    font-size: 12px;
    color: #c6cdd6;
  }
  .slider > span {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }
  .slider small {
    color: #8b95a1;
  }
  em {
    font-style: normal;
    font-family: monospace;
  }
  em.long {
    color: #ff8a7d;
  }
  em.trans {
    color: #8ec6ff;
  }
  input[type='range'] {
    width: 100%;
    accent-color: #5d7fa3;
  }
  .keep {
    display: flex;
    align-items: center;
    gap: 6px;
    color: #8b95a1;
  }
  .keep button {
    padding: 3px 9px;
    font-size: 11px;
    border-radius: 6px;
    border: 1px solid #333a42;
    background: #262b32;
    color: #c6cdd6;
    cursor: pointer;
  }
  .keep button.on {
    border-color: #5d7fa3;
    background: #2f3d4d;
  }
  .perf {
    margin: 8px 0 0;
    font-size: 11px;
    color: #7fb08a;
    line-height: 1.5;
  }
</style>
