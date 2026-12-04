// 开发模式冒烟：Vite(5173) + 代理 API(8787) 下页面渲染与控制台错误
import { chromium } from 'playwright-core'

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true, args: ['--disable-gpu'],
})
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
await context.addInitScript(() => localStorage.setItem('edufit-user', 'u_leader'))
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })

await page.goto('http://127.0.0.1:5173/plans', { waitUntil: 'networkidle', timeout: 30000 })
await page.waitForSelector('.plan-card', { timeout: 20000 })
const cards = await page.locator('.plan-card').count()
const over = await page.locator('.plan-card.is-over').count()
console.log(`dev mode: cards=${cards} overCards=${over}`)

// 供应商身份（独立上下文，避免 init 脚本覆盖）
await context.close()
const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })
await ctx2.addInitScript(() => localStorage.setItem('edufit-user', 'u_s3'))
const page2 = await ctx2.newPage()
const errors2 = []
page2.on('pageerror', (e) => errors2.push(e.message))
page2.on('console', (m) => { if (m.type() === 'error') errors2.push(m.text().slice(0, 200)) })
await page2.goto('http://127.0.0.1:5173/supplier/tasks', { waitUntil: 'networkidle', timeout: 30000 })
await page2.waitForSelector('.stat-card', { timeout: 20000 })
const body = await page2.locator('body').innerText()
console.log('supplier tasks has 博睿:', body.includes('博睿教育装备有限公司'))
await ctx2.close()

console.log('console errors:', errors.length + errors2.length ? [...new Set([...errors, ...errors2])] : 'none')
await browser.close()
process.exit(cards === 4 && over >= 1 && !errors.length && !errors2.length ? 0 : 1)
