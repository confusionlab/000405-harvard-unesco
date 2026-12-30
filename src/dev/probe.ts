// A bare page that paints one built-in scene, for engine checks.
import { PaintEngine } from '../engine/engine.ts'
import { Evaluator } from '../scene/evaluate.ts'
import { kinds } from '../objects/index.ts'
import { settings } from '../fields.ts'
import { newPlace, newSpread, motionSections } from '../scene/model.ts'
import type { Asset, Child } from '../scene/types.ts'
import { engineSections } from '../engine/settings.ts'
import { assetView, engineSettings, frameAsset, paintFrame } from '../editor/frame.ts'

const assets = new Map<string, Asset>()
const add = (id: string, kind: string, p: Record<string, number> = {}) =>
  assets.set(id, { version: 1, id, name: id, category: '', kind, params: { p, mods: {} }, children: [] })
add('sky', 'sky'); add('hills', 'hills'); add('meadow', 'meadow'); add('grass', 'grass'); add('wild', 'wildflowers')
add('cottage', 'cottage'); add('tree', 'grove-tree'); add('fence', 'fence'); add('clouds', 'clouds')
add('poppy', 'flower', { form: 0, radius: 33 })
add('daisy', 'flower', { form: 1, radius: 21, petals: 12, light: 0xfffdf2, base: 0xffefcb, ink: 0xd8820e })
add('corn', 'flower', { form: 3, radius: 13, petals: 9, light: 0xabb9f8, base: 0x415da2, ink: 0x242644 })
add('flock', 'starlings')
const q = new URLSearchParams(location.search)
const cottageX = Number(q.get('x') ?? 380)
const kids: Child[] = [
  newPlace('sky'), newPlace('clouds'), newPlace('hills'), newPlace('meadow'), newPlace('fence'),
  newPlace('cottage', { x: cottageX, y: 410 }), newPlace('tree', { x: 1230, y: 400 }), newPlace('wild'),
  newSpread(['poppy', 'poppy', 'daisy', 'corn'], { x: 0, y: 600 }, { w: 1500, h: 420, count: 120, far: 25, near: 110 }),
  newSpread(['poppy'], { x: Number(q.get('px') ?? 150), y: 420 }, { w: 520, h: 140, count: 90, far: 30, near: 45, clump: 0 }),
  newPlace('grass'),
]
if (q.get('flock')) kids.push(newPlace('flock', { x: 750, y: 330 }))
// Fixed seeds, so two loads of the same address paint the same picture.
kids.forEach((k, i) => (k.seed = 101 + i * 37))
const time = Number(q.get('t') ?? 0)
const ev = new Evaluator(kinds)
// ?kind=sunflower&p=angle:137,count:400 paints one object on its own, framed.
const only = q.get('kind')
if (only) {
  const p = Object.fromEntries((q.get('p') ?? '').split(',').filter(Boolean).map((kv) => [kv.split(':')[0], Number(kv.split(':')[1])]))
  const mods = Object.fromEntries((q.get('m') ?? '').split(',').filter(Boolean).map((kv) => [kv.split(':')[0], kv.split(':')[1] === '1']))
  const a: Asset = { version: 1, id: 'only', name: only, category: '', kind: only, params: { p, mods }, children: [] }
  assets.set('only', a)
  const view = assetView(a, frameAsset(a, assets))
  if (q.get('bg')) view.background = parseInt(q.get('bg')!, 16)
  const engine = new PaintEngine(document.getElementById('c') as HTMLCanvasElement, { preserve: true })
  const t = Number(q.get('t') ?? 0)
  const t0 = performance.now()
  const { frame } = paintFrame(ev, view, assets, t)
  const t1 = performance.now()
  engine.setSettings(engineSettings(null, undefined))
  engine.render(frame, 1500, 1000)
  ;(window as any).probe = { evaluate: t1 - t0, render: performance.now() - t1, marks: engine.marks, error: null }
  document.title = 'ready'
  throw new Error('done')
}
const canvas = document.getElementById('c') as HTMLCanvasElement
const engine = new PaintEngine(canvas, { preserve: true })
const s = settings(engineSections)
if (q.get('react') === '0') s.mods.react = false
engine.setSettings(s)
engine.original = q.get('look') === 'original'
engine.debug = (q.get('debug') ?? '') as never
// ?size=3 paints three pixels to a paper unit; ?crop=x,y,w,h paints only that part.
const size = Number(q.get('size') ?? 1)
const [cx, cy, cw, ch] = (q.get('crop') ?? '').split(',').map(Number)
if (ch) engine.crop = { x: cx, y: cy, w: cw, h: ch }
const motion = settings(motionSections)
const t0 = performance.now()
const { items } = ev.evaluate(kids, assets, { time, duration: 12, loop: true, seed: 2841, width: 1500, height: 1000, tracks: [] })
const t1 = performance.now()
engine.render({ width: 1500, height: 1000, background: 0xf3ead6, items, time, duration: 12, wind: { strength: motion.p.strength, gusts: 5, wave: 270 } }, (ch ? cw : 1500) * size, (ch ? ch : 1000) * size)
const t2 = performance.now()
;(window as any).dbg = { engine, items }
;(window as any).probe = { evaluate: t1 - t0, render: t2 - t1, marks: engine.marks, error: null }
document.title = 'ready'
