import { defineConfig } from 'vite';

// 被测系统是纯前端单页应用, dev 默认 5173, 录屏/验证脚本统一用 `npm run dev -- --port 5173`
export default defineConfig({
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
    // 录屏机/评审环境可能较慢, 预构建放宽
    watch: { usePolling: false },
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2000,
  },
});
