<template>
  <div class="lm cp-card" :class="{ 'lm--over': exceeded }">
    <div class="lm__top">
      <span class="lm__label">
        <span class="lm__icon" :style="{ background: iconBg, color: iconColor }">
          <el-icon><component :is="icon" /></el-icon>
        </span>
        {{ label }}
      </span>
      <span class="lm__status" :class="exceeded ? 'is-over' : 'is-ok'">
        <el-icon v-if="exceeded"><WarningFilled /></el-icon>
        <el-icon v-else><CircleCheckFilled /></el-icon>
        {{ exceeded ? '已超限' : '在限额内' }}
      </span>
    </div>
    <div class="lm__value cp-num">
      {{ currentText }}
      <span class="lm__limit">/ {{ limitText }}</span>
    </div>
    <div class="cp-meter lm__meter">
      <div
        class="cp-meter__bar"
        :class="exceeded ? 'cp-meter__bar--danger' : ratio > 0.85 ? 'cp-meter__bar--warn' : ''"
        :style="{ width: Math.min(100, Math.max(2, ratio * 100)) + '%' }"
      ></div>
    </div>
    <div class="lm__foot" :class="exceeded ? 'is-over' : ''">
      <template v-if="exceeded">超出上限 <b class="cp-num">{{ overText }}</b>，请调整搭配</template>
      <template v-else>剩余额度 <b class="cp-num">{{ remainText }}</b></template>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { fmtG, fmtMoney } from '../utils/format.js';

const props = defineProps({
  label: { type: String, required: true },
  icon: { type: String, default: 'ScaleToOriginal' },
  kind: { type: String, default: 'weight' }, // weight | money
  current: { type: Number, default: 0 },
  limit: { type: Number, default: 0 },
});

const ratio = computed(() => (props.limit > 0 ? props.current / props.limit : 0));
const exceeded = computed(() => props.limit > 0 && props.current > props.limit);
const currentText = computed(() => (props.kind === 'weight' ? fmtG(props.current) : fmtMoney(props.current)));
const limitText = computed(() => (props.kind === 'weight' ? fmtG(props.limit) : fmtMoney(props.limit)));
const overText = computed(() => (props.kind === 'weight' ? fmtG(props.current - props.limit) : fmtMoney(props.current - props.limit)));
const remainText = computed(() => (props.kind === 'weight' ? fmtG(Math.max(0, props.limit - props.current)) : fmtMoney(Math.max(0, props.limit - props.current))));
const iconColor = computed(() => (exceeded.value ? 'var(--c-danger)' : 'var(--brand-primary)'));
const iconBg = computed(() => (exceeded.value ? 'var(--c-danger-soft)' : 'var(--brand-primary-soft)'));
</script>

<style scoped>
.lm { padding: var(--sp-4) var(--sp-5); display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.lm--over { border-color: color-mix(in srgb, var(--c-danger) 45%, var(--c-border)); }
.lm__top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.lm__label { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; color: var(--c-text-2); min-width: 0; }
.lm__icon { width: 28px; height: 28px; border-radius: var(--r-sm); display: grid; place-items: center; font-size: 16px; flex: none; }
.lm__status { display: inline-flex; align-items: center; gap: 3px; font-size: 12px; font-weight: 700; white-space: nowrap; }
.lm__status.is-ok { color: var(--c-success); }
.lm__status.is-over { color: var(--c-danger); }
.lm__value { font-size: 24px; font-weight: 800; letter-spacing: -0.01em; color: var(--c-text); line-height: 1.1; word-break: break-all; }
.lm--over .lm__value { color: var(--c-danger); }
.lm__limit { font-size: 13px; font-weight: 600; color: var(--c-text-3); }
.lm__meter { margin-top: 2px; }
.lm__foot { font-size: 12.5px; color: var(--c-text-3); }
.lm__foot.is-over { color: var(--c-danger); font-weight: 600; }
.lm__foot b { font-size: 13px; }
</style>
