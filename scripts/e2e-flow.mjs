/**
 * 真实 UI 业务闭环 E2E（会改动 o-1001 种子单，运行后请用 --reset 重置库）：
 * 店长登录 -> 审核 o-1001 -> 勾选天幕/炉具逐项退回并填原因 -> 确认提交
 * 搭配师登录 -> 打开退回单编辑器 -> 看到原因 -> 换轻量天幕、移除原天幕
 * -> 保存草稿 -> 风险确认 -> 提交生成 v2 -> 校验 API 状态/版本/审核记录
 */
import { chromium } from 'playwright-core';

const BASE = process.env.API_BASE || 'http://127.0.0.1:3001';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
let pass = 0, fail = 0;
function ok(cond, msg, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${msg}`); }
  else { fail++; console.error(`  ✗ ${msg} ${detail}`); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path, opts) {
  const r = await fetch(`${BASE}/api${path}`, opts);
  return { status: r.status, data: await r.json().catch(() => null) };
}
async function clickConfirmBox(page, buttonText) {
  await page.waitForSelector('.el-message-box', { timeout: 8000 });
  await sleep(200);
  const btn = page.locator('.el-message-box__btns .el-button--primary').first();
  await btn.click();
  await page.waitForTimeout(400);
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });

try {
  /* ---------- 店长：逐项退回 ---------- */
  console.log('1) 店长 UI 逐项退回 o-1001');
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
    await page.locator('.login-account', { hasText: '陈默' }).click();
    await page.waitForURL('**/review');
    await page.goto(`${BASE}/review/o-1001`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.rd-table .el-table__row');
    await sleep(500);

    // 勾选天幕、炉具两行的退回框
    await page.locator('.rd-table .el-table__row', { hasText: '云庇 6m 黑胶天幕' })
      .locator('.rd-check .el-checkbox__input').click();
    await page.locator('.rd-table .el-table__row', { hasText: '焱峰 分体炉头' })
      .locator('.rd-check .el-checkbox__input').click();
    await sleep(300);
    ok(await page.locator('.rd-action-bar .rd-selected b').innerText() === '2', '已勾选退回 2 项');

    // 逐行填写原因
    const tarpRow = page.locator('.rd-table .el-table__row', { hasText: '云庇 6m 黑胶天幕' });
    await tarpRow.locator('textarea').fill('黑胶天幕 1.9kg 导致整单超重且超预算，请更换 4.5m 涂银轻量天幕（轻风 1.15kg）');
    const stoveRow = page.locator('.rd-table .el-table__row', { hasText: '焱峰 分体炉头' });
    await stoveRow.locator('textarea').fill('炉具与气罐接口系列需与门店主推一致，请替换为轻羽一体炉头');
    await sleep(200);

    // 提交退回 + 确认弹窗
    await page.locator('.rd-action-bar .el-button--danger', { hasText: '提交逐项退回' }).click();
    await clickConfirmBox(page);
    await page.waitForURL('**/review', { timeout: 10000 });
    await sleep(800);
    ok(page.url().endsWith('/review'), '退回成功后回到审核队列');
    ok(errors.length === 0, '店长流程无页面异常', errors.join(' | '));
    await ctx.close();
  }

  const afterReturn = await api('/orders/o-1001');
  ok(afterReturn.data.order.status === 'returned', 'API 确认单据状态 returned', afterReturn.data.order.status);
  const rev = afterReturn.data.reviews[0];
  ok(rev.decision === 'return' && rev.reviewer_name === '陈默', '审核记录为陈默退回');
  const retItems = rev.items.filter((i) => i.decision === 'return');
  ok(retItems.length === 2 && retItems.every((i) => i.reason.length > 10), '2 个退回条目均带原因');

  /* ---------- 搭配师：改版重提 v2 ---------- */
  console.log('2) 搭配师 UI 改版并提交 v2');
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
    await page.locator('.login-account', { hasText: '林夏' }).click();
    await page.waitForURL('**/dashboard');
    await page.goto(`${BASE}/builder/o-1001`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.builder-reasons');
    await sleep(500);
    const banner = await page.locator('.builder-reasons').innerText();
    ok(banner.includes('云庇') && banner.includes('焱峰'), '编辑器展示两条退回意见');

    // 装备库中加入轻量天幕
    const newTarp = page.locator('.builder-lib .lib-row', { hasText: '轻风 4.5m 涂银天幕' });
    await newTarp.locator('.lib-row__add').click();
    await sleep(400);
    ok(await page.locator('.builder-cart .el-table__row', { hasText: '轻风 4.5m 涂银天幕' }).count() === 1, '轻量天幕已加入搭配区');

    // 移除原黑胶天幕行
    const oldTarpRow = page.locator('.builder-cart .el-table__row', { hasText: '云庇 6m 黑胶天幕' });
    await oldTarpRow.locator('.el-button--danger').first().click();
    await sleep(400);
    // 批量移除确认框（行内删除无确认，直接移除；若出现 messagebox 则确认）
    const boxVisible = await page.locator('.el-message-box').count();
    if (boxVisible) await clickConfirmBox(page);
    await sleep(300);
    ok(await page.locator('.builder-cart .el-table__row', { hasText: '云庇 6m 黑胶天幕' }).count() === 0, '原黑胶天幕已移除');

    // 保存草稿
    await page.locator('.builder-head__actions .el-button', { hasText: '保存草稿' }).click();
    await page.waitForSelector('.el-message', { timeout: 8000 });
    await sleep(600);
    ok(true, '保存草稿成功提示出现');

    // 提交审核（仍有轻微超限 -> 风险确认框）
    await page.locator('.builder-head__actions .el-button--primary', { hasText: '提交审核' }).click();
    await clickConfirmBox(page, '仍要提交');
    await page.waitForURL('**/orders/o-1001', { timeout: 12000 });
    await sleep(800);
    ok(page.url().includes('/orders/o-1001'), '提交后跳转单据详情');
    ok(errors.length === 0, '搭配师流程无页面异常', errors.join(' | '));
    await page.screenshot({ path: 'verify-shots/18-flow-v2-detail.png', fullPage: true });
    await ctx.close();
  }

  const afterSubmit = await api('/orders/o-1001');
  const o = afterSubmit.data.order;
  ok(o.status === 'pending' && o.current_version === 2, `改版重提后 pending / v${o.current_version}`, `${o.status} v${o.current_version}`);
  ok(afterSubmit.data.versions.length === 2, '版本历史共 2 版');
  const v2 = afterSubmit.data.current_version;
  ok(v2.items.some((i) => i.gear_id === 'g-tarp-02') && !v2.items.some((i) => i.gear_id === 'g-tarp-01'),
     'v2 快照已替换为轻量天幕');
  ok(v2.change_note.includes('第 2 版'), 'v2 改动说明自动生成', v2.change_note);
  ok(afterSubmit.data.reviews.length === 1 && afterSubmit.data.reviews[0].decision === 'return',
     '重提后仅保留上一轮退回审核记录（v2 待新审核）');

  // 店长再次审核 v2：整单通过（UI）
  console.log('3) 店长 UI 整单通过 v2');
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
    await page.locator('.login-account', { hasText: '陈默' }).click();
    await page.waitForURL('**/review');
    await page.goto(`${BASE}/review/o-1001`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.rd-table .el-table__row');
    await sleep(500);
    const titleText = await page.locator('.rd-head').innerText();
    ok(titleText.includes('审核对象 v2'), '审核页展示 v2 快照');
    await page.locator('.rd-action-bar .el-button--success', { hasText: '整单通过' }).click();
    await clickConfirmBox(page);
    await page.waitForURL('**/review', { timeout: 10000 });
    await sleep(800);
    await ctx.close();
  }
  const final = await api('/orders/o-1001');
  ok(final.data.order.status === 'approved', 'v2 整单通过 -> approved');
  ok(final.data.reviews[0].decision === 'approve' && final.data.reviews[0].version_no === 2, '最新审核为 v2 通过记录');

  console.log(`\nUI 闭环结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
} catch (e) {
  console.error('流程脚本异常:', e);
  process.exit(1);
} finally {
  await browser.close();
}
