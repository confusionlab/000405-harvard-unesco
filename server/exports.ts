// Exported stills and videos go to the project's folder on the NAS, never into the code base.
// If the NAS is not mounted nothing is saved anywhere else.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, rename, stat, unlink, writeFile, access } from 'node:fs/promises'
import { join } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const ffmpegPath: string = require('ffmpeg-static')

export const PROJECT = process.env.EDITOR_NAS_PROJECT ?? '/Volumes/Library/Projects/000405-harvard-unesco'
const VOLUME = process.env.EDITOR_NAS_VOLUME ?? '/Volumes/Library'
export const EXPORTS = join(PROJECT, 'Main', 'Exports')

export class Unavailable extends Error {}

async function nasReady() {
  try {
    const [volume, parent, project] = await Promise.all([stat(VOLUME), stat(join(VOLUME, '..')), stat(PROJECT)])
    if (volume.dev === parent.dev || !project.isDirectory()) throw new Error()
  } catch {
    throw new Unavailable('The NAS project folder is not mounted, so nothing was saved. Mount the Library share and try again.')
  }
}
const clean = (name: string) =>
  name
    .replace(/[^\p{L}\p{N} ,'&()_-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'Untitled'
function stamp(d = new Date()) {
  const z = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}.${z(d.getMinutes())}.${z(d.getSeconds())}`
}
async function exists(path: string) {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}
async function destination(scene: string, ext: string) {
  await nasReady()
  const folder = join(EXPORTS, clean(scene))
  await mkdir(folder, { recursive: true })
  const base = `${clean(scene)} ${stamp()}`
  for (let i = 1; i < 100; i++) {
    const path = join(folder, base + (i > 1 ? ` ${i}` : '') + '.' + ext)
    if (!(await exists(path))) return path
  }
  throw new Error('Could not find a free file name')
}
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const isPng = (b: Buffer) => b.length > 8 && b.subarray(0, 8).equals(PNG)

export async function saveStill(scene: string, png: Buffer) {
  if (!isPng(png)) throw new Error('Expected a PNG image')
  const path = await destination(scene, 'png')
  await writeFile(path, png, { flag: 'wx' })
  return path
}

export const formats = {
  mp4: {
    ext: 'mp4',
    args: ['-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'],
  },
  mov: {
    ext: 'mov',
    args: ['-c:v', 'prores_ks', '-profile:v', '4', '-pix_fmt', 'yuva444p10le', '-vendor', 'apl0'],
  },
  webm: { ext: 'webm', args: ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '18', '-row-mt', '1'] },
} as const
export type Format = keyof typeof formats

interface Session {
  process: ChildProcessWithoutNullStreams
  partial: string
  final: string
  frames: number
  done: Promise<number>
  log: string
  timer: ReturnType<typeof setTimeout>
}
const sessions = new Map<string, Session>()

function expire(id: string) {
  const s = sessions.get(id)
  if (!s) return
  clearTimeout(s.timer)
  s.timer = setTimeout(() => abortVideo(id), 10 * 60 * 1000)
}
export async function startVideo(scene: string, fps: number, format: Format) {
  const f = formats[format]
  if (!f) throw new Error('Unknown video format')
  const final = await destination(scene, f.ext)
  const partial = final.replace(/([^/]+)$/, '.$1.partial')
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-c:v', 'png']
  args.push('-framerate', String(fps), '-i', '-', ...f.args, '-r', String(fps), '-f', f.ext === 'mp4' ? 'mp4' : f.ext === 'mov' ? 'mov' : 'webm', partial)
  const child = spawn(ffmpegPath, args)
  const id = randomBytes(9).toString('hex')
  const session: Session = {
    process: child,
    partial,
    final,
    frames: 0,
    log: '',
    timer: setTimeout(() => {}, 0),
    done: new Promise((resolve) => child.on('close', (code) => resolve(code ?? 1))),
  }
  child.stderr.on('data', (d) => (session.log = (session.log + d).slice(-4000)))
  child.stdin.on('error', () => {})
  sessions.set(id, session)
  expire(id)
  return { id, path: final }
}
export async function addFrame(id: string, png: Buffer) {
  const s = sessions.get(id)
  if (!s) throw new Error('This export is no longer running')
  if (!isPng(png)) throw new Error('Expected a PNG frame')
  expire(id)
  if (!s.process.stdin.write(png)) await new Promise((r) => s.process.stdin.once('drain', r))
  s.frames++
  return s.frames
}
export async function finishVideo(id: string) {
  const s = sessions.get(id)
  if (!s) throw new Error('This export is no longer running')
  sessions.delete(id)
  clearTimeout(s.timer)
  s.process.stdin.end()
  const code = await s.done
  if (code !== 0 || !s.frames) {
    await unlink(s.partial).catch(() => {})
    throw new Error('The video could not be encoded. ' + s.log.trim())
  }
  if (await exists(s.final)) throw new Error('A file with this name appeared meanwhile')
  await rename(s.partial, s.final)
  return { path: s.final, frames: s.frames }
}
export async function abortVideo(id: string) {
  const s = sessions.get(id)
  if (!s) return
  sessions.delete(id)
  clearTimeout(s.timer)
  s.process.kill('SIGKILL')
  await s.done
  await unlink(s.partial).catch(() => {})
}
