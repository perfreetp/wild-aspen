import { mount } from 'svelte';
import App from './App.svelte';
import { store } from './lib/store.svelte';
import { buildSVG, buildGroupedJSON } from './lib/exporter';
import './app.css';

const target = document.getElementById('app');
if (!target) throw new Error('#app root not found');

mount(App, { target });

// 调试 / 自动化冒烟钩子（不影响生产功能）
declare global {
  interface Window {
    __store?: typeof store;
    __exporter?: { buildSVG: typeof buildSVG; buildGroupedJSON: typeof buildGroupedJSON };
  }
}
window.__store = store;
window.__exporter = { buildSVG, buildGroupedJSON };
