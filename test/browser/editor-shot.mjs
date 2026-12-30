// Screenshot the editor once it has painted. Usage: node test/browser/editor-shot.mjs <url> <out.png> [wait ms]
import { chromium } from 'playwright'
const [url, out, wait = '2500'] = process.argv.slice(2)
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome', args: ['--use-angle=metal', '--enable-gpu'] })
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 })
const logs = []
page.on('console', (m) => m.type() !== 'debug' && logs.push(m.type() + ': ' + m.text()))
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message))
await page.goto(url)
try {
  await page.waitForFunction(() => (window.editor?.stats.frames ?? 0) > 0 || (window.playStats?.frames ?? 0) > 2, null, { timeout: 60000 })
} catch {
  logs.push('timeout: nothing painted')
}
await page.waitForTimeout(+wait)
const stats = await page.evaluate(() => window.editor?.stats)
await page.screenshot({ path: out })
console.log(JSON.stringify(stats), '\n' + logs.slice(0, 30).join('\n'))
await browser.close()
