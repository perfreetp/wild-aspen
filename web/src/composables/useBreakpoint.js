import { ref, onMounted, onBeforeUnmount } from 'vue';

/** 三档断点：桌面 ≥1200 / 平板 768–1199 / 手机 ≤767 */
export function useBreakpoint() {
  const width = ref(typeof window !== 'undefined' ? window.innerWidth : 1440);
  const onResize = () => { width.value = window.innerWidth; };
  onMounted(() => window.addEventListener('resize', onResize, { passive: true }));
  onBeforeUnmount(() => window.removeEventListener('resize', onResize));

  return {
    width,
    isDesktop: () => width.value >= 1200,
    isTablet: () => width.value >= 768 && width.value < 1200,
    isPhone: () => width.value < 768,
    bp: () => (width.value >= 1200 ? 'desktop' : width.value >= 768 ? 'tablet' : 'phone'),
  };
}
