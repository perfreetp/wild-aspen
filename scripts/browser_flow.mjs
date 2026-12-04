// 关键业务流浏览器验证：供应商报价 -> 总务对比通过 -> 导出 -> 身份切换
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
const check = (name, cond, extra = '') => { results.push({ name, ok: !!cond }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`) }

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--disable-gpu', '--no-first-run'] })
async function ctxFor(uid, width = 1440, height = 1000) {
  const context = await browser.newContext({ viewport: { width, height }, locale: 'zh-CN' })
  await context.addInitScript((id) => { try { localStorage.setItem('edufit-user', id) } catch {} }, uid)
  const page = await context.newPage()
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[console.error] ${m.text().slice(0, 300)}`) })
  return { context, page }
}

try {
  // A. 供应商 s3 对 P2 逐项报价（修复后价格应默认带入目录价）
  {
    const { context, page } = await ctxFor('u_s3', 1440, 950)
    await page.goto(`${BASE}/supplier/quote/pv-002-v1`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.quote-edit-row', { timeout: 15000 })
    check('报价明细 8 行', await page.locator('.quote-edit-row').count() === 8)
    const firstPrice = await page.locator('.qer-price input').first().inputValue()
    check('单价默认目录参考价', Number(firstPrice) > 0, `first=${firstPrice}`)
    const total = await page.locator('.cc-price').count() // noop
    void total
    const totalShown = await page.locator('aside .cc-price, .surface .cc-price').first().innerText().catch(() => '')
    void totalShown
    await page.screenshot({ path: join(shotDir, '20-quote-filled.png'), fullPage: true })
    await page.getByRole('button', { name: /提交报价/ }).first().click()
    await page.waitForFunction(() => location.pathname.startsWith('/supplier/tasks'), { timeout: 15000 })
    check('提交报价并跳转任务列表', page.url().includes('/supplier/tasks'))
    await page.screenshot({ path: join(shotDir, '21-supplier-tasks-done.png'), fullPage: true })
    await context.close()
  }

  // B. 总务主任对比 P2（现在 3 家报价）-> 选华东 s1 通过
  {
    const { context, page } = await ctxFor('u_director', 1440, 1000)
    await page.goto(`${BASE}/review/compare/pv-002-v1`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.compare-col', { timeout: 15000 })
    check('对比列 3 家', await page.locator('.compare-col').count() === 3)
    const body = await page.locator('body').innerText()
    check('出现总价最低标记', body.includes('总价最低'))
    check('出现最快交期标记', body.includes('最短'))
    await page.screenshot({ path: join(shotDir, '22-compare-three.png'), fullPage: true })

    const s1 = page.locator('.compare-col').filter({ hasText: '华东教具供应有限公司' }).first()
    await s1.getByRole('button', { name: /选择此供应商并通过|已选此家/ }).click()
    await page.waitForSelector('.ant-modal-content', { timeout: 5000 })
    await page.screenshot({ path: join(shotDir, '23-review-modal.png') })
    await page.locator('.ant-modal-footer .ant-btn-primary').click()
    const bannerOk = await page.waitForFunction(() => document.body.innerText.includes('审核已通过'), { timeout: 12000 }).then(() => true).catch(() => false)
    check('审核通过横幅出现', bannerOk)
    await page.waitForTimeout(500)
    await page.screenshot({ path: join(shotDir, '24-compare-approved.png'), fullPage: true })

    // C. 导出清单
    await page.goto(`${BASE}/plans/pl-2026-002/export/pv-002-v1`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.export-sheet', { timeout: 15000 })
    const sheet = await page.locator('.export-sheet').innerText()
    check('清单含标题/合计/签署/中标方', sheet.includes('教室教具配置清单') && sheet.includes('合计金额') && sheet.includes('华东教具供应有限公司') && sheet.includes('周正'))
    await page.screenshot({ path: join(shotDir, '25-export-sheet.png'), fullPage: true })

    // 测试 CSV 下载
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 8000 }).catch(() => null),
      page.getByRole('button', { name: /导出 CSV/ }).click(),
    ])
    check('CSV 下载触发', !!download, download ? download.suggestedFilename() : 'no download')
    await context.close()
  }

  // D. 手机宽度导出页（独立上下文，避免 resize 崩溃）
  {
    const { context, page } = await ctxFor('u_director', 390, 844)
    await page.goto(`${BASE}/plans/pl-2026-002/export/pv-002-v1`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.export-sheet', { timeout: 15000 })
    await page.screenshot({ path: join(shotDir, '26-export-mobile.png'), fullPage: true })
    check('手机导出页渲染', await page.locator('.export-sheet').count() === 1)
    await context.close()
  }

  // E. 身份切换 UI
  {
    const { context, page } = await ctxFor('u_leader')
    await page.goto(`${BASE}/plans`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.plan-card', { timeout: 15000 })
    await page.locator('.user-chip').click()
    await page.waitForSelector('.ant-dropdown-menu', { timeout: 5000 })
    await page.locator('.ant-dropdown-menu').getByText('周正', { exact: true }).click()
    await page.waitForFunction(() => location.pathname.startsWith('/review'), { timeout: 10000 })
    check('身份切换跳转审核台', page.url().includes('/review'))
    await context.close()
  }

  // F. 供应商任务页（s1 视角，P2 已报价）
  {
    const { context, page } = await ctxFor('u_s1')
    await page.goto(`${BASE}/supplier/tasks`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.surface h3', { timeout: 15000 })
    const text = await page.locator('body').innerText()
    check('s1 看到已报价任务与合计', text.includes('已提交报价') || text.includes('我的报价合计'))
    await page.screenshot({ path: join(shotDir, '27-supplier-s1-tasks.png'), fullPage: true })
    await context.close()
  }
} finally {
  await browser.close()
  const r = await fetch(`${BASE}/api/admin/reset`, { method: 'POST' })
  const j = await r.json().catch(() => ({}))
  console.log(`\n重置演示数据 ok=${j.ok}`)
}

console.log('\n===== 控制台错误 =====')
if (!errors.length) console.log('无')
else [...new Set(errors)].forEach((e) => console.log(e))
const failed = results.filter((r) => !r.ok)
console.log(`\n流程验证：${results.length - failed.length}/${results.length} 通过`)
process.exit(failed.length ? 1 : 0)
