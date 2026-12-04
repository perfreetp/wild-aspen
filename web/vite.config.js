import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// API 端口默认 3001；可用 API_PORT（或 PORT）覆盖，便于本机端口被占用时联调
const apiPort = process.env.API_PORT || process.env.PORT || 3001;

export default defineConfig({
  plugins: [vue()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${apiPort}`,
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: {
          element: ['element-plus', '@element-plus/icons-vue'],
          vendor: ['vue', 'vue-router', 'pinia'],
        },
      },
    },
  },
});
