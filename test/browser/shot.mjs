// Usage: node test/browser/shot.mjs <url> <out.png> [width height]
import { chromium } from 'playwright'
const [url, out, w = '1500', h = '1000'] = process.argv.slice(2)
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome', args: ['--use-angle=metal', '--enable-gpu'] })
const page = await browser.newPage({ viewport: { width: +w, height: +h } })
const logs = []
page.on('console', (m) => logs.push(m.type() + ': ' + m.text()))
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message))
await page.goto(url)
try { await page.waitForFunction(() => document.title === 'ready', null, { timeout: 60000 }) } catch (e) { logs.push('timeout') }
const info = await page.evaluate(() => window.probe ?? null)
await page.screenshot({ path: out })
console.log(JSON.stringify(info), logs.slice(0, 20).join('\n'))
await browser.close()
