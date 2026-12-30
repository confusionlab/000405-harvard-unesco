// Screenshots of scenes in live playback at given moments.
//   node test/browser/play-shots.mjs <out dir> <scene id>@<t>,<t> ...
import { chromium } from 'playwright'
const [dir, ...jobs] = process.argv.slice(2)
const base = process.env.EDITOR ?? 'http://127.0.0.1:63232'
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] })
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
for (const job of jobs) {
  const [id, times] = job.split('@')
  await page.goto(`${base}/play/${id}`)
  await page.waitForFunction(() => window.playStats?.frames > 2, null, { timeout: 60000 })
  for (const t of times.split(',').map(Number)) {
    await page.evaluate((t) => {
      window.editor.clock.pause()
      window.editor.clock.seek(t)
    }, t)
    const f = await page.evaluate(() => window.playStats.frames)
    await page.waitForFunction((f) => window.playStats.frames > f + 3, f, { timeout: 60000 })
    await page.screenshot({ path: `${dir}/${id}-${t}.png` })
    console.log(id, t, 'render ms', await page.evaluate(() => Math.round(window.playStats.render)))
  }
}
if (errors.length) console.log('errors:', errors.slice(0, 10).join('\n'))
await browser.close()
