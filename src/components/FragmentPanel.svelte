<script lang="ts">
  import { fragmentNudge, selectedFragment } from '../stores/app';
  import type { FragmentSpec } from '../types';
  import OrthoCanvas from './OrthoCanvas.svelte';

  function surfaceName(s: FragmentSpec['surface']): string {
    return (
      {
        'west-wall': '西壁',
        'east-wall': '东壁',
        'front-wall': '前壁',
        'rear-wall': '后壁',
        vault: '筒拱',
        dome: '穹窿顶',
      }[s] ?? s
    );
  }

  let { fragments }: { fragments: FragmentSpec[] } = $props();

  const selId = $derived($selectedFragment);
  const frag = $derived(fragments.find((f) => f.id === selId) ?? fragments[0]);
  const nudgeMap = $derived($fragmentNudge);
  const damageName: Record<string, string> = {
    crack: '裂隙',
    loss: '地仗脱落',
    flaking: '起甲',
    stain: '水渍',
  };

  function setNudge(axis: 'du' | 'dv' | 'dn', value: number) {
    if (!frag) return;
    fragmentNudge.update((m) => ({
      ...m,
      [frag.id]: { du: m[frag.id]?.du ?? 0, dv: m[frag.id]?.dv ?? 0, dn: m[frag.id]?.dn ?? 0, [axis]: value },
    }));
  }

  function resetNudge() {
    if (!frag) return;
    fragmentNudge.update((m) => {
      const next = { ...m };
      delete next[frag.id];
      return next;
    });
  }

  const current = $derived(
    frag ? (nudgeMap[frag.id] ?? { du: 0, dv: 0, dn: 0 }) : { du: 0, dv: 0, dn: 0 },
  );
  // 总偏移 = 登记初始偏差 + 人工微调;全为 0 表示与相邻块拼缝归位
  const total = $derived({
    du: (frag?.initialNudge?.du ?? 0) + current.du,
    dv: (frag?.initialNudge?.dv ?? 0) + current.dv,
    dn: (frag?.initialNudge?.dn ?? 0) + current.dn,
  });
  const aligned = $derived(
    Math.abs(total.du) < 0.005 && Math.abs(total.dv) < 0.005 && Math.abs(total.dn) < 0.005,
  );
</script>

<div class="panel">
  <h3>壁画残片与归位核对</h3>
  {#if frag}
    <select value={frag.id} onchange={(e) => selectedFragment.set(e.currentTarget.value)}>
    {#each fragments as f (f.id)}
      <option value={f.id}>
        {f.id} · {surfaceName(f.surface)}{f.note ? ` — ${f.note}` : ''}
      </option>
    {/each}
  </select>

  <!-- 正射影像(与 three 中贴图同源,这里放大展示残损分区) -->
  <div class="ortho" data-id={frag.id}>
    <OrthoCanvas {frag} />
  </div>

  <div class="zones">
    <h4>残损分区({frag.damageZones.length})</h4>
    {#each frag.damageZones as z (z.id)}
      <div class="zone">
        <span class="badge kind-{z.kind}">{damageName[z.kind]}</span>
        <span>{z.label}</span>
      </div>
    {/each}
  </div>

  <div class="nudge">
    <h4>归位微调(米)<span class:aligned class="status">{aligned ? '已归位·拼缝闭合' : '错缝中'}</span></h4>
    <label>
      横向 u
      <input
        type="range"
        min="-0.2"
        max="0.2"
        step="0.005"
        value={current.du}
        oninput={(e) => setNudge('du', Number(e.currentTarget.value))}
      />
      <em>{current.du.toFixed(3)}</em>
    </label>
    <label>
      竖向 v
      <input
        type="range"
        min="-0.2"
        max="0.2"
        step="0.005"
        value={current.dv}
        oninput={(e) => setNudge('dv', Number(e.currentTarget.value))}
      />
      <em>{current.dv.toFixed(3)}</em>
    </label>
    <label>
      法向 n
      <input
        type="range"
        min="-0.2"
        max="0.2"
        step="0.005"
        value={current.dn}
        oninput={(e) => setNudge('dn', Number(e.currentTarget.value))}
      />
      <em>{current.dn.toFixed(3)}</em>
    </label>
    <div class="total">
      总偏移:Δu {total.du.toFixed(3)} · Δv {total.dv.toFixed(3)} · Δn {total.dn.toFixed(3)}
    </div>
    <button class="reset" onclick={resetNudge}>微调归零(保留登记偏差)</button>
    {#if frag.id === 'M037'}
      <p class="workflow">
        核对流程:横剖切到 M037 发现左臂与相邻块对不上缝 → 翻纵剖叠看 → 调 v/n 归位
        → 切回横剖核对拼缝。
      </p>
    {/if}
  </div>
  {:else}
    <p class="empty">墓室实体构建中…</p>
  {/if}
</div>

<style>
  .panel h3 {
    margin: 0 0 8px;
    font-size: 14px;
    color: #e8ecf1;
  }
  select {
    width: 100%;
    padding: 7px 8px;
    border-radius: 7px;
    border: 1px solid #333a42;
    background: #262b32;
    color: #d8dee6;
    font-size: 12px;
  }
  .ortho {
    margin: 10px 0;
    border-radius: 8px;
    overflow: hidden;
    border: 1px solid #333a42;
    background: #22262c;
  }
  .ortho :global(canvas) {
    width: 100%;
    display: block;
  }
  h4 {
    margin: 10px 0 6px;
    font-size: 12px;
    color: #b6c0cb;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .zones {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .zone {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 12px;
    color: #c6cdd6;
    background: #23282e;
    padding: 5px 8px;
    border-radius: 6px;
  }
  .badge {
    flex: none;
    font-size: 11px;
    padding: 1px 7px;
    border-radius: 4px;
    background: #3a4450;
  }
  .kind-crack {
    background: #4a3228;
    color: #e0a08a;
  }
  .kind-loss {
    background: #4a3d28;
    color: #e0c88a;
  }
  .kind-flaking {
    background: #44402e;
    color: #ddd0a0;
  }
  .kind-stain {
    background: #34383c;
    color: #aeb8c2;
  }
  .nudge label {
    display: grid;
    grid-template-columns: 48px 1fr 52px;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    color: #c6cdd6;
    margin: 6px 0;
  }
  .nudge em {
    font-style: normal;
    font-family: monospace;
    font-size: 11px;
    color: #8ec6ff;
    text-align: right;
  }
  input[type='range'] {
    accent-color: #5d7fa3;
  }
  .total {
    font-family: monospace;
    font-size: 11px;
    color: #9aa5b0;
    margin: 6px 0;
  }
  .status {
    font-size: 11px;
    color: #d8a48f;
  }
  .status.aligned {
    color: #9ad0a0;
  }
  .reset {
    width: 100%;
    padding: 7px;
    border-radius: 7px;
    border: 1px solid #333a42;
    background: #262b32;
    color: #c6cdd6;
    font-size: 12px;
    cursor: pointer;
  }
  .workflow {
    margin: 8px 0 0;
    font-size: 11px;
    color: #8b95a1;
    line-height: 1.6;
    background: #23282e;
    padding: 8px;
    border-radius: 7px;
  }
  .empty {
    font-size: 12px;
    color: #8b95a1;
    padding: 12px 0;
  }
</style>
