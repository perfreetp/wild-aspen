<template>
  <span v-if="flags.weight" class="cp-flag cp-flag--danger" :title="title">
    <el-icon><ScaleToOriginal /></el-icon>{{ weightText }}
  </span>
  <span v-if="flags.budget" class="cp-flag cp-flag--danger" :title="title">
    <el-icon><Wallet /></el-icon>{{ budgetText }}
  </span>
  <span v-if="!flags.weight && !flags.budget && showOk" class="cp-flag cp-flag--ok">
    <el-icon><CircleCheck /></el-icon>正常
  </span>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  flags: { type: Object, default: () => ({}) },
  showOk: { type: Boolean, default: false },
  weightText: { type: String, default: '超重' },
  budgetText: { type: String, default: '超预算' },
});

const title = computed(() => {
  const parts = [];
  if (props.flags.single_weight) parts.push('单件重量已超过整单重量上限');
  if (props.flags.weight && !props.flags.single_weight) parts.push('该条目计入后整单重量越过上限');
  if (props.flags.single_budget) parts.push('单件单价已超过整单预算上限');
  if (props.flags.budget && !props.flags.single_budget) parts.push('该条目计入后整单预算越过上限');
  return parts.join('；');
});
</script>
