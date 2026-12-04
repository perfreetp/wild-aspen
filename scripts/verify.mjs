/**
 * 端到端视觉/交互验证（playwright-core + 本机 Chrome）
 * 覆盖：登录、三档断点布局、主题×品牌切换、超限标记、对比表横滑、
 *      搭配区/对比表勾选与缩放状态持久化、控制台错误收集、截图归档。
 * 运行：node scripts/verify.mjs  （需先启动服务：npm start，端口 3001）
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHOT_DIR = path.resolve(__dirname, '..', 'verify-shots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

const BASE = process.env.API_BASE || 'http://127.0.0.1:3001';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const results = [];
const consoleErrors = [];
function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond, detail: String(detail || '') });
  console.log(`${cond ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`);
}

const SESSION = {
  manager: { id: 'u-chen', username: 'chenmo', name: '陈默', role: 'manager', title: '门店店长', hue: 28 },
  stylist: { id: 'u-lin', username: 'linxia', name: '林夏', role: 'stylist', title: '资深搭配师', hue: 158 },
};

async function shot(page, name, fullPage = true) {
  const file = path.join(SHOT_DIR, `${name}.png`);
  await page.screenshot({ path: file, fullPage });
  console.log(`  📸 ${path.relative(process.cwd(), file)}`);
}

async function newContext(browser, width, height, role = null, prefs = { theme: 'light', brand: 'pine', zoom: 1 }) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  // 自包含初始化脚本：会话每次注入；主题偏好仅在缺失时注入，
  // 避免 reload 时把用户运行中改过的主题/缩放覆盖回初始值
  await context.addInitScript((data) => {
    try {
      if (data.session) localStorage.setItem('cp-session', JSON.stringify(data.session));
      if (!localStorage.getItem('cp-ui-prefs')) localStorage.setItem('cp-ui-prefs', JSON.stringify(data.prefs));
    } catch {}
  }, { session: role ? SESSION[role] : null, prefs });
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') {
      const text = m.text();
      if (!/favicon\.ico|Failed to load resource.*favicon/i.test(text)) consoleErrors.push(text.slice(0, 300));
    }
  });
  page.on('pageerror', (e) => consoleErrors.push('PAGEERROR: ' + e.message.slice(0, 300)));
  return { context, page };
}

async function section(name, fn) {
  console.log(`\n===== ${name} =====`);
  try { await fn(); }
  catch (e) {
    check(`${name} 执行无异常`, false, (e.stack || e.message).slice(0, 400));
    console.error(e);
  }
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });

/* 1. 桌面：登录页 + 店长审核全流程 + 主题/品牌 + 持久化 */
await section('桌面 · 登录与店长审核', async () => {
  const { context, page } = await newContext(browser, 1440, 900);
  try {
    await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.login-account');
    await shot(page, '01-login-light-pine', false);
    check('登录页渲染三个账号卡片', await page.locator('.login-account').count() === 3);
    check('登录页主题属性预置为 light/pine', await page.evaluate(() => ({
      t: document.documentElement.dataset.theme, b: document.documentElement.dataset.brand,
    })).then((x) => x.t === 'light' && x.b === 'pine'));

    await page.locator('.login-account', { hasText: '陈默' }).click();
    await page.waitForURL('**/review', { timeout: 10000 });
    await page.waitForSelector('.rq-card');
    await shot(page, '02-review-queue-desktop-light');
    check('店长登录后进入审核台', page.url().includes('/review'));
    check('审核队列含种子待审核单 ≥2', await page.locator('.rq-card').count() >= 2);

    await page.goto(`${BASE}/review/o-1001`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.rd-table .el-table__row');
    await page.waitForTimeout(600);
    const dangerRows = await page.locator('.rd-table .cp-row-danger').count();
    check('对比表明确标出超限行（≥2）', dangerRows >= 2, `dangerRows=${dangerRows}`);
    const bodyText = await page.locator('.rd-compare').innerText();
    check('对比表出现「超重」标记', bodyText.includes('超重'));
    check('对比表出现「超预算」标记', bodyText.includes('超预算'));
    check('对比快照含版本号 v1', bodyText.includes('v1'));
    await shot(page, '03-review-detail-desktop-light-pine');

    await page.locator('.theme-switcher .ts-btn').first().click();
    await page.waitForTimeout(500);
    check('运行中切换暗色即时生效', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark');
    await shot(page, '04-review-detail-desktop-dark-pine');

    await page.locator('.ts-brand').click();
    await page.waitForSelector('.ts-menu .el-dropdown-menu__item');
    await page.locator('.ts-menu .el-dropdown-menu__item', { hasText: '焰屿营地' }).click();
    await page.waitForTimeout(500);
    check('运行中切换焰屿品牌', (await page.evaluate(() => document.documentElement.dataset.brand)) === 'ember');
    await shot(page, '05-review-detail-desktop-dark-ember');

    await page.locator('.theme-switcher .ts-btn').first().click();
    await page.locator('.ts-brand').click();
    await page.locator('.ts-menu .el-dropdown-menu__item', { hasText: '松野户外' }).click();
    await page.waitForTimeout(400);
    check('切回亮色松野', await page.evaluate(() => document.documentElement.dataset.theme + '/' + document.documentElement.dataset.brand) === 'light/pine');

    // 对比表勾选 + 原因持久化
    await page.locator('.rd-table .el-table__body .rd-check .el-checkbox__input').first().click();
    await page.waitForSelector('.rd-reason-input textarea');
    await page.locator('.rd-reason-input textarea').first().fill('验证用退回原因：天幕超重请换轻量款');
    await page.waitForFunction(() => {
      const k = Object.keys(localStorage).find((x) => x.startsWith('cp:review-draft:o-1001:v1'));
      return k && localStorage.getItem(k).includes('验证用退回原因');
    }, null, { timeout: 5000 });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.rd-table .el-table__row');
    await page.waitForTimeout(600);
    const reasonKept = await page.locator('.rd-reason-input textarea').first().inputValue().catch(() => '');
    const checkedKept = await page.locator('.rd-table .el-table__body .rd-check.is-checked').count();
    check('对比表勾选+原因刷新后保留', reasonKept.includes('验证用退回原因') && checkedKept >= 1, `reason="${reasonKept.slice(0, 16)}" checked=${checkedKept}`);
    await shot(page, '06-review-persistence-after-reload');
  } finally {
    await context.close();
  }
});

/* 2. 平板 1024：审核对比表横向滑动 */
await section('平板 · 对比快照横滑', async () => {
  const { context, page } = await newContext(browser, 1024, 768, 'manager', { theme: 'light', brand: 'pine', zoom: 1 });
  try {
    await page.goto(`${BASE}/review/o-1001`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.rd-table .el-table__row');
    await page.waitForTimeout(500);
    const auth = await page.evaluate(() => ({ url: location.pathname, theme: document.documentElement.dataset.theme }));
    check('初始化登录态生效（未被踢到登录页）', auth.url.startsWith('/review'), JSON.stringify(auth));
    const scroll = await page.locator('.rd-table-scroll').evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
    check('平板档对比快照容器可横向滑动', scroll.sw > scroll.cw + 24, `scrollWidth=${scroll.sw} clientWidth=${scroll.cw}`);
    await page.locator('.rd-table-scroll').evaluate((el) => { el.scrollLeft = 520; });
    await page.waitForTimeout(300);
    await shot(page, '07-review-tablet-1024-scroll', false);
    await page.locator('.rd-table-scroll').screenshot({ path: path.join(SHOT_DIR, '07b-review-tablet-table-scrolled.png') });
    console.log('  📸 verify-shots\\07b-review-tablet-table-scrolled.png');
    await page.locator('.rd-table-scroll').evaluate((el) => { el.scrollLeft = 0; });
    await shot(page, '08-review-tablet-1024-full');
    const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check('平板档页面整体无横向溢出（仅表内滚动）', pageOverflow <= 2, `overflow=${pageOverflow}`);
  } finally {
    await context.close();
  }
});

/* 3. 手机 390：搭配区收缩 + 勾选/缩放持久化 */
await section('手机 · 搭配区与状态持久化', async () => {
  const { context, page } = await newContext(browser, 390, 844, 'stylist', { theme: 'light', brand: 'pine', zoom: 1 });
  try {
    await page.goto(`${BASE}/builder/o-1001`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.builder-cart .el-table__row');
    await page.waitForTimeout(600);
    check('手机档搭配区超限行仍明确标红', await page.locator('.builder-cart .cp-row-danger').count() >= 2);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check('手机档搭配页无整页横向溢出', overflow <= 2, `overflow=${overflow}`);
    await shot(page, '09-builder-phone-390-overlimit');

    await page.locator('.builder-cart .cp-zoom__btn').nth(1).click();
    await page.waitForTimeout(200);
    const zoomLabel = await page.locator('.builder-cart .cp-zoom__value').innerText();
    const zoomVar = await page.evaluate(() => document.documentElement.style.getPropertyValue('--table-zoom'));
    check('搭配区缩放控件生效（105%）', zoomLabel.trim() === '105%' && Number(zoomVar) === 1.05, `${zoomLabel} var=${zoomVar}`);

    await page.locator('.builder-cart .el-table__body .el-checkbox').first().click();
    await page.waitForFunction(() => {
      const raw = localStorage.getItem('cp:sel:builder:o-1001');
      return raw && raw.includes('g-');
    }, null, { timeout: 5000 });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.builder-cart .el-table__row');
    await page.waitForTimeout(800);
    const zoomAfter = await page.locator('.builder-cart .cp-zoom__value').innerText();
    const selAfter = await page.locator('.builder-cart .el-table__body tr .el-checkbox.is-checked').count();
    check('搭配区缩放状态刷新后保留', zoomAfter.trim() === '105%', `zoom=${zoomAfter}`);
    check('搭配区勾选状态刷新后回显', selAfter >= 1, `checkedRows=${selAfter}`);
    await shot(page, '10-builder-phone-390-persisted');

    await page.goto(`${BASE}/catalog`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.gear-card');
    await shot(page, '11-catalog-phone-390');
    check('手机档装备库无横向溢出', await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 2);
  } finally {
    await context.close();
  }
});

/* 4. 桌面搭配师：工作台 / 装备库 / 退回单 / 列表 / 路由守卫 */
await section('桌面 · 搭配师各页面', async () => {
  const { context, page } = await newContext(browser, 1440, 900, 'stylist', { theme: 'light', brand: 'pine', zoom: 1 });
  try {
    await page.goto(`${BASE}/dashboard`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.dash-stat');
    await shot(page, '12-dashboard-stylist-desktop');
    check('工作台统计卡渲染 4 张', await page.locator('.dash-stat').count() === 4);
    check('工作台占用预警至少 1 条', await page.locator('.dash-alert').count() >= 1);

    await page.goto(`${BASE}/catalog`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.gear-card');
    check('装备库 24 张卡片', await page.locator('.gear-card').count() === 24);
    await shot(page, '13-catalog-desktop');

    await page.goto(`${BASE}/builder/o-1002`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.builder-reasons');
    const reasonText = await page.locator('.builder-reasons').innerText();
    check('退回单编辑器展示逐项原因（温标/卡式炉）', reasonText.includes('温标') && reasonText.includes('卡式炉'));
    await shot(page, '14-builder-returned-o1002-desktop');

    await page.goto(`${BASE}/builder/o-1001`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.builder-cart .el-table__row');
    await page.waitForTimeout(500);
    check('编辑器实时仪表出现超限卡', await page.locator('.lm--over').count() >= 1);
    await shot(page, '15-builder-overlimit-o1001-desktop');

    await page.goto(`${BASE}/orders`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.orders-table .el-table__row');
    await shot(page, '16-orders-stylist-desktop');
    check('林夏可见自己的 3 张单（o-1001/1002/1004）', await page.locator('.orders-table .el-table__row').count() === 3);

    // 单据详情：当前版本快照表必须渲染条目（回归：版本列表未附带 items 导致空表）
    await page.goto(`${BASE}/orders/o-1001`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.detail-snapshot .el-table__row');
    await page.waitForTimeout(600);
    const snapRows = await page.locator('.detail-snapshot .snap-gear').count();
    const snapSummary = await page.locator('.detail-snapshot__summary').innerText();
    check('单据详情当前版本快照渲染 ≥4 条目', snapRows >= 4, `rows=${snapRows}`);
    check('单据详情快照汇总显示 11.18 kg', snapSummary.includes('11.18 kg'), snapSummary.replace(/\s+/g, ' ').slice(0, 90));
    await shot(page, '19-order-detail-o1001-v1-desktop');

    // 退回单详情：审核记录与逐项原因
    await page.goto(`${BASE}/orders/o-1002`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.review-card');
    await page.waitForTimeout(400);
    check('退回单详情展示审核记录与退回原因', (await page.locator('.detail-reviews').innerText()).includes('温标'));
    await shot(page, '20-order-detail-returned-o1002');

    await page.goto(`${BASE}/review`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);
    check('搭配师访问审核台被路由守卫重定向', page.url().includes('/dashboard'), page.url());
  } finally {
    await context.close();
  }
});

/* 5. 手机暗色焰屿登录页（首屏主题预置） */
await section('手机 · 暗色焰屿首屏', async () => {
  const { context, page } = await newContext(browser, 390, 844, null, { theme: 'dark', brand: 'ember', zoom: 1 });
  try {
    await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.login-account');
    await page.waitForTimeout(400);
    check('暗色+焰屿偏好首屏即生效', await page.evaluate(() => document.documentElement.dataset.theme + '/' + document.documentElement.dataset.brand) === 'dark/ember');
    await shot(page, '17-login-phone-dark-ember');
  } finally {
    await context.close();
  }
});

await browser.close();

/* 控制台错误汇总 */
const realErrors = consoleErrors.filter((e) => !/ResizeObserver|Non-Error|useLayoutEffect|favicon/i.test(e));
check('浏览器控制台无未处理错误', realErrors.length === 0, [...new Set(realErrors)].slice(0, 3).join(' | '));
if (realErrors.length) console.log('\n控制台错误:\n' + [...new Set(realErrors)].slice(0, 10).map((e) => '  - ' + e).join('\n'));

const failed = results.filter((r) => !r.ok);
const report = { total: results.length, passed: results.length - failed.length, failed: failed.length, results, consoleErrors: [...new Set(consoleErrors)] };
fs.writeFileSync(path.join(SHOT_DIR, 'report.json'), JSON.stringify(report, null, 2), 'utf-8');
console.log(`\n===== 验证结果：${report.passed}/${report.total} 通过，截图目录 ${SHOT_DIR} =====`);
process.exit(failed.length ? 1 : 0);
