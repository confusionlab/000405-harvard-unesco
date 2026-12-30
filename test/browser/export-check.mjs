// Exports through the real dialog and checks the files on the NAS:
//   an MP4 and a still of a scene with keyframes, compared with live playback,
//   and MOV, WebM and PNG of a short scene with no background (transparency).
//   node test/browser/export-check.mjs <scratch dir>
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const ffmpeg = require('ffmpeg-static')
const dir = process.argv[2]
const base = process.env.EDITOR ?? 'http://127.0.0.1:63232'
const api = (path, init = {}) => fetch(base + path, { ...init, headers: { Origin: base, 'Content-Type': 'application/json', ...(init.headers ?? {}) } }).then((r) => r.json())

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] })
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))

async function open(id) {
  await page.goto(`${base}/#/scenes/${id}`)
  await page.waitForFunction(() => window.editor?.stats?.frames > 1, null, { timeout: 60000 })
}
async function exportFrom(kind, width, format, time = 0) {
  await page.evaluate((t) => {
    window.editor.clock.pause()
    window.editor.clock.seek(t)
  }, time)
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Export' })
  await dialog.getByRole('button', { name: kind === 'still' ? 'Still' : 'Video', exact: true }).click()
  await dialog.getByLabel('Size').selectOption(String(width))
  if (format) await dialog.getByLabel('Format').selectOption(format)
  await dialog.locator('.dialog-actions .primary').click()
  await dialog.locator('.done, .warn').first().waitFor({ timeout: 15 * 60 * 1000 })
  const text = (await dialog.locator('.done, .warn').first().textContent()) ?? ''
  await dialog.getByRole('button', { name: 'Close' }).click()
  if (!text.startsWith('Saved ')) throw new Error(text)
  return text.slice(6)
}
const info = (file) => {
  try {
    execFileSync(ffmpeg, ['-hide_banner', '-i', file], { stdio: 'pipe' })
  } catch (e) {
    return String(e.stderr).split('\n').filter((l) => /Duration|Stream/.test(l)).map((l) => l.trim()).join(' | ')
  }
}
const countFrames = (file, decoder = []) => {
  const out = execFileSync(ffmpeg, ['-hide_banner', '-nostats', '-progress', 'pipe:1', ...decoder, '-i', file, '-map', '0:v', '-f', 'null', '-'], { stdio: ['ignore', 'pipe', 'pipe'] }).toString()
  return Number([...out.matchAll(/frame=(\d+)/g)].pop()?.[1])
}
// Share of fully transparent pixels in the first frame.
const clear = (file, decoder = []) => {
  const raw = execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', ...decoder, '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 30 })
  let n = 0
  for (let i = 3; i < raw.length; i += 4) if (raw[i] < 8) n++
  return n / (raw.length / 4)
}
// 1. A scene with keyframes: MP4 and a still at 6 s.
await open('study-golden-angle')
const mp4 = await exportFrom('video', 1280, 'mp4')
console.log('MP4', mp4, '\n  ', info(mp4), '\n   frames', countFrames(mp4))
const still = await exportFrom('still', 1280, null, 6)
console.log('Still', still, '\n  ', info(still))

// Playback at 0 s and 6 s, and the same moments taken from the exported video.
const play = await browser.newPage({ viewport: { width: 1200, height: 800 } })
await play.goto(`${base}/play/study-golden-angle`)
await play.waitForFunction(() => window.playStats?.frames > 2)
for (const t of [0, 6]) {
  await play.evaluate((t) => {
    window.editor.clock.pause()
    window.editor.clock.seek(t)
  }, t)
  const f = await play.evaluate(() => window.playStats.frames)
  await play.waitForFunction((f) => window.playStats.frames > f + 3, f)
  await play.locator('canvas').screenshot({ path: `${dir}/play-${t}.png` })
  execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', mp4, '-vf', `select=eq(n\\,${t * 30})`, '-frames:v', '1', `${dir}/video-${t}.png`])
}
await play.close()

// 2. No background: MOV, WebM and a still keep transparency.
const source = await api('/api/doc/scenes/flock-and-flowers')
const check = { ...source.doc, id: 'export-check', name: 'Export check', duration: 2, loop: true, background: null }
const made = await api('/api/doc/scenes/export-check', { method: 'PUT', body: JSON.stringify({ doc: check, base: null }) })
try {
  await open('export-check')
  const mov = await exportFrom('video', 1280, 'mov')
  console.log('MOV', mov, '\n  ', info(mov), '\n   frames', countFrames(mov), 'transparent share', clear(mov).toFixed(3))
  const webm = await exportFrom('video', 1280, 'webm')
  const vp9 = ['-c:v', 'libvpx-vp9']
  console.log('WebM', webm, '\n  ', info(webm), '\n   frames', countFrames(webm, vp9), 'transparent share', clear(webm, vp9).toFixed(3))
  const png = await exportFrom('still', 1280, null, 1)
  console.log('PNG', png, '\n  ', info(png), '\n   transparent share', clear(png).toFixed(3))
} finally {
  await fetch(`${base}/api/doc/scenes/export-check?base=${made.rev}`, { method: 'DELETE', headers: { Origin: base } })
}
if (errors.length) console.log('page errors:', errors.join('\n'))
await browser.close()
