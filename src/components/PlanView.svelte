<script lang="ts">
  import { cutState, selectedFragment } from '../stores/app';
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

  // SVG 俯视平面:X 横向、Z 纵向
  const W = 260;
  const H = 340;
  const pad = 14;
  const sx = (x: number) =>
    pad + ((x - bounds.min[0]) / (bounds.max[0] - bounds.min[0])) * (W - pad * 2);
  const sz = (z: number) =>
    pad + ((z - bounds.min[2]) / (bounds.max[2] - bounds.min[2])) * (H - pad * 2);
  const invX = (px: number) =>
    bounds.min[0] + ((px - pad) / (W - pad * 2)) * (bounds.max[0] - bounds.min[0]);
  const invZ = (py: number) =>
    bounds.min[2] + ((py - pad) / (H - pad * 2)) * (bounds.max[2] - bounds.min[2]);
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

  let dragging: 'long' | 'trans' | null = null;
  let svgEl: SVGSVGElement;

  function pointerToSvg(ev: PointerEvent) {
    const rect = svgEl.getBoundingClientRect();
    return {
      x: ((ev.clientX - rect.left) / rect.width) * W,
      y: ((ev.clientY - rect.top) / rect.height) * H,
    };
  }

  function onDown(which: 'long' | 'trans', ev: PointerEvent) {
    dragging = which;
    (ev.target as Element).setPointerCapture(ev.pointerId);
  }
  function onMove(ev: PointerEvent) {
    if (!dragging) return;
    const p = pointerToSvg(ev);
    cutState.update((c) => {
      const next = { ...c };
      if (dragging === 'long') {
        next.mode = c.mode === 'transverse' ? 'both' : 'longitudinal';
        next.longitudinalX = clamp(invX(p.x), bounds.min[0], bounds.max[0]);
      } else {
        next.mode = c.mode === 'longitudinal' ? 'both' : 'transverse';
        next.transverseZ = clamp(invZ(p.y), bounds.min[2], bounds.max[2]);
      }
      return next;
    });
  }
  function onUp() {
    dragging = null;
  }

  // 残片平面投影:直墙残片按所在壁面贴边显示,穹顶残片投影到球心范围
  const markers = $derived(
    fragments.map((f) => {
      if (f.surface === 'dome') {
        const r = survey.chamber.domeInnerR * Math.sin(f.v);
        return {
          id: f.id,
          x: sx(r * Math.cos(f.u)),
          y: sz(survey.chamber.domeCenterZ + r * Math.sin(f.u)),
          dome: true,
        };
      }
      const x =
        f.surface === 'west-wall'
          ? sx(survey.chamber.xMin)
          : f.surface === 'east-wall'
            ? sx(survey.chamber.xMax)
            : sx(f.u);
      const z =
        f.surface === 'front-wall'
          ? sz(survey.chamber.zMin)
          : f.surface === 'rear-wall'
            ? sz(survey.chamber.zMax)
            : sz(f.u);
      return { id: f.id, x, y: z, dome: false };
    }),
  );

  const c = $derived(survey.chamber);
  const p = $derived(survey.passage);
  const cutVal = $derived($cutState);
  const selId = $derived($selectedFragment);
</script>

<svg
  bind:this={svgEl}
  viewBox="0 0 {W} {H}"
  class="plan"
  onpointermove={onMove}
  onpointerup={onUp}
  onpointercancel={onUp}
  role="img"
  aria-label="剖切控制线平面图,可拖动红线纵剖与蓝线横剖"
>
  <rect
    x={sx(-p.halfWidth - p.liningThickness)}
    y={sz(p.zStart)}
    width={sx(p.halfWidth + p.liningThickness) - sx(-p.halfWidth - p.liningThickness)}
    height={sz(p.zEnd) - sz(p.zStart)}
    class="outline passage"
  />
  <rect
    x={sx(c.xMin - c.wallThickness)}
    y={sz(c.zMin)}
    width={sx(c.xMax + c.wallThickness) - sx(c.xMin - c.wallThickness)}
    height={sz(c.zMax + c.wallThickness) - sz(c.zMin)}
    class="outline chamber"
  />
  <circle
    cx={sx(0)}
    cy={sz(c.domeCenterZ)}
    r={sx(c.domeInnerR) - sx(0)}
    class="outline dome"
  />
  <line x1={sx(0)} y1={sz(p.zStart)} x2={sx(0)} y2={sz(p.zEnd)} class="centerline" />

  <!-- 残片投影 -->
  {#each markers as m (m.id)}
    <circle
      cx={m.x}
      cy={m.y}
      r={m.id === selId ? 5 : 2.6}
      class={m.id === selId ? 'marker selected' : 'marker'}
      onpointerdown={() => selectedFragment.set(m.id)}
      role="button"
      tabindex="-1"
      aria-label={`残片 ${m.id}`}
    >
      <title>{m.id}</title>
    </circle>
  {/each}

  {#if cutVal.mode === 'longitudinal' || cutVal.mode === 'both'}
    <line
      x1={sx(cutVal.longitudinalX)}
      y1={pad}
      x2={sx(cutVal.longitudinalX)}
      y2={H - pad}
      class="cut-line long"
    />
    <g
      class="handle"
      onpointerdown={(e) => onDown('long', e)}
      style="cursor: ew-resize"
      role="slider"
      tabindex="0"
      aria-label="纵剖控制线"
      aria-valuenow={cutVal.longitudinalX}
    >
      <circle cx={sx(cutVal.longitudinalX)} cy={pad + 10} r="7" class="long-dot" />
      <circle cx={sx(cutVal.longitudinalX)} cy={H - pad - 10} r="7" class="long-dot" />
    </g>
  {/if}

  {#if cutVal.mode === 'transverse' || cutVal.mode === 'both'}
    <line
      x1={pad}
      y1={sz(cutVal.transverseZ)}
      x2={W - pad}
      y2={sz(cutVal.transverseZ)}
      class="cut-line trans"
    />
    <g
      class="handle"
      onpointerdown={(e) => onDown('trans', e)}
      style="cursor: ns-resize"
      role="slider"
      tabindex="0"
      aria-label="横剖控制线"
      aria-valuenow={cutVal.transverseZ}
    >
      <circle cx={pad + 10} cy={sz(cutVal.transverseZ)} r="7" class="trans-dot" />
      <circle cx={W - pad - 10} cy={sz(cutVal.transverseZ)} r="7" class="trans-dot" />
    </g>
  {/if}

  <text x={pad + 2} y={pad + 12} class="tag">墓道口</text>
  <text x={pad + 2} y={H - pad - 2} class="tag">墓室后壁</text>
</svg>

<style>
  .plan {
    width: 100%;
    height: auto;
    background: #22262c;
    border-radius: 8px;
    touch-action: none;
    user-select: none;
  }
  .outline {
    fill: rgba(255, 255, 255, 0.05);
    stroke: #8b95a1;
    stroke-width: 1.4;
  }
  .outline.passage {
    stroke-dasharray: 4 3;
  }
  .outline.dome {
    fill: rgba(120, 160, 220, 0.08);
    stroke: #7fa8d8;
  }
  .centerline {
    stroke: #5d6b7a;
    stroke-width: 1;
    stroke-dasharray: 6 4;
  }
  .cut-line {
    stroke-width: 2;
    stroke-dasharray: 7 4;
  }
  .cut-line.long {
    stroke: #ff5a4a;
  }
  .cut-line.trans {
    stroke: #4aa8ff;
  }
  .marker {
    fill: #d8c49a;
    stroke: #22262c;
    stroke-width: 0.8;
  }
  .marker.selected {
    fill: #ffd24a;
    stroke: #fff;
  }
  .long-dot {
    fill: #ff8a7d;
    stroke: #22262c;
    stroke-width: 1.5;
  }
  .trans-dot {
    fill: #8ec6ff;
    stroke: #22262c;
    stroke-width: 1.5;
  }
  .tag {
    fill: #aab4bf;
    font-size: 10px;
    font-family: monospace;
  }
</style>
