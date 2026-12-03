import { defineConfig } from 'vite';

// 穹窿顶券砖砌筑排布图 —— 原生 TS + Web Components + PixiJS
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2020',
    chunkSizeWarningLimit: 2000,
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false, // 本机多任务并行、端口被占时自动顺延
    watch: {
      // 无头验证的截图/下载产物与构建产物不参与 HMR 监视（避免锁定文件导致 watcher 崩溃）
      ignored: ['**/scripts/shots/**', '**/scripts/downloads/**', '**/dist/**'],
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: false,
  },
});
