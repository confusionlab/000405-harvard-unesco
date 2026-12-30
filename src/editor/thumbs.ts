// Small paintings for the library, made one at a time when the editor is idle.
import { useEffect, useSyncExternalStore } from 'react'
import { PaintEngine } from '../engine/engine.ts'
import { Evaluator } from '../scene/evaluate.ts'
import { references } from '../scene/model.ts'
import type { Asset, Scene } from '../scene/types.ts'
import { kinds } from '../objects/index.ts'
import { assetView, engineSettings, frameAsset, paintFrame, sceneView } from './frame.ts'
import { library } from './library.ts'

const W = 300,
  H = 200
let engine: PaintEngine | null = null
let canvas: HTMLCanvasElement | null = null
const evaluator = new Evaluator(kinds)
const done = new Map<string, { key: string; url: string }>()
const queue = new Map<string, () => void>()
const listeners = new Set<() => void>()
let version = 0
let busy = false

function hashText(text: string) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}
// Everything a painting depends on: itself, the assets inside it and the engine.
function keyOf(doc: Asset | Scene) {
  const assets = library.assetMap()
  const seen = new Set<string>()
  const parts: string[] = [JSON.stringify(doc), JSON.stringify(library.engine?.doc ?? null)]
  const visit = (children: Asset['children']) => {
    for (const c of children)
      for (const id of references(c)) {
        if (seen.has(id)) continue
        seen.add(id)
        const a = assets.get(id)
        if (!a) continue
        parts.push(JSON.stringify(a))
        visit(a.children)
      }
  }
  if ('kind' in doc) parts.push(JSON.stringify(assets.get(doc.id) ?? null))
  visit(doc.children)
  return hashText(parts.join('|'))
}
function pump() {
  if (busy || !queue.size) return
  busy = true
  const run = () => {
    const [id, job] = queue.entries().next().value!
    queue.delete(id)
    try {
      job()
    } catch (e) {
      console.warn('Thumbnail failed', id, e)
    }
    busy = false
    version++
    for (const f of listeners) f()
    pump()
  }
  if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 600 })
  else setTimeout(run, 30)
}
function paint(id: string, doc: Asset | Scene, key: string) {
  if (!canvas) {
    canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    engine = new PaintEngine(canvas, { preserve: true })
  }
  const assets = library.assetMap()
  const view = 'kind' in doc ? assetView(doc, frameAsset(doc, assets)) : sceneView(doc)
  const { frame } = paintFrame(evaluator, view, assets, 0)
  engine!.setSettings(engineSettings(library.engine?.doc, 'kind' in doc ? undefined : doc, 0))
  const h = Math.round((W * view.height) / view.width)
  canvas.height = Math.min(H * 2, h)
  engine!.render(frame, W, canvas.height)
  done.set(id, { key, url: canvas.toDataURL('image/webp', 0.85) })
}
export function useThumb(type: 'assets' | 'scenes', doc: Asset | Scene | undefined) {
  useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => {
        listeners.delete(f)
      }
    },
    () => version,
  )
  const id = type + '/' + (doc?.id ?? '')
  const key = doc ? keyOf(doc) : ''
  const have = done.get(id)
  useEffect(() => {
    if (!doc || have?.key === key) return
    const timer = setTimeout(() => {
      queue.set(id, () => paint(id, doc, key))
      pump()
    }, 250)
    return () => clearTimeout(timer)
  }, [id, key, doc, have?.key])
  return have?.url
}
