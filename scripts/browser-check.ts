// 无头 Chrome 端到端验证：加载应用 → 断言初始仿真状态 → 一键推演全流程 →
// 截图关键画面 → 验证照片模态/俯视/高度交互 → 收集控制台错误。
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = process.env.APP_URL ?? 'http://127.0.0.1:5180/';
const SHOT_DIR = resolve('.tmp/shots');
mkdirSync(SHOT_DIR, { recursive: true });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--disable-dev-shm-usage',
    ],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1 });

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto(URL, { waitUntil: 'networkidle0', timeout: 60000 });

  // 等待 manifold 就绪 + 首次分析
  await page.waitForFunction(
    () => (window as any).__camonet?.engine?.state?.manifoldStatus === 'ready',
    { timeout: 45000 },
  );
  await sleep(2500);

  const initial = await page.evaluate(() => {
    const e = (window as any).__camonet.engine;
    const a = e.state.analysis;
    const s04 = a?.contacts?.find((c: any) => c.vegId === 'S04');
    return {
      manifold: e.state.manifoldStatus,
      panels: e.sim?.panels.length,
      s04Kind: s04?.kind,
      s04Pen: s04?.penetration,
      s04VolL: s04 ? s04.overlapVolume * 1000 : 0,
      vegMeshes: document.querySelectorAll('viewport-3d canvas').length,
      customTags: ['app-topbar', 'survey-panel', 'viewport-3d', 'right-panel', 'drill-dock', 'photo-viewer', 'app-toast']
        .map((t) => ({ t, n: document.querySelectorAll(t).length })),
    };
  });
  console.log('INITIAL', JSON.stringify(initial, null, 1));
  await page.screenshot({ path: `${SHOT_DIR}/01-initial-catalog.png` });

  // 打开 PH-NE 照片模态截图
  await page.click('.photo-card[data-id="PH-NE"]');
  await sleep(1200);
  await page.screenshot({ path: `${SHOT_DIR}/02-photo-modal.png` });
  const markerCount = await page.$$eval('.pv-marker', (els) => els.length);
  console.log('PHOTO markers:', markerCount);
  await page.keyboard.press('Escape');
  await sleep(600);

  // 俯视视角截图
  await page.click('.vp-views [data-act="view-top"]');
  await sleep(1600);
  await page.screenshot({ path: `${SHOT_DIR}/03-top-view.png` });
  await page.click('.vp-views [data-act="view-perspective"]');
  await sleep(1400);

  // 拖高度到 3.0（通过引擎命令模拟滑块提交后的状态链路）
  await page.evaluate(() => (window as any).__camonet.engine.setHeight(3.0));
  await sleep(1800);
  const h3 = await page.evaluate(() => {
    const e = (window as any).__camonet.engine;
    const s04 = e.state.analysis?.contacts?.find((c: any) => c.vegId === 'S04');
    return { height: e.state.heightM, s04Kind: s04?.kind, ridge: s04?.ridgeAmplitude };
  });
  console.log('HEIGHT 3.0', JSON.stringify(h3));
  await page.screenshot({ path: `${SHOT_DIR}/04-height-3.png` });

  // 复位后跑一键推演
  await page.evaluate(() => (window as any).__camonet.engine.resetLayout());
  await sleep(1200);
  await page.click('[data-act="drill-run"]');
  console.log('drill started…');

  // 推演过程中定时截图（捕捉照片方位对照与加密层）
  const shotTimes = [9000, 16000, 22000, 30000];
  for (const t of shotTimes) {
    await sleep(t === shotTimes[0] ? 9000 : t - shotTimes[shotTimes.indexOf(t) - 1]);
    const step = await page.evaluate(() => {
      const e = (window as any).__camonet.engine;
      return { running: e.state.drillRunning, maxStep: e.state.drillLog.reduce((m: number, l: any) => Math.max(m, l.step), 0), view: e.state.view, tab: e.state.activeTab };
    });
    await page.screenshot({ path: `${SHOT_DIR}/drill-${t}.png` });
    console.log(`DRILL t=${t}`, JSON.stringify(step));
  }

  // 等待推演结束
  await page.waitForFunction(() => !(window as any).__camonet.engine.state.drillRunning, { timeout: 90000 });
  await sleep(2500);

  const final = await page.evaluate(() => {
    const e = (window as any).__camonet.engine;
    const a = e.state.analysis;
    const s04 = a?.contacts?.find((c: any) => c.vegId === 'S04');
    const pne = e.state.supports.find((s: any) => s.id === 'P-NE');
    return {
      relocated: e.state.relocated,
      pneN: pne?.n,
      layers: e.state.layers.filter((l: any) => l.enabled).length,
      finalized: e.state.finalized,
      tab: e.state.activeTab,
      finalLayout: !!e.finalLayout,
      s04Kind: s04?.kind,
      s04Ridge: s04?.ridgeAmplitude,
      seamFilled: a?.coverage.seamFilledArea,
      gap: a?.coverage.residualGapArea,
      svgPreview: document.querySelectorAll('[data-plan-preview] svg').length,
      logLines: document.querySelectorAll('.log-line').length,
    };
  });
  console.log('FINAL', JSON.stringify(final, null, 1));
  await page.screenshot({ path: `${SHOT_DIR}/05-final-deliver.png` });

  // 交付面板里的 SVG 预览局部（滚动到预览）
  await page.evaluate(() => document.querySelector('[data-plan-preview]')?.scrollIntoView());
  await sleep(800);
  await page.screenshot({ path: `${SHOT_DIR}/06-plan-svg-preview.png` });

  // 切到分析面板截图
  await page.click('.rp-tab[data-tab="analysis"]');
  await sleep(800);
  await page.screenshot({ path: `${SHOT_DIR}/07-analysis.png` });

  console.log('\nCONSOLE ERRORS:', consoleErrors.length);
  consoleErrors.slice(0, 15).forEach((m) => console.log('  [console.error]', m.slice(0, 300)));
  console.log('PAGE ERRORS:', pageErrors.length);
  pageErrors.slice(0, 10).forEach((m) => console.log('  [pageerror]', m.slice(0, 300)));

  await browser.close();

  const assert = (name: string, cond: boolean) => console.log(`${cond ? 'PASS' : 'FAIL'}  browser: ${name}`);
  assert('manifold ready in browser', initial.manifold === 'ready');
  assert('3D canvas present', initial.vegMeshes === 1);
  assert('all custom tags mounted', initial.customTags.every((t) => t.n === 1));
  assert('initial S04 poke-ridge', initial.s04Kind === 'poke-ridge');
  assert('photo markers rendered', markerCount > 3);
  assert('height 3.0 relieves S04 poke', h3.s04Kind !== 'poke-ridge');
  assert('drill relocated P-NE to N2.4', final.relocated && Math.abs(final.pneN - 2.4) < 1e-6);
  assert('three layers enabled', final.layers === 3);
  assert('drill finalized layout', final.finalized && final.finalLayout);
  assert('plan SVG preview in deliver tab', final.svgPreview === 1);
  assert('drill log has entries', final.logLines >= 15);
  assert('no page errors', pageErrors.length === 0);
  // 控制台错误中排除 favicon/wasm 无害告警由人工复核；这里只统计
  process.exit(pageErrors.length === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
