// Opens a page and reports console output, errors and a screenshot.
import { chromium } from 'playwright'
const [url, out] = process.argv.slice(2)
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] })
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
page.on('console', (m) => console.log('console', m.type(), m.text().slice(0, 300)))
page.on('pageerror', (e) => console.log('pageerror', e.message))
page.on('requestfailed', (r) => console.log('failed', r.url(), r.failure()?.errorText))
page.on('response', (r) => r.status() >= 400 && console.log('status', r.status(), r.url()))
await page.goto(url)
await page.waitForTimeout(8000)
console.log('stats', JSON.stringify(await page.evaluate(() => window.editor?.stats ?? null)))
await page.screenshot({ path: out })
await browser.close()
