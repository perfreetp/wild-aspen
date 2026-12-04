/* 冒烟测试:真实 Chrome 走一遍核心流程 */
import { chromium } from 'playwright-core';

const BASE = 'http://127.0.0.1:5199';
const errors = [];

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200));
});

const step = async (name, fn) => {
  try {
    await fn();
    console.log('PASS', name);
  } catch (e) {
    console.log('FAIL', name, '-', e.message.slice(0, 200));
  }
};

await page.goto(BASE, { waitUntil: 'networkidle' });

await step('生成示例数据', async () => {
  await page.click('text=生成示例数据');
  await page.waitForSelector('text=2026夏季营地对抗赛-对战手册.pdf', { timeout: 30000 });
  await page.waitForSelector('text=选手战绩明细-30000行.xlsx', { timeout: 60000 });
});

await step('打开 PDF 审阅页', async () => {
  await page.click('.doc-card:has-text("对战手册") >> text=打开审阅');
  await page.waitForSelector('.pdf-page canvas.page-canvas', { timeout: 30000 });
  await page.waitForFunction(() => document.querySelector('.textLayer')?.children.length > 5, null, { timeout: 30000 });
});

await step('缩略图渲染', async () => {
  await page.waitForFunction(() => document.querySelectorAll('.thumb-canvas-wrap canvas').length >= 3, null, { timeout: 30000 });
});

await step('全文搜索+命中打点+高亮', async () => {
  await page.fill('.search-box input', '申诉');
  await page.click('text=搜索');
  await page.waitForFunction(() => document.querySelectorAll('.thumb-hit-dot').length > 0, null, { timeout: 120000 });
  await page.waitForFunction(() => document.querySelectorAll('.textLayer mark').length > 0, null, { timeout: 30000 });
  const dots = await page.locator('.thumb-hit-dot').count();
  const marks = await page.locator('.textLayer mark').count();
  console.log('   命中页打点:', dots, '当前页高亮:', marks);
  // 下一条跳转
  await page.click('text=↓ 下一条');
  await page.waitForTimeout(800);
  const cur = await page.locator('.textLayer mark.hit-current').count();
  if (cur !== 1) throw new Error('当前命中高亮数量异常: ' + cur);
});

await step('跳转到损坏页(87)', async () => {
  await page.fill('.page-jump input', '87');
  await page.waitForSelector('.page-error', { timeout: 15000 });
  await page.click('text=下一页 ›');
  await page.waitForSelector('.pdf-page canvas.page-canvas', { timeout: 15000 });
});

await step('裁判框选批注', async () => {
  await page.click('text=✎ 框选批注');
  const box = await page.locator('.pdf-page-slot.active .pdf-page').boundingBox();
  await page.mouse.move(box.x + 100, box.y + 150);
  await page.mouse.down();
  await page.mouse.move(box.x + 320, box.y + 260, { steps: 5 });
  await page.mouse.up();
  await page.fill('.ann-pop textarea', '此处申诉流程与秩序册不一致,请复核。');
  await page.click('text=保存批注');
  await page.waitForSelector('.ann-rect', { timeout: 5000 });
  await page.waitForSelector('.ann-item', { timeout: 5000 });
  // 状态应变为已标注
  await page.waitForSelector('.tag.annotated', { timeout: 5000 });
});

await step('表格页:虚拟滚动+筛选+列宽', async () => {
  await page.click('text=← 返回');
  await page.click('.doc-card:has-text("战绩明细") >> text=打开审阅');
  await page.waitForSelector('.sheet-table tbody tr', { timeout: 60000 });
  const rows = await page.locator('.sheet-table tbody tr').count();
  console.log('   虚拟滚动渲染行数:', rows);
  if (rows > 100) throw new Error('虚拟滚动失效,渲染了 ' + rows + ' 行');
  // 筛选
  await page.selectOption('.sheet-toolbar select', { label: '定向越野' });
  await page.waitForTimeout(500);
  const info = await page.textContent('.sheet-toolbar .muted');
  console.log('   筛选信息:', info.trim());
  if (!info.includes('筛选后')) throw new Error('筛选未生效');
  // 滚动到底部不卡
  await page.evaluate(() => {
    const vp = document.querySelector('.sheet-viewport');
    vp.scrollTop = vp.scrollHeight;
  });
  await page.waitForTimeout(500);
});

await step('审阅清单+导出', async () => {
  await page.click('text=审阅清单');
  await page.waitForSelector('.review-table tbody tr', { timeout: 10000 });
  // 切到主管身份
  await page.click('.role-btn:has-text("赛事主管")');
  const dl = page.waitForEvent('download', { timeout: 10000 });
  await page.click('text=⬇ 导出审阅清单');
  const download = await dl;
  console.log('   导出文件:', download.suggestedFilename());
});

console.log('\n页面错误:', errors.length ? errors.slice(0, 10) : '无');
await browser.close();
process.exit(errors.length ? 1 : 0);
