// The bridge between documents and the painting engine. Scenes and objects give
// marks; the engine paints them. Neither knows about the other, only this file does.
import { apply, settings, type Settings } from '../fields.ts'
import { engineSections } from '../engine/settings.ts'
import type { PaintFrame } from '../engine/engine.ts'
import { apply2, Evaluator, identity, type DrawItem, type Mat } from '../scene/evaluate.ts'
import { animate, motionSections, placement } from '../scene/model.ts'
import type { Asset, Child, EngineDoc, Scene, Track } from '../scene/types.ts'
import { kinds } from '../objects/index.ts'

export interface View {
  type: 'scenes' | 'assets'
  id: string
  children: Child[]
  root: Mat
  width: number
  height: number
  background: number | null
  duration: number
  loop: boolean
  seed: number
  tracks: Track[]
  scene?: Scene
  asset?: Asset
}
export const assetPaper = { width: 1500, height: 1000, background: 0xefe6d2 }
// An object opened on its own is shown through a stand-in child with this id.
export const selfId = '__self'

export function sceneView(scene: Scene): View {
  return {
    type: 'scenes',
    id: scene.id,
    children: scene.children,
    root: identity,
    width: Math.round(1000 * scene.aspect),
    height: 1000,
    background: scene.background,
    duration: scene.duration,
    loop: scene.loop,
    seed: scene.seed,
    tracks: scene.tracks,
    scene,
  }
}
export function assetView(asset: Asset, root: Mat = identity): View {
  const children: Child[] =
    asset.kind === 'group'
      ? asset.children
      : [{ id: selfId, type: 'place', asset: asset.id, seed: 1, at: placement(), over: {} }]
  return {
    type: 'assets',
    id: asset.id,
    children,
    root,
    ...assetPaper,
    duration: 12,
    loop: true,
    seed: 1,
    tracks: [],
    asset,
  }
}
export function engineSettings(engine: EngineDoc | null | undefined, scene: Scene | undefined, time = 0): Settings {
  const base = settings(engineSections, engine?.settings)
  if (!scene) return base
  const own = apply(engineSections, base, scene.engine)
  return animate(own, engineSections, scene.tracks, 'engine', 'p:', time)
}
export function wind(scene: Scene | undefined, time: number) {
  let m = settings(motionSections, scene?.motion)
  if (scene) m = animate(m, motionSections, scene.tracks, 'scene', 'motion:', time)
  return m.mods.wind ? { strength: m.p.strength, gusts: m.p.gusts, wave: m.p.wave } : undefined
}
export function evaluateView(ev: Evaluator, view: View, assets: Map<string, Asset>, time: number) {
  return ev.evaluate(
    view.children,
    assets,
    { time, duration: view.duration, loop: view.loop, seed: view.seed, width: view.width, height: view.height, tracks: view.tracks },
    view.root,
  )
}
export function paintFrame(ev: Evaluator, view: View, assets: Map<string, Asset>, time: number) {
  const { items, landmarks } = evaluateView(ev, view, assets, time)
  const frame: PaintFrame = {
    width: view.width,
    height: view.height,
    background: view.background,
    items,
    time,
    duration: view.duration,
    wind: wind(view.scene, time),
  }
  return { frame, items, landmarks }
}
// Where an item sits on the paper.
export function itemRect(item: DrawItem) {
  const b = item.bounds
  if (!b.w && !b.h) return null
  const pts = [apply2(item.matrix, b.x, b.y), apply2(item.matrix, b.x + b.w, b.y), apply2(item.matrix, b.x, b.y + b.h), apply2(item.matrix, b.x + b.w, b.y + b.h)]
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1])
  const x = Math.min(...xs),
    y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}
// Frame an object opened on its own so all of it shows on the paper.
export function frameAsset(asset: Asset, assets: Map<string, Asset>): Mat {
  const ev = new Evaluator(kinds)
  const view = assetView(asset)
  const { items } = evaluateView(ev, view, assets, 0)
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity
  for (const item of items) {
    const r = itemRect(item)
    if (!r) continue
    x0 = Math.min(x0, r.x)
    y0 = Math.min(y0, r.y)
    x1 = Math.max(x1, r.x + r.w)
    y1 = Math.max(y1, r.y + r.h)
  }
  if (!Number.isFinite(x0)) return { ...identity, e: assetPaper.width / 2, f: assetPaper.height * 0.6 }
  const w = x1 - x0,
    h = y1 - y0
  // Things painted over the whole scene (sky, meadow) are shown as they are.
  const scene = asset.kind !== 'group' && kinds[asset.kind]?.frame === 'scene'
  if (scene) return identity
  const s = Math.min(3, (assetPaper.width * 0.78) / Math.max(w, 1), (assetPaper.height * 0.78) / Math.max(h, 1))
  return { a: s, b: 0, c: 0, d: s, e: assetPaper.width / 2 - (x0 + w / 2) * s, f: assetPaper.height / 2 - (y0 + h / 2) * s }
}
