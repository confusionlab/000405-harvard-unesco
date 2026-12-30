import { openStudio } from './harness.mjs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const out = 'dist/studies'
await mkdir(out, { recursive: true })
const { browser, page, errors } = await openStudio(1440, 900)
try {
  const frame = async () =>
    page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))),
    )
  const snap = async (name) => {
    await frame()
    await page.screenshot({ path: out + '/' + name + '.png' })
  }
  async function study(title, name) {
    await page.locator('.project-title').click()
    await page.locator('.library').getByRole('button', { name: title, exact: true }).click()
    await frame()
    await page.locator('.artwork').screenshot({ type: 'jpeg', quality: 93, path: out + '/' + name + '.jpg' })
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    const d = page.waitForEvent('download')
    await page.getByText('Download PNG').click()
    const data = await readFile(await (await d).path())
    assert.equal(data.readUInt32BE(16), 2400)
    assert.equal(data.readUInt32BE(20), 1600)
    await writeFile(out + '/' + name + '.png', data)
  }
  await snap('studio')
  await study('Poppy Meadow', 'meadow')
  await study('Golden Orchard', 'orchard')
  await study('Blue Hour', 'twilight')
  await page.locator('.project-title').click()
  await page.getByText('Poppy Meadow').click()
  await page.getByRole('button', { name: 'Canvas format' }).click()
  await page.getByText(/Portrait ·/).click()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('.mobile-open').click()
  await snap('mobile')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
