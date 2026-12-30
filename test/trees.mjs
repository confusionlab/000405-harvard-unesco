import { openStudio } from './harness.mjs'
import { preset } from '../src/presets.ts'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const w = preset(3)
await mkdir('renders', { recursive: true })
const buffer = Buffer.from(JSON.stringify(w, null, 2))
await writeFile('renders/Five tree forms.json', buffer)
const { browser, page, errors } = await openStudio(1730, 980)
try {
  page.setDefaultTimeout(5000)
  await page.locator('.project-title').click()
  await page.getByRole('button', { name: 'Five tree forms' }).click()
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const shot = async (name) => {
    await page.waitForTimeout(280)
    return page.locator('.artwork').screenshot(name ? { path: 'renders/' + name + '.png' } : {})
  }
  await page.locator('.layer-name').filter({ hasText: 'Orchard' }).click()
  const select = page.getByRole('combobox', { name: 'Tree type' })
  await click('3D')
  const original = await shot('Tree geometry')
  await select.selectOption({ label: 'Fir' })
  assert(!(await shot()).equals(original))
  await click('Undo')
  assert.equal(await select.inputValue(), '0')
  assert((await shot()).equals(original))
  await click('Final composite')
  const art = await shot('Tree painting')
  await select.selectOption({ label: 'Weeping willow' })
  assert(!(await shot()).equals(art))
  await click('Branching')
  const lean = page.getByLabel('Lean value', { exact: true })
  await lean.fill('17')
  await lean.press('Enter')
  await page.waitForTimeout(500)
  await page.reload()
  await page.locator('.layer-name').filter({ hasText: 'Orchard' }).click()
  assert.equal(await select.inputValue(), '4')
  assert.equal(await lean.inputValue(), '17')
  assert.deepEqual(errors, [])
  console.log('Tree type, geometry, projection, undo and restored settings passed')
} finally {
  await browser.close()
}
