// Walks through the Spec's success criteria in the real editor, as the owner would,
// from any address (run it against the Tailscale name to test from another Mac).
// Every change it makes is undone or removed at the end.
//   EDITOR=http://mac-studio.tail082770.ts.net:63232 node test/browser/criteria.mjs <scratch dir>
import { chromium } from 'playwright'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const ffmpeg = require('ffmpeg-static')
const dir = process.argv[2]
const base = process.env.EDITOR ?? 'http://127.0.0.1:63232'
const status = await fetch(base + '/api/status').then((r) => r.json())
const lib = status.library
const read = (p) => JSON.parse(readFileSync(join(lib, p), 'utf8'))
// Content of every library document, independent of key order and formatting.
const canonical = (v) => (Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])])) : v)
const digest = (file) => createHash('sha256').update(JSON.stringify(canonical(JSON.parse(readFileSync(file, 'utf8'))))).digest('hex')
const hashAll = () => {
  const out = {}
  for (const sub of ['assets', 'scenes']) for (const f of readdirSync(join(lib, sub))) out[sub + '/' + f] = digest(join(lib, sub, f))
  out['engine.json'] = digest(join(lib, 'engine.json'))
  return out
}
const changed = (a, b) => Object.keys({ ...a, ...b }).filter((k) => a[k] !== b[k])
const until = async (check, what, ms = 15000) => {
  const end = Date.now() + ms
  for (;;) {
    try {
      const v = check()
      if (v) return v
    } catch {}
    if (Date.now() > end) throw new Error('Timed out waiting for ' + what)
    await new Promise((r) => setTimeout(r, 150))
  }
}
// Structural similarity of two pictures (1 = the same).
const similarity = (a, b, crop = 'iw:ih:0:0') => {
  const r = spawnSync(ffmpeg, [
    '-hide_banner',
    '-i',
    a,
    '-i',
    b,
    '-lavfi',
    `[0]crop=${crop},format=yuv420p[x];[1]crop=${crop},format=yuv420p[y];[x][y]ssim`,
    '-f',
    'null',
    '-',
  ])
  return Number(String(r.stderr).match(/All:([0-9.]+)/)?.[1])
}
const results = []
const ok = (name, pass, detail = '') => {
  results.push({ name, pass, detail })
  console.log(pass ? 'PASS' : 'FAIL', name, detail)
}

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] })
// The editor, as on one Mac, and live playback pages, as on another.
const editor = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage()
const other = await browser.newContext({ viewport: { width: 900, height: 600 } })
const errors = []
editor.on('pageerror', (e) => errors.push(e.message))
const key = process.platform === 'darwin' ? 'Meta' : 'Control'
async function ready(page) {
  await page.waitForFunction(
    () => Math.max(window.editor?.stats?.frames ?? 0, window.playStats?.frames ?? 0) > 1,
    null,
    { timeout: 60000 },
  )
}
async function still(page, file, t = 1) {
  await page.evaluate((t) => {
    window.editor.clock.pause()
    window.editor.clock.seek(t)
  }, t)
  const f = await page.evaluate(() => window.playStats.frames)
  await page.waitForFunction((f) => window.playStats.frames > f + 3, f)
  await page.locator('canvas').screenshot({ path: file })
}
async function player(id) {
  const p = await other.newPage()
  await p.goto(`${base}/play/${id}`)
  await ready(p)
  return p
}
const card = (name) =>
  editor.locator('.card', { has: editor.locator('.card-name', { hasText: new RegExp(`^${name}$`) }) })

await editor.goto(base + '/')
await ready(editor)
const before = hashAll()

let fieldId = null
try {
  // 1. Build a field from flower objects, keep it in the library and use it in a scene.
  {
    await editor.getByRole('button', { name: 'New', exact: true }).click()
    await editor.getByRole('menuitem', { name: 'Object made of assets' }).click()
    fieldId = await until(() => editor.url().match(/#\/assets\/([^/]+)$/)?.[1], 'the new object to open')
    await editor.getByLabel('Object name').fill('Checked field')
    await editor.getByLabel('Object name').press('Enter')
    await editor.getByRole('button', { name: 'Add a spread' }).click()
    await editor.getByLabel('Add an asset to the mix').selectOption({ label: 'Poppy' })
    await editor.getByLabel('Add an asset to the mix').selectOption({ label: 'Cornflower' })
    const saved = await until(() => {
      const a = read(`assets/${fieldId}.json`)
      return a.name === 'Checked field' && a.children[0]?.mix?.length === 2 && a
    }, 'the field to be saved')
    ok(
      'A field made of flower objects is saved in the library',
      true,
      `library/assets/${fieldId}.json mixes ${saved.children[0].mix.map((m) => m.asset).join(' + ')}`,
    )
    await card('Poppy Meadow').click()
    await until(() => editor.url().endsWith('#/scenes/poppy-meadow'), 'the scene to open')
    await card('Checked field').dblclick()
    const used = await until(
      () => read('scenes/poppy-meadow.json').children.find((c) => c.asset === fieldId),
      'the field to be placed',
    )
    ok('The field is used in a scene', !!used, `child ${used.id} in library/scenes/poppy-meadow.json`)
  }

  // 2. Change a flower: the places it affects show first, then every field updates.
  {
    const meadow = await player('poppy-meadow')
    const flock = await player('flock-and-flowers')
    await still(meadow, `${dir}/poppy-before.png`)
    await still(flock, `${dir}/flock-before.png`)
    const sceneRevs = {
      a: hashAll()['scenes/poppy-meadow.json'],
      b: hashAll()['scenes/flock-and-flowers.json'],
    }
    await card('Poppy').click()
    const notice = await editor
      .locator('.notice, .hint', { hasText: 'Changes here update' })
      .first()
      .textContent()
    const uses = await editor.locator('.uses .use-name').allTextContents()
    ok(
      'Before changing a flower the editor shows every place it affects',
      /update \d+ places/.test(notice ?? '') && uses.includes('Poppy field') && uses.includes('Poppy Meadow'),
      `${notice?.trim()} — ${uses.join(', ')}`,
    )
    const old = read('assets/poppy.json')
    await editor.getByLabel('Petals color').first().fill('#3050e0')
    await until(() => read('assets/poppy.json').params.p.base === 0x3050e0, 'the poppy change to be saved')
    await meadow.waitForTimeout(1500)
    await still(meadow, `${dir}/poppy-after.png`)
    await still(flock, `${dir}/flock-after.png`)
    const s1 = similarity(`${dir}/poppy-before.png`, `${dir}/poppy-after.png`)
    const s2 = similarity(`${dir}/flock-before.png`, `${dir}/flock-after.png`)
    const now = hashAll()
    ok(
      'Changing the poppy repaints every field that uses it, on another Mac, without editing the scenes',
      s1 < 0.995 &&
        s2 < 0.995 &&
        now['scenes/poppy-meadow.json'] === sceneRevs.a &&
        now['scenes/flock-and-flowers.json'] === sceneRevs.b,
      `similarity before/after: Poppy Meadow ${s1}, Flock & Flowers ${s2}; scene files unchanged`,
    )
    await editor.getByRole('button', { name: 'Undo' }).click()
    await until(() => read('assets/poppy.json').params.p.base === old.params.p.base, 'the poppy to be restored')
    await meadow.close()
    await flock.close()
  }

  // 3. Change the engine: every scene changes, no object or scene is edited.
  {
    const scenes = ['poppy-meadow', 'study-golden-angle', 'study-crystals']
    const pages = []
    for (const id of scenes) {
      const p = await player(id)
      await still(p, `${dir}/engine-${id}-before.png`)
      pages.push(p)
    }
    const docs = hashAll()
    const engineBefore = read('engine.json')
    await card('Poppy Meadow').click()
    await until(() => editor.url().endsWith('#/scenes/poppy-meadow'), 'the scene to open')
    await editor.getByRole('tab', { name: 'Painting engine' }).click()
    await editor.getByRole('button', { name: 'Every scene' }).click()
    // Sections past the first two start folded.
    const pigment = editor.getByRole('button', { name: 'Pigment', exact: true })
    if ((await pigment.getAttribute('aria-expanded')) !== 'true') await pigment.click()
    await editor.getByLabel('Warmth value').fill('45')
    await editor.getByLabel('Warmth value').press('Enter')
    await until(() => read('engine.json').settings.p.warmth === 45, 'the engine change to be saved')
    await pages[0].waitForTimeout(1500)
    const sims = []
    for (const [i, id] of scenes.entries()) {
      await still(pages[i], `${dir}/engine-${id}-after.png`)
      sims.push(similarity(`${dir}/engine-${id}-before.png`, `${dir}/engine-${id}-after.png`))
    }
    const files = changed(docs, hashAll())
    ok(
      'Changing the engine changes every scene without editing objects or scenes',
      sims.every((s) => s < 0.995) && files.length === 1 && files[0] === 'engine.json',
      `similarity ${sims.join(', ')}; files changed: ${files.join(', ')}`,
    )
    await editor.getByRole('button', { name: 'Undo' }).click()
    await until(
      () => read('engine.json').settings.p.warmth === engineBefore.settings.p.warmth,
      'the engine to be restored',
    )
    for (const p of pages) await p.close()
  }
} catch (e) {
  ok('The walk-through ran to the end', false, e.message.split('\n')[0])
} finally {
  // 4. Clean up the checked field and confirm the library is as it was.
  {
    if (fieldId) {
      const scene = await fetch(`${base}/api/doc/scenes/poppy-meadow`).then((r) => r.json())
      scene.doc.children = scene.doc.children.filter((c) => c.asset !== fieldId)
      await fetch(`${base}/api/doc/scenes/poppy-meadow`, {
        method: 'PUT',
        headers: { Origin: base, 'Content-Type': 'application/json' },
        body: JSON.stringify({ doc: scene.doc, base: scene.rev }),
      })
      const field = await fetch(`${base}/api/doc/assets/${fieldId}`).then((r) => r.json())
      await fetch(`${base}/api/doc/assets/${fieldId}?base=${field.rev}`, {
        method: 'DELETE',
        headers: { Origin: base },
      })
    }
    await new Promise((r) => setTimeout(r, 800))
    const left = changed(before, hashAll())
    ok('Everything the check changed is back as it was', left.length === 0, left.join(', '))
  }
}
if (errors.length) console.log('page errors:', errors.join('\n'))
await browser.close()
const failed = results.filter((r) => !r.pass)
console.log(
  `${results.length - failed.length} of ${results.length} passed`,
  statSync(lib).isDirectory() ? `(library ${lib})` : '',
)
process.exit(failed.length ? 1 : 0)
