import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 前端开发服务器：5173；/api 代理到 Python 本地模拟接口服务（8787）
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 1800,
  },
})
