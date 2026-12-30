// Turns a scene, or an object opened on its own, into the marks the engine paints at
// one moment: nested assets are expanded, spreads scattered, overrides and timeline
// values applied. Results are cached so only what changed is painted again.
import { Brush, bounds, hash, random, stride, type Landmark } from '../marks/brush.ts'
import type { Kind } from '../objects/kind.ts'
import { apply, settings, type Override, type Settings } from '../fields.ts'
import { animate, animatePlacement, spreadSections } from './model.ts'
import type { Asset, Child, Placement, SpreadChild, Track } from './types.ts'

export interface Mat {
  a: number
  b: number
  c: number
  d: number
  e: number
  f: number
}
export const identity: Mat = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }
export function placementMatrix(at: Placement): Mat {
  const s = at.scale / 100,
    r = (at.rotation * Math.PI) / 180,
    m = at.mirror ? -1 : 1
  const cos = Math.cos(r),
    sin = Math.sin(r)
  return { a: cos * s * m, b: sin * s * m, c: -sin * s, d: cos * s, e: at.x, f: at.y }
}
// A then B: points go through B first.
export function multiply(A: Mat, B: Mat): Mat {
  return {
    a: A.a * B.a + A.c * B.b,
    b: A.b * B.a + A.d * B.b,
    c: A.a * B.c + A.c * B.d,
    d: A.b * B.c + A.d * B.d,
    e: A.a * B.e + A.c * B.f + A.e,
    f: A.b * B.e + A.d * B.f + A.f,
  }
}
export function invert(M: Mat): Mat {
  const det = M.a * M.d - M.b * M.c || 1e-9
  const a = M.d / det,
    b = -M.b / det,
    c = -M.c / det,
    d = M.a / det
  return { a, b, c, d, e: -(a * M.e + c * M.f), f: -(b * M.e + d * M.f) }
}
export const apply2 = (M: Mat, x: number, y: number): [number, number] => [M.a * x + M.c * y + M.e, M.b * x + M.d * y + M.f]
const isIdentity = (M: Mat) => M.a === 1 && M.b === 0 && M.c === 0 && M.d === 1 && M.e === 0 && M.f === 0

function transformMarks(src: Float32Array, M: Mat, out: Float32Array, at: number) {
  const s = Math.sqrt(Math.abs(M.a * M.d - M.b * M.c))
  out.set(src, at)
  if (isIdentity(M)) return
  for (let o = at; o < at + src.length; o += stride) {
    const x = out[o],
      y = out[o + 1],
      a = out[o + 4]
    out[o] = M.a * x + M.c * y + M.e
    out[o + 1] = M.b * x + M.d * y + M.f
    out[o + 2] *= s
    out[o + 3] *= s
    const cx = Math.cos(a),
      sy = Math.sin(a)
    out[o + 4] = Math.atan2(M.b * cx + M.d * sy, M.a * cx + M.c * sy)
    out[o + 8] *= s
  }
}
const landmarkTo = (M: Mat, l: Landmark): Landmark => {
  const [x, y] = apply2(M, l.x, l.y)
  return { ...l, x, y, r: l.r * Math.sqrt(Math.abs(M.a * M.d - M.b * M.c)) }
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}
export interface DrawItem {
  id: string
  marks: Float32Array
  count: number
  // Changes whenever the marks change, so the engine uploads them again.
  version: number
  matrix: Mat
  opacity: number
  // Painted again every frame. The engine keeps the brushwork around it calm.
  moving: boolean
  bounds: Rect
}
interface Leaf {
  kind: Kind
  settings: Settings
  seed: number
  matrix: Mat
  key: string
  animated: boolean
}
interface Painted {
  marks: Float32Array
  landmarks: Landmark[]
  bounds: Rect
}
export interface Frame {
  time: number
  duration: number
  loop: boolean
  seed: number
  width: number
  height: number
  tracks: Track[]
}
export class Evaluator {
  kinds: Record<string, Kind>
  private painted = new Map<string, Painted & { frame: number; time: number }>()
  // Animated marks are kept for the current moment only.
  private live = new Map<string, Painted & { frame: number; time: number }>()
  private items = new Map<string, { key: string; item: DrawItem }>()
  private spreads = new Map<string, Spot[]>()
  private footprints = new Map<string, number>()
  private frame = 0
  private versions = 0
  missing = new Set<string>()
  constructor(kinds: Record<string, Kind>) {
    this.kinds = kinds
  }
  // Static marks of one kind at one set of settings. Animated kinds are painted per moment.
  private paint(leaf: Leaf, f: Frame, landmarks: Landmark[] = []): Painted {
    const key = leaf.key
    const cached = leaf.animated ? this.live.get(key) : this.painted.get(key)
    if (cached && (!leaf.animated || cached.time === f.time)) {
      cached.frame = this.frame
      return cached
    }
    const local = leaf.kind.frame === 'local'
    const b = new Brush(leaf.seed, leaf.settings, local ? 1000 : f.width, local ? 1000 : f.height, local ? [0, 0] : undefined)
    leaf.kind.paint(b, leaf.settings, { time: f.time, duration: f.duration, loop: f.loop, landmarks })
    const marks = b.buffer.slice(0, b.n * stride)
    const out = { marks, landmarks: b.landmarks, bounds: bounds(marks), frame: this.frame, time: f.time }
    if (leaf.animated) this.live.set(key, out)
    else this.painted.set(key, out)
    return out
  }
  private footprint(asset: Asset, assets: Map<string, Asset>, f: Frame, depth: number): number {
    const key = asset.id + JSON.stringify(asset.params) + (asset.kind === 'group' ? JSON.stringify(asset.children) : '')
    const known = this.footprints.get(key)
    if (known !== undefined) return known
    const leaves: Leaf[] = []
    this.expandAsset(asset, undefined, identity, 1, assets, f, depth + 1, leaves)
    let x0 = Infinity,
      x1 = -Infinity
    for (const leaf of leaves.slice(0, 40)) {
      const p = this.paint({ ...leaf, animated: false }, f)
      const [l] = apply2(leaf.matrix, p.bounds.x, 0),
        [r] = apply2(leaf.matrix, p.bounds.x + p.bounds.w, 0)
      x0 = Math.min(x0, l, r)
      x1 = Math.max(x1, l, r)
    }
    const radius = Number.isFinite(x0) ? Math.max(1, (x1 - x0) / 2) : 10
    this.footprints.set(key, radius)
    return radius
  }
  private expandAsset(
    asset: Asset,
    over: Override | undefined,
    M: Mat,
    seed: number,
    assets: Map<string, Asset>,
    f: Frame,
    depth: number,
    out: Leaf[],
    tracks?: { target: string },
  ) {
    if (depth > 8) return
    if (asset.kind === 'group') {
      asset.children.forEach((c, i) => {
        if (!c.hidden) this.expand(c, M, (seed * 31 + i * 7919 + c.seed) | 0, assets, f, depth + 1, out)
      })
      return
    }
    const kind = this.kinds[asset.kind]
    if (!kind) {
      this.missing.add('kind:' + asset.kind)
      return
    }
    let s = apply(kind.sections, settings(kind.sections, asset.params), over)
    if (tracks) s = animate(s, kind.sections, f.tracks, tracks.target, 'p:', f.time)
    const animated = !!kind.animated?.(s)
    const scene = kind.frame === 'scene' ? `${f.width}x${f.height}` : ''
    out.push({ kind, settings: s, seed, matrix: M, animated, key: kind.id + scene + '#' + seed + JSON.stringify(s) })
  }
  private expand(c: Child, M: Mat, seed: number, assets: Map<string, Asset>, f: Frame, depth: number, out: Leaf[], top = false) {
    const target = top ? { target: c.id } : undefined
    if (c.type === 'place') {
      const asset = assets.get(c.asset)
      if (!asset) {
        this.missing.add(c.asset)
        return
      }
      this.expandAsset(asset, c.over, M, seed, assets, f, depth, out, target)
      return
    }
    const spots = this.spread(c, assets, f, depth, top)
    for (const s of spots) {
      const asset = assets.get(s.asset)
      if (!asset) continue
      const L = multiply(M, placementMatrix({ x: s.x, y: s.y, scale: s.scale * 100, rotation: s.turn, opacity: 100, mirror: 0 }))
      this.expandAsset(asset, s.over, L, (seed * 131 + s.i * 7) | 0, assets, f, depth, out)
    }
  }
  // Spread a mix of assets over an area, far edge small, near edge large, then
  // push crowded neighbours apart in insertion order so adding more keeps the rest.
  private spread(c: SpreadChild, assets: Map<string, Asset>, f: Frame, depth: number, top: boolean): Spot[] {
    let p = settings(spreadSections, { p: c.p })
    if (top) p = animate(p, spreadSections, f.tracks, c.id, 'spread:', f.time)
    const mix = c.mix.filter((m) => assets.has(m.asset) && m.weight > 0)
    const prints = mix.map((m) => this.footprint(assets.get(m.asset)!, assets, f, depth))
    const key = JSON.stringify([p.p, c.seed, mix, prints, mix.map((m) => assets.get(m.asset)!.id)])
    const known = this.spreads.get(c.id + key)
    if (known) return known
    const { w, h, count, spacing, far, near, bunch, vary, clump, turn } = p.p
    const total = mix.reduce((s, m) => s + m.weight, 0)
    const spots: Spot[] = []
    if (!total) return spots
    const phase = (c.seed % 997) * 0.37
    for (let i = 0; i < count; i++) {
      const r = random(hash('spread', c.seed * 7919 + i))
      let x = 0,
        y = 0,
        t = 0
      for (let tries = 0; tries < 10; tries++) {
        t = Math.pow(r(), 0.55 + (bunch / 100) * 1.3)
        x = r() * w
        y = t * h
        const n =
          0.5 +
          0.5 * Math.sin(x * 0.0093 + phase) * Math.cos(y * 0.021 - phase * 1.7) * Math.sin(x * 0.0041 + y * 0.013 + phase * 0.3)
        if (r() < 1 - (clump / 100) * (1 - n) * 1.6) break
      }
      let pick = r() * total,
        m = 0
      while (m < mix.length - 1 && pick >= mix[m].weight) pick -= mix[m++].weight
      const size = ((far + (near - far) * t) / 100) * (1 + (r() * 2 - 1) * (vary / 100))
      spots.push({ i, x, y, scale: Math.max(0.02, size), turn: (r() * 2 - 1) * turn, asset: mix[m].asset, over: mix[m].over, r: prints[m] })
    }
    for (let i = 1; i < spots.length; i++) {
      const s = spots[i]
      for (let n = 0; n < 3; n++)
        for (let j = 0; j < i; j++) {
          const o = spots[j],
            dx = s.x - o.x,
            dy = (s.y - o.y) * 2.2,
            d = Math.hypot(dx, dy)
          const space = (s.r * s.scale + o.r * o.scale) * (spacing / 100) * 0.5
          if (d < space) s.x += (dx < 0 ? -1 : 1) * (space - d) * 0.8
        }
    }
    spots.sort((a, b) => a.y - b.y || a.i - b.i)
    if (this.spreads.size > 200) this.spreads.clear()
    this.spreads.set(c.id + key, spots)
    return spots
  }
  // Everything visible at one moment, back to front.
  // root places the whole list on the paper (an asset opened on its own is framed by it).
  evaluate(list: Child[], assets: Map<string, Asset>, f: Frame, root: Mat = identity) {
    this.frame++
    this.missing.clear()
    const groups: { child: Child; matrix: Mat; opacity: number; leaves: Leaf[]; travels: boolean }[] = []
    const landmarks: Landmark[] = []
    list.forEach((c, i) => {
      if (c.hidden) return
      const at = animatePlacement(c.at, f.tracks, c.id, f.time)
      const leaves: Leaf[] = []
      this.expand(c, identity, (f.seed * 977 + c.seed * 31 + i) | 0, assets, f, 0, leaves, true)
      const matrix = multiply(root, placementMatrix(at))
      // Something moved by keyframes is a moving thing too: the brushwork around it stays calm.
      const travels = f.tracks.some((t) => t.target === c.id && t.key.startsWith('at:') && t.keys.length > 1)
      groups.push({ child: c, matrix, opacity: Math.max(0, Math.min(1, at.opacity / 100)), leaves, travels })
      for (const leaf of leaves)
        if (!leaf.animated && !leaf.kind.listens) {
          const M = multiply(matrix, leaf.matrix)
          for (const l of this.paint(leaf, f).landmarks) landmarks.push(landmarkTo(M, l))
        }
    })
    const items: DrawItem[] = []
    for (const g of groups) {
      const parts: Float32Array[] = []
      const keys: string[] = []
      let moving = g.travels
      for (const leaf of g.leaves) {
        let painted: Painted
        if (leaf.animated || leaf.kind.listens) {
          const back = invert(multiply(g.matrix, leaf.matrix))
          const local = leaf.kind.listens ? landmarks.filter((l) => leaf.kind.listens!.includes(l.tag)).map((l) => landmarkTo(back, l)) : []
          painted = this.paint({ ...leaf, key: leaf.key + (local.length ? JSON.stringify(local.map((l) => [l.x | 0, l.y | 0, l.color])) : '') }, f, local)
          moving ||= leaf.animated
        } else painted = this.paint(leaf, f)
        parts.push(painted.marks)
        keys.push(leaf.key + (leaf.animated ? '@' + f.time : '') + JSON.stringify(leaf.matrix))
      }
      const key = keys.join('|')
      const cached = this.items.get(g.child.id)
      let item: DrawItem
      if (cached && cached.key === key) item = { ...cached.item, matrix: g.matrix, opacity: g.opacity, moving }
      else {
        const size = parts.reduce((s, m) => s + m.length, 0)
        const marks = new Float32Array(size)
        let at = 0
        g.leaves.forEach((leaf, i) => {
          transformMarks(parts[i], leaf.matrix, marks, at)
          at += parts[i].length
        })
        item = {
          id: g.child.id,
          marks,
          count: size / stride,
          version: ++this.versions,
          matrix: g.matrix,
          opacity: g.opacity,
          moving,
          bounds: bounds(marks),
        }
        this.items.set(g.child.id, { key, item })
      }
      items.push(item)
    }
    // Forget marks nobody asked for in a while.
    if (this.painted.size > 600)
      for (const [k, v] of this.painted) if (this.frame - v.frame > 90) this.painted.delete(k)
    for (const [k, v] of this.live) if (this.frame - v.frame > 2) this.live.delete(k)
    return { items, landmarks }
  }
}
interface Spot {
  i: number
  x: number
  y: number
  scale: number
  turn: number
  asset: string
  over: Override
  r: number
}
