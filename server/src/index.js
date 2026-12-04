import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { api } from './routes.js';
import { seedDatabase } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3001;
const HOST = process.env.HOST || '127.0.0.1';
const DIST_DIR = path.resolve(__dirname, '..', '..', 'web', 'dist');

// 首次启动播种（--reset 时 db.js 已删库）
seedDatabase(process.argv.includes('--reset'));

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

app.use('/api', api);

app.get('/api', (_req, res) => res.json({ name: 'camp-collab-api', version: '1.0.0' }));

// 生产模式：由同一个 Node 服务托管前端构建产物
if (fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  app.use(express.static(DIST_DIR));
  app.get(/^\/(?!api).*/, (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
  console.log(`[web] 已托管前端构建产物: ${DIST_DIR}`);
} else {
  console.log('[web] 未发现 web/dist，开发模式请运行 npm run web:dev (Vite 5173)');
}

// 统一错误处理
app.use((err, _req, res, _next) => {
  console.error('[error]', err);
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: '请求体 JSON 解析失败' });
  res.status(500).json({ error: err.message || '服务器内部错误' });
});

app.listen(PORT, HOST, () => {
  console.log(`\n  露营搭配协作平台 API 已启动`);
  console.log(`  ├─ API:   http://${HOST}:${PORT}/api/health`);
  if (fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    console.log(`  └─ 页面:  http://${HOST}:${PORT}/`);
  } else {
    console.log(`  └─ 前端:  npm run web:dev -> http://127.0.0.1:5173`);
  }
  console.log('');
});
