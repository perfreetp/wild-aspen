<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { ViewerController } from './render/viewerController';
  import { CameraRig, VIEW_PRESETS } from './render/cameraRig';
  import { activePreset, cutState } from './stores/app';
  import LayerPanel from './components/LayerPanel.svelte';
  import GoodsPanel from './components/GoodsPanel.svelte';
  import ViewPanel from './components/ViewPanel.svelte';
  import CutPanel from './components/CutPanel.svelte';
  import FragmentPanel from './components/FragmentPanel.svelte';

  let containerEl: HTMLElement;
  let viewer = $state<ViewerController>();
  let rig = $state<CameraRig>();
  let ready = $state(false);
  let resizeObs: ResizeObserver;

  onMount(() => {
    const el = containerEl!;
    ViewerController.create(el)
      .then((v) => {
        viewer = v;
        rig = new CameraRig(v.camera, v.renderer.domElement);
        rig.onCutInterp = (cut) => {
          // 飞行途中实时插值剖切位置
          cutState.set(cut);
        };
        v.onFrame = () => rig!.update();
        ready = true;
      })
      .catch((err) => console.error('墓室初始化失败:', err));

    resizeObs = new ResizeObserver(() => {
      if (viewer) viewer.resize(el.clientWidth, el.clientHeight);
    });
    resizeObs.observe(el);
  });

  function selectPreset(id: string) {
    const preset = VIEW_PRESETS.find((v) => v.id === id);
    if (!preset || !rig || !viewer) return;
    const target = rig.flyToWithCut(preset, $cutState);
    activePreset.set(id);
    cutState.set(target);
  }

  // 手动 Orbit 时取消视点高亮
  function onPointerDown() {
    activePreset.set('');
  }

  onDestroy(() => {
    resizeObs?.disconnect();
    rig?.dispose();
    viewer?.dispose();
  });

  const fallbackBounds = { min: [0, 0, 0] as [number, number, number], max: [1, 1, 1] as [number, number, number] };
  const bounds = $derived(viewer?.getBounds() ?? fallbackBounds);
  const survey = $derived(viewer?.getBuild().survey);
  const fragments = $derived(viewer?.getBuild().fragments ?? []);
  const goods = $derived(viewer?.getBuild().goods ?? []);
</script>

<div class="app">
  <header>
    <h1>墓室剖切展示系统</h1>
    <span class="sub">全站仪实体建模 · manifold-3d 布尔剖切 · 券砖断口叠砌 · 残片归位核对</span>
  </header>

  <main>
    <aside class="sidebar left">
      <div class="panel-block"><ViewPanel onSelect={selectPreset} /></div>
      {#if survey}
        <div class="panel-block">
          <CutPanel survey={survey} bounds={bounds} fragments={fragments} />
        </div>
      {/if}
    </aside>

    <section
      class="viewport"
      bind:this={containerEl}
      onpointerdown={onPointerDown}
      role="application"
      aria-label="三维墓室视口"
    >
      {#if !ready}
        <div class="loading">正在构建墓室实体与初始化 manifold wasm…</div>
      {/if}
      <div class="hud">
        <span class="hud-item red">红线=纵剖 X</span>
        <span class="hud-item blue">蓝线=横剖 Z</span>
        <span class="hud-item">拖动控制线实时重算,断口实心封盖</span>
      </div>
    </section>

    <aside class="sidebar right">
      <div class="panel-block"><LayerPanel /></div>
      <div class="panel-block"><GoodsPanel {goods} /></div>
      <div class="panel-block"><FragmentPanel {fragments} /></div>
    </aside>
  </main>
</div>

<style>
  .app {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  header {
    display: flex;
    align-items: baseline;
    gap: 14px;
    padding: 10px 18px;
    border-bottom: 1px solid var(--border);
    background: #1e2228;
    flex: none;
  }
  h1 {
    margin: 0;
    font-size: 17px;
    font-weight: 600;
  }
  .sub {
    font-size: 12px;
    color: var(--muted);
  }
  main {
    flex: 1;
    display: grid;
    grid-template-columns: 300px 1fr 330px;
    min-height: 0;
  }
  .sidebar {
    overflow-y: auto;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    background: var(--bg);
  }
  .viewport {
    position: relative;
    min-width: 0;
    background: #1c1f24;
  }
  .viewport :global(canvas) {
    display: block;
  }
  .loading {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--muted);
    font-size: 14px;
    pointer-events: none;
  }
  .hud {
    position: absolute;
    left: 12px;
    bottom: 12px;
    display: flex;
    gap: 12px;
    pointer-events: none;
  }
  .hud-item {
    font-size: 11px;
    color: #c6cdd6;
    background: rgba(20, 24, 28, 0.78);
    padding: 4px 10px;
    border-radius: 20px;
    border: 1px solid var(--border);
  }
  .hud-item.red {
    color: #ff8a7d;
  }
  .hud-item.blue {
    color: #8ec6ff;
  }
  @media (max-width: 1200px) {
    main {
      grid-template-columns: 260px 1fr 290px;
    }
  }
</style>
