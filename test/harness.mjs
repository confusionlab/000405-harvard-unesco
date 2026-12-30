import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export async function openStudio(width = 1440, height = 900) {
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({
    viewport: { width, height },
    acceptDownloads: true,
    reducedMotion: 'reduce',
  })
  const errors = []
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(e.message)
  })
  page.on('console', (e) => {
    if (e.type() === 'error') {
      errors.push(e.text())
      console.error(e.text().slice(0, 1200))
    }
  })
  try {
    await page.context().setOffline(true)
    await page.goto(pathToFileURL(resolve('dist/Fieldwork.html')).href)
    await page.waitForSelector('.artwork', { timeout: 20000 })
    return { browser, page, errors }
  } catch (err) {
    await browser.close()
    throw err
  }
}
