import { defineConfig } from 'vite';

// 原生 TS + Web Components 应用；manifold-3d 的 WASM 由依赖包自带，
// Vite 会把 .wasm 作为资产处理。base 设为相对路径以便 dist 可直接静态托管。
export default defineConfig({
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5180,
    strictPort: true,
    open: false,
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4000,
  },
  optimizeDeps: {
    exclude: ['manifold-3d'],
  },
});
