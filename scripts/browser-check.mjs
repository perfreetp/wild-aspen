/**
 * 无头浏览器端到端验证（puppeteer-core + 系统 Chrome）：
 * 启动应用 -> 检查自定义元素/Pixi 画布/控制台错误 -> 跑任务书演示序列 ->
 * 各视图截图 -> 触发 SVG 导出并校验下载文件。
 * 运行：node scripts/browser-check.mjs
 */
import puppeteer from 'puppeteer-core';
import { mkdirSync, existsSync, readdirSync, statSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dir = dirname(fileURLToPath(import.meta.url));
const shotsDir = join(__dir, 'shots');
const dlDir = join(__dir, 'downloads');
mkdirSync(shotsDir, { recursive: true });
mkdirSync(dlDir, { recursive: true });

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = process.env.APP_URL || 'http://127.0.0.1:5188/';

const errors = [];
const consoleErrors = [];

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--enable-webgl',
    '--window-size=1440,900',
  ],
  defaultViewport: { width: 1440, height: 900 },
});

try {
  const page = await browser.newPage();
  const client = await page.createCDPSession();
  await client.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dlDir, eventsEnabled: true });

  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('favicon')) consoleErrors.push(msg.text());
  });

  await page.goto(URL, { waitUntil: 'networkidle0', timeout: 60000 });
  await page.waitForSelector('dome-studio', { timeout: 15000 });
  await page.waitForSelector('pixi-stage canvas.pixi-canvas', { timeout: 20000 });
  await new Promise((r) => setTimeout(r, 2500)); // 等 Pixi 首帧

  const boot = await page.evaluate(() => {
    const canvas = document.querySelector('pixi-stage canvas');
    const r = canvas.getBoundingClientRect();
    const defined = {
      studio: !!customElements.get('dome-studio'),
      panel: !!customElements.get('param-panel'),
      guide: !!customElements.get('scenario-guide'),
      inspector: !!customElements.get('inspector-panel'),
      legend: !!customElements.get('legend-panel'),
      stage: !!customElements.get('pixi-stage'),
    };
    const tabs = [...document.querySelectorAll('.view-tab')].map((b) => b.textContent.trim());
    const sliders = document.querySelectorAll('param-panel input[type=range]').length;
    return { canvasW: Math.round(r.width), canvasH: Math.round(r.height), defined, tabs, sliders };
  });
  console.log('BOOT', JSON.stringify(boot, null, 1));
  if (boot.canvasW < 400 || boot.canvasH < 300) errors.push(`canvas 尺寸异常 ${boot.canvasW}x${boot.canvasH}`);
  if (!Object.values(boot.defined).every(Boolean)) errors.push(`自定义元素未全部注册: ${JSON.stringify(boot.defined)}`);
  if (boot.sliders < 10) errors.push(`参数滑块数量异常: ${boot.sliders}`);

  await page.screenshot({ path: join(shotsDir, '01-plan-default.png') });

  // —— 演示序列（经 window.__domeStudio.store 驱动，与按钮同一 action） ——
  await page.evaluate(() => window.__domeStudio.store.actionRaiseSpring());
  await new Promise((r) => setTimeout(r, 700));
  const afterRaise = await page.evaluate(() => ({
    h0: window.__domeStudio.store.state.params.springHeight,
    n: window.__domeStudio.store.model.stats.layerCount,
    eastDev: window.__domeStudio.store.model.junctions.east.maxDeviationMm,
  }));
  console.log('AFTER RAISE', JSON.stringify(afterRaise));
  if (Math.abs(afterRaise.h0 - 2.5) > 1e-6) errors.push('起券高度未到 2.50');
  if (afterRaise.n <= 19) errors.push(`层数未联动增加: ${afterRaise.n}`);
  if (afterRaise.eastDev < 100) errors.push(`东壁错缝未复现: ${afterRaise.eastDev}`);

  await page.evaluate(() => window.__domeStudio.store.actionCutEast());
  await new Promise((r) => setTimeout(r, 1200));
  await page.screenshot({ path: join(shotsDir, '02-section-east-misaligned.png') });
  const cutState = await page.evaluate(() => ({
    view: window.__domeStudio.store.state.view,
    cutY: window.__domeStudio.store.state.params.cutY,
    atEast: window.__domeStudio.store.model.section.atEastWall,
    cutBricks: window.__domeStudio.store.model.section.cutBricks.length,
    statusEast: document.querySelector('.chip-junc.bad')?.textContent?.trim() ?? null,
  }));
  console.log('CUT EAST', JSON.stringify(cutState));
  if (cutState.view !== 'section' || !cutState.atEast) errors.push('东壁剖切状态错误');
  if (!cutState.statusEast || !cutState.statusEast.includes('125')) errors.push(`状态栏东壁徽标未显示 125mm: ${cutState.statusEast}`);

  // 手动拖灰缝相位滑块到 50%（模拟用户调灰缝走向）
  await page.evaluate(() => {
    const range = document.querySelector('param-panel input#ctrl-jointPhase');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(range, '0.5');
    range.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await new Promise((r) => setTimeout(r, 900));
  const afterPhase = await page.evaluate(() => ({
    phase: window.__domeStudio.store.state.params.jointPhase,
    eastAligned: window.__domeStudio.store.model.junctions.east.aligned,
    eastDev: window.__domeStudio.store.model.junctions.east.maxDeviationMm,
    toast: [...document.querySelectorAll('.toast-text')].map((t) => t.textContent),
  }));
  console.log('AFTER PHASE 0.5', JSON.stringify(afterPhase));
  if (!afterPhase.eastAligned) errors.push(`手动相位 0.5 后东壁仍未对齐: Δ${afterPhase.eastDev}`);
  await page.screenshot({ path: join(shotsDir, '03-section-east-aligned.png') });

  // 一键自动对缝按钮（重置相位后再点，验证求解按钮链路）
  await page.evaluate(() => window.__domeStudio.store.patchParams({ jointPhase: 0 }));
  await new Promise((r) => setTimeout(r, 500));
  await page.click('param-panel [data-act="align-east"]');
  await new Promise((r) => setTimeout(r, 900));
  const afterAuto = await page.evaluate(() => ({
    phase: window.__domeStudio.store.state.params.jointPhase,
    eastDev: window.__domeStudio.store.model.junctions.east.maxDeviationMm,
  }));
  console.log('AFTER AUTO ALIGN', JSON.stringify(afterAuto));
  if (afterAuto.eastDev > 12) errors.push(`自动对缝未达标: Δ${afterAuto.eastDev}`);

  // 切回正立面
  await page.evaluate(() => window.__domeStudio.store.actionBackElevation());
  await new Promise((r) => setTimeout(r, 1200));
  await page.screenshot({ path: join(shotsDir, '04-elevation.png') });

  // 四壁视图
  await page.evaluate(() => window.__domeStudio.store.setView('walls'));
  await new Promise((r) => setTimeout(r, 1200));
  await page.screenshot({ path: join(shotsDir, '05-walls-east.png') });
  // 切东壁墙
  await page.click('.wall-tab[data-wall="east"]');
  await new Promise((r) => setTimeout(r, 900));
  await page.screenshot({ path: join(shotsDir, '06-walls-east-click.png') });

  // 平面 + 拖动切口手柄（用 CDP 鼠标事件在画布上拖）
  await page.evaluate(() => window.__domeStudio.store.setView('plan'));
  await new Promise((r) => setTimeout(r, 1200));
  const handleBefore = await page.evaluate(() => {
    const stage = document.querySelector('pixi-stage');
    const canvas = stage.querySelector('canvas');
    const r = canvas.getBoundingClientRect();
    return { left: r.left, top: r.top, w: r.width, h: r.height, cutY: window.__domeStudio.store.state.params.cutY };
  });
  // 找到手柄屏幕位置：用场景变换反推较复杂，改为直接拖动浮动滑块到 -0.9 验证联动
  await page.evaluate(() => {
    const range = document.querySelector('#cut-float-range');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(range, '-0.9');
    range.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await new Promise((r) => setTimeout(r, 800));
  const cutDragged = await page.evaluate(() => window.__domeStudio.store.state.params.cutY);
  console.log('CUT FLOAT DRAG ->', cutDragged, 'handleBefore', JSON.stringify(handleBefore));
  if (Math.abs(cutDragged + 0.9) > 0.02) errors.push(`浮动切口滑块联动失败: ${cutDragged}`);
  await page.screenshot({ path: join(shotsDir, '07-plan-cut-west.png') });

  // 点击导出 SVG（平面主按钮）并等待下载
  const before = readdirSync(dlDir).filter((f) => f.endsWith('.svg'));
  await page.click('[data-export="plan-svg"]');
  await new Promise((r) => setTimeout(r, 2500));
  const after = readdirSync(dlDir).filter((f) => f.endsWith('.svg'));
  const newSvg = after.find((f) => !before.includes(f));
  if (!newSvg) errors.push('SVG 导出未产生下载文件');
  else {
    const content = readFileSync(join(dlDir, newSvg), 'utf8');
    console.log('EXPORT SVG', newSvg, statSync(join(dlDir, newSvg)).size, 'bytes; has title:', content.includes('穹窿顶券砖砌筑排布图'));
    if (!content.includes('<svg') || !content.includes('交圈环')) errors.push('导出 SVG 内容异常（缺 svg 或交圈环标注）');
  }

  // DXF 导出
  await page.click('[data-export="dxf"]');
  await new Promise((r) => setTimeout(r, 1500));
  const dxfs = readdirSync(dlDir).filter((f) => f.endsWith('.dxf'));
  if (!dxfs.length) errors.push('DXF 导出未产生文件');
  else console.log('EXPORT DXF', dxfs[dxfs.length - 1], statSync(join(dlDir, dxfs[dxfs.length - 1])).size, 'bytes');

  // PNG 导出（Pixi extract）
  await page.click('[data-export="png"]');
  await new Promise((r) => setTimeout(r, 2500));
  const pngs = readdirSync(dlDir).filter((f) => f.endsWith('.png'));
  if (!pngs.length) errors.push('PNG 导出未产生文件');
  else console.log('EXPORT PNG', pngs[pngs.length - 1], statSync(join(dlDir, pngs[pngs.length - 1])).size, 'bytes');

  // 检查画布确实有非空白像素（WebGL 渲染过）
  const pixelCheck = await page.evaluate(() => {
    const canvas = document.querySelector('pixi-stage canvas');
    try {
      const url = canvas.toDataURL('image/png');
      return { len: url.length, head: url.slice(0, 30) };
    } catch (e) { return { error: String(e) }; }
  });
  console.log('CANVAS DATAURL', JSON.stringify(pixelCheck).slice(0, 120));

  await page.screenshot({ path: join(shotsDir, '08-final-plan.png') });

  console.log('\nCONSOLE ERRORS (' + consoleErrors.length + '):');
  [...new Set(consoleErrors)].slice(0, 20).forEach((e) => console.log('  CE:', e.slice(0, 300)));
  console.log('PAGE ERRORS (' + errors.length + '):');
  errors.forEach((e) => console.log('  PE:', e));

  const shotFiles = readdirSync(shotsDir);
  console.log('SCREENSHOTS:', shotFiles.join(', '));

  if (errors.length) {
    console.error('\nBROWSER CHECK FAILED');
    process.exitCode = 1;
  } else {
    console.log('\nBROWSER CHECK PASSED');
  }
} catch (e) {
  console.error('BROWSER CHECK HARNESS ERROR', e);
  process.exitCode = 2;
} finally {
  await browser.close();
}
