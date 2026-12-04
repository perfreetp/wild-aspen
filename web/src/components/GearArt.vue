<template>
  <div
    class="gear-art"
    :style="{
      width: sizePx + 'px',
      height: sizePx + 'px',
      borderRadius: radius,
      '--art-cat': catColor,
    }"
  >
    <svg :width="sizePx * 0.62" :height="sizePx * 0.62" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <!-- 装饰底纹 -->
      <circle cx="52" cy="12" r="10" fill="rgba(255,255,255,0.10)" />
      <circle cx="10" cy="54" r="13" fill="rgba(0,0,0,0.10)" />
      <g v-if="category === 'tent'" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
        <path d="M8 50 L32 12 L56 50 Z" fill="rgba(255,255,255,0.16)" />
        <path d="M32 12 V50" />
        <path d="M25 50 L32 35 L39 50" fill="rgba(255,255,255,0.22)" />
        <path d="M4 50 H60" />
      </g>
      <g v-else-if="category === 'sleep'" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
        <rect x="21" y="9" width="22" height="46" rx="11" fill="rgba(255,255,255,0.16)" />
        <path d="M21 24 Q32 17 43 24" />
        <path d="M32 24 V52" stroke-dasharray="3 3" />
        <circle cx="32" cy="16" r="3.4" fill="rgba(255,255,255,0.35)" stroke="none" />
      </g>
      <g v-else-if="category === 'tarp'" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
        <path d="M7 27 L32 10 L57 27 L32 44 Z" fill="rgba(255,255,255,0.16)" />
        <path d="M7 27 L32 33 L57 27" />
        <path d="M15 31 V53" />
        <path d="M49 31 V53" />
        <path d="M8 53 H56" />
      </g>
      <g v-else stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
        <path d="M32 10 C36 19 41 23 41 31 a9 9 0 1 1 -18 0 C23 23 28 19 32 10 Z" fill="rgba(255,255,255,0.22)" />
        <rect x="15" y="42" width="34" height="11" rx="3" fill="rgba(255,255,255,0.16)" />
        <path d="M22 53 V57 M42 53 V57" />
        <circle cx="44" cy="47.5" r="1.6" fill="#fff" stroke="none" />
      </g>
    </svg>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { CATEGORY_META } from '../utils/format.js';

const props = defineProps({
  category: { type: String, default: 'tent' },
  size: { type: [Number, String], default: 48 },
  radius: { type: String, default: '12px' },
});

const sizePx = computed(() => (typeof props.size === 'number' ? props.size : parseInt(props.size, 10) || 48));
const catColor = computed(() => `var(${CATEGORY_META[props.category]?.colorVar || '--cat-tent'})`);
</script>

<style scoped>
.gear-art {
  flex: none;
  display: grid;
  place-items: center;
  background:
    radial-gradient(120% 120% at 20% 0%, color-mix(in srgb, var(--art-cat) 78%, #ffffff) 0%, var(--art-cat) 58%, color-mix(in srgb, var(--art-cat) 72%, #000000) 100%);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.18), var(--shadow-1);
  overflow: hidden;
}
</style>
