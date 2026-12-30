import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { openStudio } from './harness.mjs'

const { browser, page, errors } = await openStudio()
try {
  const button = (name) => page.getByRole('button', { name, exact: true })
  await page.locator('.project-title').click()
  await button('Flock & Flowers').click()
  assert.equal(await page.locator('.layer').count(), 8)
  await page.goto(pathToFileURL(resolve('dist/Flock-and-Flowers.html')).href)
  await page.locator('.artwork').waitFor()
  assert.equal(await page.locator('.project-title').innerText(), 'Flock & Flowers')
  assert.equal(await button('3D').getAttribute('aria-pressed'), 'true')
  await mkdir('dist/studies', { recursive: true })
  for (const mode of ['3D', 'Final composite']) {
    await button(mode).click()
    for (const [phase, name] of [
      ['0', 'approach'],
      ['0.4167', 'dive'],
      ['0.56', 'rise'],
    ]) {
      await page.getByLabel('Timeline').fill(phase)
      await page.waitForTimeout(120)
      await page
        .locator('.artwork')
        .screenshot({ path: 'dist/studies/flock-' + mode + '-' + name + '.jpg', quality: 93 })
    }
    await button('Export').click()
    const download = page.waitForEvent('download')
    await page.getByText('Download PNG').click()
    const file = await download
    const path = await file.path()
    const bytes = await readFile(path)
    const alpha = await page.evaluate(async (data) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + data
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0)
      return [
        ctx.getImageData(5, 5, 1, 1).data[3],
        ctx.getImageData(img.width / 2, img.height - 20, 1, 1).data[3],
      ]
    }, bytes.toString('base64'))
    await writeFile('dist/studies/flock-' + mode + '.png', bytes)
    assert.deepEqual(alpha, [0, 255])
  }
  assert.deepEqual(errors, [])
  console.log('Flock & Flowers study, standalone, 3D and painted transparency passed')
} finally {
  await browser.close()
}
