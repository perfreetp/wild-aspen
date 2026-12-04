<script lang="ts">
  import { store } from '../lib/store.svelte';

  let photoInput: HTMLInputElement | null = null;
  let drawingInput: HTMLInputElement | null = null;

  async function onPick(e: Event, kind: 'photo' | 'drawing') {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (file) await store.addImageFile(file, kind);
    input.value = '';
  }
</script>

<header class="topbar">
  <div class="brand">
    <div class="brand-mark">🎻</div>
    <div style="min-width:0">
      <div class="brand-title">乐器面板 · 弦位与音孔排布系统</div>
      <div class="brand-sub">Svelte 5 + PixiJS v8 · mm 图纸坐标 · 分组标记层导出</div>
    </div>
  </div>
  <div class="topbar-spacer"></div>
  <div class="top-actions">
    <input
      bind:this={photoInput}
      type="file"
      accept="image/*"
      hidden
      onchange={(e) => onPick(e, 'photo')}
    />
    <input
      bind:this={drawingInput}
      type="file"
      accept="image/*"
      hidden
      onchange={(e) => onPick(e, 'drawing')}
    />
    <button class="btn" onclick={() => photoInput?.click()} title="导入乐器实物照片作为对位底图">
      📷 导入实物照片
    </button>
    <button class="btn" onclick={() => drawingInput?.click()} title="导入厂商结构图纸，按尺寸铺轮廓">
      📐 导入结构图纸
    </button>
    <button class="btn primary" onclick={() => store.setExportOpen(true)}>
      ⬇ 导出标记层
    </button>
  </div>
</header>
