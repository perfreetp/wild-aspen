import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

// 文档级缓存: docId -> Promise<{ pdf, textCache: Map<pageNum, string> }>
const cache = new Map();

export function loadPdf(docId, buffer) {
  if (!cache.has(docId)) {
    const task = pdfjs.getDocument({
      data: buffer.slice(0), // 复制一份,避免 pdf.js transfer 后原 buffer 失效
      cMapUrl: '/cmaps/',
      cMapPacked: true,
      isEvalSupported: false,
    });
    cache.set(
      docId,
      task.promise.then((pdf) => ({ pdf, textCache: new Map() }))
    );
    // 解析失败时清除缓存,允许重试
    cache.get(docId).catch(() => cache.delete(docId));
  }
  return cache.get(docId);
}

export function unloadPdf(docId) {
  const entry = cache.get(docId);
  if (entry) {
    entry.then((e) => e.pdf.destroy()).catch(() => {});
    cache.delete(docId);
  }
}

/** 提取某页纯文本(带缓存),供全文搜索使用 */
export async function getPageText(docId, pageNum) {
  if (!cache.has(docId)) throw new Error('document not loaded');
  const entry = await cache.get(docId);
  if (entry.textCache.has(pageNum)) return entry.textCache.get(pageNum);
  const page = await entry.pdf.getPage(pageNum);
  const tc = await page.getTextContent();
  const text = tc.items.map((it) => (it.str || '')).join('');
  entry.textCache.set(pageNum, text);
  return text;
}
