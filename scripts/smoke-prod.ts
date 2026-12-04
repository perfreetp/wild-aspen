// 生产构建（dist）冒烟：加载 preview 服务，验证 manifold WASM、首屏仿真与渲染无错误。
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = process.env.APP_URL ?? 'http://127.0.0.1:4199/';
mkdirSync('.tmp/shots', { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1600, height: 900 });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
await page.goto(URL, { waitUntil: 'networkidle0', timeout: 60000 });
await page.waitForFunction(() => (window as any).__camonet?.engine?.state?.manifoldStatus === 'ready', { timeout: 45000 });
await new Promise((r) => setTimeout(r, 3000));
const diag = await page.evaluate(() => {
  const e = (window as any).__camonet.engine;
  const s04 = e.state.analysis?.contacts?.find((c: any) => c.vegId === 'S04');
  return {
    manifold: e.state.manifoldStatus,
    panels: e.sim?.panels.length,
    s04Kind: s04?.kind,
    s04VolL: s04 ? s04.overlapVolume * 1000 : 0,
    canvas: document.querySelectorAll('canvas').length,
    wasmAsset: performance.getEntriesByType('resource').some((r) => r.name.includes('.wasm')),
  };
});
console.log('PROD SMOKE', JSON.stringify(diag, null, 1));
await page.screenshot({ path: '.tmp/shots/prod-smoke.png' });
console.log('ERRORS', errors.length);
errors.slice(0, 10).forEach((e) => console.log('  ', e.slice(0, 300)));
await browser.close();
const ok = diag.manifold === 'ready' && diag.s04Kind === 'poke-ridge' && diag.canvas === 1 && diag.wasmAsset && errors.length === 0;
console.log(ok ? 'PROD SMOKE PASSED' : 'PROD SMOKE FAILED');
process.exit(ok ? 0 : 1);
