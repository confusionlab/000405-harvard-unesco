// Four engine checks on the probe scene.
// 1. Moves the cottage with the engine's reaction on and off and measures how
//    much paint changes outside the cottage itself.
// 2. Paints two frames 1/30 s apart with the flock flying and measures how much
//    the still parts of the picture change.
// 3. Shows the original, before painting: the engine's settings must not touch it.
// 4. Paints one part of the scene at three times the size, as zooming in does, and
//    compares it with the same part of the whole scene painted at that size.
// Usage: node test/browser/engine-check.mjs <out dir>
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
const base = process.env.EDITOR ?? 'http://127.0.0.1:63232'
const out = process.argv[2]
mkdirSync(out, { recursive: true })
const ffmpeg = createRequire(import.meta.url)('ffmpeg-static')
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] })
const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } })
const W = 1500, H = 1000
async function shot(name, q) {
  await page.goto(`${base}/probe.html?${q}`)
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 60000 })
  const file = join(out, name + '.png')
  await page.locator('canvas').screenshot({ path: file })
  return execFileSync(ffmpeg, ['-v', 'error', '-i', file, '-vf', `scale=${W}:${H}`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 26 })
}
const d = (a, b, i) => Math.abs(a[i] - b[i])
const offA = await shot('off-380', 'react=0&x=380'), offB = await shot('off-620', 'react=0&x=620')
const onA = await shot('on-380', 'x=380'), onB = await shot('on-620', 'x=620'), again = await shot('on-380-again', 'x=380')
let noise = 0
for (let i = 0; i < W * H; i++) noise += d(onA, again, i) > 12
// Pixels the cottage itself covers in either place: everything that changes with the reaction off.
const covered = new Uint8Array(W * H)
for (let i = 0; i < W * H; i++) if (d(offA, offB, i) > 12) covered[i] = 1
// Grow that footprint a little so its soft edge does not count.
const grown = covered.slice()
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (covered[y * W + x])
  for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < H && xx >= 0 && xx < W) grown[yy * W + xx] = 1 }
let outside = 0, changed = 0, near = 0, nearChanged = 0
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = y * W + x
  if (grown[i]) continue
  outside++
  const c = d(onA, onB, i) > 12
  changed += c
  // Within 160 px of either cottage spot.
  if (y > 250 && y < 700 && x > 220 && x < 780) { near++; nearChanged += c }
}
const pct = (a, b) => ((100 * a) / b).toFixed(2) + '%'
console.log('repaint noise (same scene twice):', pct(noise, W * H))
console.log('cottage footprint (reaction off):', pct(covered.reduce((s, v) => s + v, 0), W * H))
console.log('paint changed outside the cottage, reaction on:', pct(changed, outside))
console.log('  of that, around the two spots:', pct(nearChanged, near))

// Calm strokes: still parts (sky, hills, house) between two frames 1/30 s apart.
const f0 = await shot('flock-t3', 'flock=1&t=3'), f1 = await shot('flock-t3b', 'flock=1&t=' + (3 + 1 / 30))
const region = (x0, y0, x1, y1) => {
  let sum = 0, n = 0, big = 0
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const v = d(f0, f1, y * W + x); sum += v; big += v > 12; n++ }
  return `mean ${(sum / n).toFixed(2)}/255, ${pct(big, n)} of pixels changed`
}
console.log('still sky, top left (0-500, 0-200):', region(0, 0, 500, 200))
console.log('still house and hills (230-520, 240-420):', region(230, 240, 520, 420))
console.log('whole picture, flock and wind included:', region(0, 0, W, H))

const flat = await shot('original-380', 'look=original&x=380'), flatOff = await shot('original-380-off', 'look=original&react=0&x=380')
const flatB = await shot('original-620', 'look=original&x=620')
let touched = 0, stray = 0
for (let i = 0; i < W * H; i++) {
  touched += d(flat, flatOff, i) > 0
  if (!grown[i]) stray += d(flat, flatB, i) > 0
}
console.log('original changed by the engine settings:', pct(touched, W * H))
console.log('original changed outside the moved cottage:', pct(stray, outside))

const crop = [420, 260, 500, 320], size = 3
const pixels = async (q, [x, y, w, h]) => {
  await page.goto(`${base}/probe.html?size=${size}&${q}`)
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 60000 })
  const url = await page.evaluate(([x, y, w, h]) => {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h })
    c.getContext('2d').drawImage(document.querySelector('canvas'), -x, -y)
    return c.toDataURL('image/png')
  }, [x, y, w, h])
  const file = join(out, `zoom-${q.includes('crop') ? 'part' : 'whole'}${q.includes('original') ? '-original' : ''}.png`)
  writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'))
  return execFileSync(ffmpeg, ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 28 })
}
for (const look of ['painted', 'original']) {
  const all = await pixels(`look=${look}`, crop.map((v) => v * size))
  const part = await pixels(`look=${look}&crop=${crop}`, [0, 0, crop[2] * size, crop[3] * size])
  let off = 0
  for (let i = 0; i < all.length; i++) off += d(all, part, i) > 12
  console.log(`zoomed in, ${look}: differs from the same part of the whole:`, pct(off, all.length))
}
await browser.close()
