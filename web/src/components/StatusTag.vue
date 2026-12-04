<template>
  <el-tag :type="meta.type" :effect="effect" :round="false" size="small" class="cp-status-tag" disable-transitions>
    <span class="cp-status-dot" :style="{ background: dotColor }"></span>
    {{ meta.label }}
  </el-tag>
</template>

<script setup>
import { computed } from 'vue';
import { STATUS_META } from '../utils/format.js';

const props = defineProps({
  status: { type: String, default: 'draft' },
  effect: { type: String, default: 'light' },
});

const meta = computed(() => STATUS_META[props.status] || { label: props.status, type: 'info', tone: 'info' });
const dotColor = computed(() => {
  const map = { draft: 'var(--c-text-3)', pending: 'var(--c-warning)', approved: 'var(--c-success)', returned: 'var(--c-danger)' };
  return map[props.status] || 'var(--c-text-3)';
});
</script>

<style scoped>
.cp-status-tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-weight: 700;
}
.cp-status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex: none;
}
:deep(.el-tag__content) { display: inline-flex; align-items: center; gap: 5px; }
</style>
