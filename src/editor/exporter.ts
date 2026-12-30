// Stills and videos, painted frame by frame exactly as playback paints them,
// then saved by the server into the project's NAS folder.
import { PaintEngine } from '../engine/engine.ts'
import { Evaluator } from '../scene/evaluate.ts'
import type { Scene } from '../scene/types.ts'
import { kinds } from '../objects/index.ts'
import { engineSettings, paintFrame, sceneView } from './frame.ts'
import { library } from './library.ts'

export type VideoFormat = 'mp4' | 'mov' | 'webm'
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)

export function exportSize(scene: Scene, width: number) {
  return { width: even(width), height: even(width / scene.aspect) }
}
function painter(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const engine = new PaintEngine(canvas, { preserve: true })
  const evaluator = new Evaluator(kinds)
  return {
    canvas,
    async frame(scene: Scene, t: number) {
      const { frame } = paintFrame(evaluator, sceneView(scene), library.assetMap(), t)
      engine.setSettings(engineSettings(library.engine?.doc, scene, t))
      engine.render(frame, width, height)
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
      if (!blob) throw new Error('Could not read the painted frame')
      return blob
    },
    dispose: () => engine.dispose(),
  }
}
async function post(url: string, body?: Blob) {
  const r = await fetch(url, { method: 'POST', body, headers: body ? { 'Content-Type': 'image/png' } : undefined })
  const json = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(json.error ?? r.statusText)
  return json
}
export async function exportStill(scene: Scene, width: number, time: number) {
  await library.flush()
  const { width: w, height: h } = exportSize(scene, width)
  const p = painter(w, h)
  try {
    const png = await p.frame(scene, time)
    return (await post(`/api/export/still?scene=${encodeURIComponent(scene.name)}`, png)).path as string
  } finally {
    p.dispose()
  }
}
// Frames at 0, 1/fps, 2/fps… A loop stops one frame before it would repeat its start.
export function frameTimes(scene: Scene) {
  const n = scene.loop ? Math.round(scene.duration * scene.fps) : Math.round(scene.duration * scene.fps) + 1
  return Array.from({ length: n }, (_, i) => i / scene.fps)
}
export async function exportVideo(
  scene: Scene,
  width: number,
  format: VideoFormat,
  progress: (done: number, total: number) => void,
  cancelled: () => boolean,
) {
  await library.flush()
  const { width: w, height: h } = exportSize(scene, width)
  const times = frameTimes(scene)
  const session = await post(`/api/export/video?scene=${encodeURIComponent(scene.name)}&fps=${scene.fps}&format=${format}`)
  const p = painter(w, h)
  try {
    for (let i = 0; i < times.length; i++) {
      if (cancelled()) {
        await post(`/api/export/video/${session.id}/abort`)
        return null
      }
      const png = await p.frame(scene, times[i])
      await post(`/api/export/video/${session.id}/frame`, png)
      progress(i + 1, times.length)
    }
    return (await post(`/api/export/video/${session.id}/finish`)).path as string
  } catch (e) {
    await post(`/api/export/video/${session.id}/abort`).catch(() => {})
    throw e
  } finally {
    p.dispose()
  }
}
