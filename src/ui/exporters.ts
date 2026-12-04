// 浏览器端文件导出（SVG / Markdown / JSON）
export function downloadText(filename: string, content: string, mime = 'text/plain'): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadSvg(filename: string, svg: string): void {
  downloadText(filename, `<?xml version="1.0" encoding="UTF-8"?>\n${svg}`, 'image/svg+xml');
}
