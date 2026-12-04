import { defineStore } from 'pinia';

const PREFS_KEY = 'cp-ui-prefs';
const ZOOM_MIN = 0.85;
const ZOOM_MAX = 1.25;
const ZOOM_STEP = 0.05;

function readPrefs() {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
  } catch {
    return {};
  }
}

export const useUiStore = defineStore('ui', {
  state: () => {
    const p = readPrefs();
    return {
      theme: p.theme === 'dark' ? 'dark' : 'light',
      brand: p.brand === 'ember' ? 'ember' : 'pine',
      zoom: typeof p.zoom === 'number' ? p.zoom : 1,
      // 手机档侧边抽屉
      drawerOpen: false,
    };
  },
  getters: {
    isDark: (s) => s.theme === 'dark',
    brandName: (s) => (s.brand === 'ember' ? '焰屿营地' : '松野户外'),
    brandEn: (s) => (s.brand === 'ember' ? 'EMBER ISLE CAMP' : 'PINEWILD CAMP'),
    zoomPercent: (s) => Math.round(s.zoom * 100),
  },
  actions: {
    apply() {
      const root = document.documentElement;
      root.setAttribute('data-theme', this.theme);
      root.setAttribute('data-brand', this.brand);
      root.classList.toggle('dark', this.theme === 'dark');
      root.style.setProperty('--table-zoom', String(this.zoom));
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', this.brand === 'ember' ? '#c2502e' : '#2e7d5b');
      this.persist();
    },
    hydrate() {
      this.apply();
    },
    persist() {
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify({ theme: this.theme, brand: this.brand, zoom: this.zoom }));
      } catch { /* 隐私模式等场景忽略 */ }
    },
    setTheme(theme) {
      this.theme = theme === 'dark' ? 'dark' : 'light';
      this.apply();
    },
    toggleTheme() {
      this.setTheme(this.theme === 'dark' ? 'light' : 'dark');
    },
    setBrand(brand) {
      this.brand = brand === 'ember' ? 'ember' : 'pine';
      this.apply();
    },
    setZoom(z) {
      this.zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));
      this.apply();
    },
    zoomIn() { this.setZoom(this.zoom + ZOOM_STEP); },
    zoomOut() { this.setZoom(this.zoom - ZOOM_STEP); },
    resetZoom() { this.setZoom(1); },
    openDrawer() { this.drawerOpen = true; },
    closeDrawer() { this.drawerOpen = false; },
  },
});
