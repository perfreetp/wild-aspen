// 浏览器端到端验证（playwright-core 驱动系统 Chrome，无需下载浏览器）
// 前置：python server/server.py 已在 8787 运行且 npm run build 已产出 dist（改动前端后需重新 build）
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const shotDir = join(root, 'shots')
mkdirSync(shotDir, { recursive: true })

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const BASE = 'http://127.0.0.1:8787'
const errors = []
const results = []

function check(name, cond, extra = '') {
  results.push({ name, ok: !!cond })
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`)
}

async function newContext(browser, uid, width = 1440, height = 900) {
  const context = await browser.newContext({ viewport: { width, height }, locale: 'zh-CN' })
  await context.addInitScript((id) => {
    try { localStorage.setItem('edufit-user', id) } catch {}
  }, uid)
  const page = await context.newPage()
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[console.error] ${msg.text().slice(0, 300)}`)
  })
  return { context, page }
}

async function step(name, fn) {
  console.log(`\n--- ${name} ---`)
  try {
    await fn()
  } catch (e) {
    check(`${name} 执行无异常`, false, e.message.split('\n')[0])
    errors.push(`[step:${name}] ${e.message}`)
  }
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--disable-gpu', '--no-first-run'] })

try {
  await step('1. 组长选型页 + 主题/品牌', async () => {
    const { context, page } = await newContext(browser, 'u_leader')
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.plan-card', { timeout: 15000 })
    const cards = await page.locator('.plan-card').count()
    check('选型页渲染 4 张方案卡片', cards === 4, `cards=${cards}`)
    check('P3 超容卡片标红', await page.locator('.plan-card.is-over').count() >= 1)
    await page.screenshot({ path: join(shotDir, '01-board-light-blue-desktop.png'), fullPage: true })

    await page.locator('button[aria-label="切换亮暗主题"]').click()
    await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark')
    check('切换深色主题后卡片仍在（无刷新）', await page.locator('.plan-card').count() === 4)
    await page.screenshot({ path: join(shotDir, '02-board-dark-blue-desktop.png'), fullPage: true })

    await page.locator('button[data-brand="crimson"]').click()
    await page.waitForFunction(() => document.documentElement.getAttribute('data-brand') === 'crimson')
    const primary = (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--brand-primary'))).trim().toLowerCase()
    check('品牌变量切换为树人红 #C2402F', primary === '#c2402f', `--brand-primary=${primary}`)
    await page.screenshot({ path: join(shotDir, '03-board-dark-red-desktop.png'), fullPage: true })
    await context.close()
  })

  await step('2. 手机断点横滑轨道', async () => {
    const { context, page } = await newContext(browser, 'u_leader', 390, 844)
    await page.goto(`${BASE}/plans`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.plan-card', { timeout: 15000 })
    const board = page.locator('.plan-board.rail')
    const display = await board.evaluate((el) => getComputedStyle(el).display)
    const overflowX = await board.evaluate((el) => getComputedStyle(el).overflowX)
    check('手机端卡片轨道为 Flex 横滑', display === 'flex' && overflowX === 'auto', `display=${display} overflowX=${overflowX}`)
    const cardWidth = await page.locator('.plan-card').first().evaluate((el) => el.getBoundingClientRect().width)
    check('手机端卡片为单列大卡（约 84vw）', cardWidth > 300 && cardWidth < 360, `width=${Math.round(cardWidth)}`)
    await page.screenshot({ path: join(shotDir, '04-board-mobile-rail.png') })
    await context.close()
  })

  await step('3. 新建编辑器 + 实时超容', async () => {
    const { context, page } = await newContext(browser, 'u_leader', 1440, 900)
    await page.goto(`${BASE}/plans/new`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.module-section', { timeout: 15000 })
    check('编辑器按数学课程渲染 3 个分级模块', await page.locator('.module-section').count() === 3)
    await page.screenshot({ path: join(shotDir, '05-editor-desktop.png'), fullPage: true })

    await page.locator('.module-section').first().locator('.catalog-item button:has-text("添加")').first().click()
    await page.waitForSelector('.config-line', { timeout: 5000 })
    const qtyInput = page.locator('.config-line .cl-qty input').first()
    await qtyInput.fill('99')
    await qtyInput.blur()
    await page.waitForSelector('.config-line.is-over', { timeout: 5000 })
    const overText = await page.locator('.config-line.is-over').first().innerText()
    check('编辑器实时超容标红', /超容|99\//.test(overText), overText.replace(/\n/g, ' ').slice(0, 100))
    await page.screenshot({ path: join(shotDir, '06-editor-overcap.png'), fullPage: true })

    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(shotDir, '07-editor-mobile.png'), fullPage: true })
    await context.close()
  })

  await step('4. P3 超容详情', async () => {
    const { context, page } = await newContext(browser, 'u_leader')
    await page.goto(`${BASE}/plans/pl-2026-003`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.es-table, .version-card', { timeout: 15000 })
    const body = await page.locator('body').innerText()
    check('P3 详情展示超容 45/36', body.includes('45/36'))
    await page.screenshot({ path: join(shotDir, '08-plan-detail-over.png'), fullPage: true })
    await context.close()
  })

  await step('5. 供应商 s3 逐项报价提交', async () => {
    const { context, page } = await newContext(browser, 'u_s3', 1440, 900)
    await page.goto(`${BASE}/supplier/tasks`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.surface h3', { timeout: 15000 })
    await page.screenshot({ path: join(shotDir, '09-supplier-tasks.png'), fullPage: true })

    await page.goto(`${BASE}/supplier/quote/pv-002-v1`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.quote-edit-row', { timeout: 15000 })
    check('报价页列出 P2 全部 8 项明细', await page.locator('.quote-edit-row').count() === 8)
    const firstPrice = await page.locator('.qer-price input').first().inputValue()
    check('报价单价默认带入目录参考价', Number(firstPrice) > 0, `firstPrice=${firstPrice}`)
    await page.screenshot({ path: join(shotDir, '10-quote-editor.png'), fullPage: true })

    await page.getByRole('button', { name: /提交报价/ }).first().click()
    await page.waitForFunction(() => location.pathname.startsWith('/supplier/tasks'), { timeout: 15000 })
    check('提交后回到任务列表', page.url().includes('/supplier/tasks'))
    await page.screenshot({ path: join(shotDir, '10b-supplier-after-submit.png'), fullPage: true })
    await context.close()
  })

  await step('6. 总务主任对比并通过', async () => {
    const { context, page } = await newContext(browser, 'u_director', 1440, 1000)
    await page.goto(`${BASE}/review`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.surface h3', { timeout: 15000 })
    await page.screenshot({ path: join(shotDir, '11-review-queue.png'), fullPage: true })

    await page.goto(`${BASE}/review/compare/pv-002-v1`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.compare-col', { timeout: 15000 })
    check('对比页渲染 3 家供应商列（s3 已报价）', await page.locator('.compare-col').count() === 3)
    const body = await page.locator('body').innerText()
    check('对比页含总价最低/交期标识', body.includes('总价最低') && /天/.test(body))
    await page.screenshot({ path: join(shotDir, '12-compare-three.png'), fullPage: true })

    const s1Col = page.locator('.compare-col').filter({ hasText: '华东教具供应有限公司' }).first()
    await s1Col.getByRole('button', { name: /选择此供应商并通过|已选此家/ }).click()
    await page.waitForSelector('.ant-modal-content', { timeout: 5000 })
    const modalText = await page.locator('.ant-modal-content').innerText()
    check('通过弹窗含定标信息与意见', modalText.includes('华东教具') && modalText.includes('审核通过'))
    await page.screenshot({ path: join(shotDir, '13-review-modal.png') })
    await page.locator('.ant-modal-footer .ant-btn-primary').click()
    await page.waitForFunction(() => document.body.innerText.includes('审核已通过'), { timeout: 10000 })
    check('审核通过结果横幅出现')
    await page.screenshot({ path: join(shotDir, '14-compare-approved.png'), fullPage: true })
    await context.close()
  })

  await step('7. 导出清单', async () => {
    const { context, page } = await newContext(browser, 'u_director', 1280, 1000)
    await page.goto(`${BASE}/plans/pl-2026-002/export/pv-002-v1`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.export-sheet', { timeout: 15000 })
    const sheet = await page.locator('.export-sheet').innerText()
    check('清单含标题/合计/签署/中标供应商', sheet.includes('教室教具配置清单') && sheet.includes('合计金额') && sheet.includes('教研组长') && sheet.includes('华东教具供应有限公司'))
    await page.screenshot({ path: join(shotDir, '15-export-sheet.png'), fullPage: true })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(shotDir, '16-export-mobile.png'), fullPage: true })
    await context.close()
  })

  await step('8. 顶栏身份切换', async () => {
    const { context, page } = await newContext(browser, 'u_leader', 1440, 900)
    await page.goto(`${BASE}/plans`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.plan-card', { timeout: 15000 })
    await page.locator('.user-chip').click()
    await page.waitForSelector('.ant-dropdown-menu', { timeout: 5000 })
    await page.locator('.ant-dropdown-menu').getByText('周正', { exact: true }).click()
    await page.waitForFunction(() => location.pathname.startsWith('/review'), { timeout: 10000 })
    check('切换总务主任后跳转审核台', page.url().includes('/review'))
    await context.close()
  })
} finally {
  await browser.close()
  try {
    const r = await fetch(`${BASE}/api/admin/reset`, { method: 'POST' })
    const j = await r.json()
    console.log(`\n已重置演示数据：ok=${j.ok}`)
  } catch (e) {
    console.log('reset failed:', e.message)
  }
}

console.log('\n===== 浏览器控制台错误 =====')
if (errors.length === 0) console.log('无 pageerror / console.error')
else [...new Set(errors)].forEach((e) => console.log(e))

const failed = results.filter((r) => !r.ok)
console.log(`\n浏览器验证：${results.length - failed.length}/${results.length} 通过`)
process.exit(failed.length ? 1 : 0)
