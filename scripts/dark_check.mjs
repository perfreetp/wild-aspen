// 深色主题下 AntD 组件底色与根画布核查（视口截图，避免 fullPage 伪影）
import { chromium } from 'playwright-core'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true, args: ['--disable-gpu'],
})
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
await context.addInitScript(() => {
  localStorage.setItem('edufit-user', 'u_leader')
  localStorage.setItem('edufit-theme', 'dark')
  localStorage.setItem('edufit-brand', 'azure')
})
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.goto('http://127.0.0.1:8787/plans', { waitUntil: 'networkidle' })
await page.waitForSelector('.plan-card', { timeout: 15000 })
await page.waitForTimeout(600)

const info = await page.evaluate(() => {
  const sel = document.querySelector('.ant-select-selector')
  const seg = document.querySelector('.ant-segmented')
  const htmlBg = getComputedStyle(document.documentElement).backgroundColor
  const bodyBg = getComputedStyle(document.body).backgroundColor
  const selBg = sel ? getComputedStyle(sel).backgroundColor : null
  const segBg = seg ? getComputedStyle(seg).backgroundColor : null
  return { htmlBg, bodyBg, selBg, segBg, theme: document.documentElement.getAttribute('data-theme') }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: join(root, 'shots', '30-dark-viewport.png') })

// 打开课程下拉，检查弹层暗色
await page.locator('.toolbar .ant-select').first().click()
await page.waitForSelector('.ant-select-dropdown', { timeout: 5000 })
const dropdownBg = await page.locator('.ant-select-dropdown').first().evaluate((el) => getComputedStyle(el).backgroundColor)
console.log('dropdown bg:', dropdownBg)
await page.screenshot({ path: join(root, 'shots', '31-dark-select-open.png') })

console.log('pageerrors:', errors.length ? errors : 'none')
await browser.close()
process.exit(errors.length ? 1 : 0)
