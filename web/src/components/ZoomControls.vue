<template>
  <div class="cp-zoom" role="group" aria-label="表格缩放">
    <el-tooltip content="缩小表格" placement="top" :show-after="300">
      <button class="cp-zoom__btn" type="button" :disabled="ui.zoom <= 0.85" @click="ui.zoomOut()">
        <el-icon><Minus /></el-icon>
      </button>
    </el-tooltip>
    <button class="cp-zoom__value cp-num" type="button" title="重置为 100%" @click="ui.resetZoom()">
      {{ ui.zoomPercent }}%
    </button>
    <el-tooltip content="放大表格" placement="top" :show-after="300">
      <button class="cp-zoom__btn" type="button" :disabled="ui.zoom >= 1.25" @click="ui.zoomIn()">
        <el-icon><Plus /></el-icon>
      </button>
    </el-tooltip>
  </div>
</template>

<script setup>
import { useUiStore } from '../stores/ui.js';
const ui = useUiStore();
</script>

<style scoped>
.cp-zoom {
  display: inline-flex;
  align-items: center;
  border: 1px solid var(--c-border);
  border-radius: var(--r-sm);
  background: var(--c-surface);
  overflow: hidden;
  height: 30px;
}
.cp-zoom__btn {
  width: 30px;
  height: 100%;
  display: grid;
  place-items: center;
  border: none;
  background: transparent;
  color: var(--c-text-2);
  cursor: pointer;
  transition: background 0.2s, color 0.2s;
}
.cp-zoom__btn:hover:not(:disabled) { background: var(--brand-primary-soft); color: var(--brand-primary); }
.cp-zoom__btn:disabled { opacity: 0.35; cursor: not-allowed; }
.cp-zoom__value {
  min-width: 46px;
  height: 100%;
  border: none;
  border-left: 1px solid var(--c-border);
  border-right: 1px solid var(--c-border);
  background: transparent;
  color: var(--c-text-2);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.cp-zoom__value:hover { color: var(--brand-primary); background: var(--brand-primary-soft); }
</style>
