<template>
  <div class="theme-switcher" :class="{ 'theme-switcher--bare': bare }">
    <el-tooltip :content="ui.isDark ? '切换到亮色模式' : '切换到暗色模式'" placement="bottom" :show-after="250">
      <button type="button" class="ts-btn" :aria-label="ui.isDark ? '切换亮色' : '切换暗色'" @click="ui.toggleTheme()">
        <el-icon :size="17"><Moon v-if="!ui.isDark" /><Sunny v-else /></el-icon>
      </button>
    </el-tooltip>

    <el-dropdown trigger="click" placement="bottom-end" @command="(c) => ui.setBrand(c)">
      <button type="button" class="ts-btn ts-brand" aria-label="切换门店品牌主题">
        <span class="ts-swatch" :class="`ts-swatch--${ui.brand}`"></span>
        <span v-if="!compact" class="ts-brand-name">{{ ui.brandName }}</span>
        <el-icon :size="12" class="ts-caret"><ArrowDown /></el-icon>
      </button>
      <template #dropdown>
        <el-dropdown-menu class="ts-menu">
          <el-dropdown-item v-for="b in brands" :key="b.key" :command="b.key" :class="{ 'is-active': ui.brand === b.key }">
            <span class="ts-menu-dot" :style="{ background: b.gradient }"></span>
            <span class="ts-menu-text">
              <b>{{ b.name }}</b>
              <small>{{ b.en }}</small>
            </span>
            <el-icon v-if="ui.brand === b.key" class="ts-menu-check"><Check /></el-icon>
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
  </div>
</template>

<script setup>
import { useUiStore } from '../stores/ui.js';

defineProps({
  compact: { type: Boolean, default: false },
  bare: { type: Boolean, default: false },
});

const ui = useUiStore();
const brands = [
  { key: 'pine', name: '松野户外', en: 'PINEWILD CAMP · 松绿', gradient: 'linear-gradient(135deg,#2e7d5b,#143528)' },
  { key: 'ember', name: '焰屿营地', en: 'EMBER ISLE · 赤陶', gradient: 'linear-gradient(135deg,#d2603a,#7c2d14)' },
];
</script>

<style scoped>
.theme-switcher { display: inline-flex; align-items: center; gap: 6px; }
.ts-btn {
  display: inline-flex; align-items: center; gap: 6px;
  height: 34px; padding: 0 10px;
  border: 1px solid var(--c-border);
  border-radius: var(--r-sm);
  background: var(--c-surface);
  color: var(--c-text-2);
  cursor: pointer;
  font-size: 13px; font-weight: 700;
  transition: all 0.2s var(--ease);
}
.ts-btn:hover { border-color: var(--brand-primary); color: var(--brand-primary); background: var(--brand-primary-soft); }
.ts-btn .el-icon { display: inline-flex; }
.ts-swatch { width: 16px; height: 16px; border-radius: 50%; flex: none; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.35), 0 1px 3px rgba(0, 0, 0, 0.25); }
.ts-swatch--pine { background: linear-gradient(135deg, #4da37e, #1f553e); }
.ts-swatch--ember { background: linear-gradient(135deg, #e06a45, #8f371a); }
.ts-caret { color: var(--c-text-3); }
.ts-brand-name { max-width: 92px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.ts-menu-dot { width: 30px; height: 30px; border-radius: var(--r-sm); flex: none; box-shadow: inset 0 0 0 1px rgba(255,255,255,.25); }
.ts-menu-text { display: flex; flex-direction: column; line-height: 1.35; flex: 1; min-width: 0; }
.ts-menu-text b { font-size: 13.5px; color: var(--c-text); }
.ts-menu-text small { font-size: 11px; color: var(--c-text-3); letter-spacing: 0.04em; }
.ts-menu-check { color: var(--brand-primary); }

@media (max-width: 767px) {
  .ts-brand-name { display: none; }
  .ts-btn { padding: 0 8px; }
}
</style>

<style>
/* 下拉菜单传送至 body，使用全局样式 */
.ts-menu.el-dropdown-menu { min-width: 224px; padding: 6px; border-radius: var(--r-md); background: var(--c-surface); border: 1px solid var(--c-border); box-shadow: var(--shadow-pop); }
.ts-menu .el-dropdown-menu__item {
  display: flex; align-items: center; gap: 10px;
  padding: 9px 10px; border-radius: var(--r-sm);
  font-size: 13.5px;
}
.ts-menu .el-dropdown-menu__item.is-active { background: var(--brand-primary-soft); color: var(--brand-primary); font-weight: 700; }
.ts-menu .el-dropdown-menu__item:hover { background: var(--c-surface-2); }
</style>
