<script lang="ts">
  import { onMount } from 'svelte';
  import type { FragmentSpec } from '../types';
  import { makeOrthoTexture } from '../render/textures';

  let { frag, size = 256 }: { frag: FragmentSpec; size?: number } = $props();
  let canvasEl: HTMLCanvasElement;

  onMount(() => {
    // 复用正射影像生成器,把同一画面绘制到面板画布
    const tex = makeOrthoTexture(frag);
    const img = tex.image as HTMLCanvasElement;
    const ctx = canvasEl.getContext('2d')!;
    canvasEl.width = img.width;
    canvasEl.height = img.height;
    ctx.drawImage(img, 0, 0);
    tex.dispose();
  });
</script>

<canvas bind:this={canvasEl} style={`width:${size}px;max-width:100%;height:auto`}></canvas>
