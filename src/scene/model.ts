// How scenes and objects are put together: placements, spreads, overrides,
// timeline tracks and where each asset is used.
import { apply, choice, group, num, pct, settings, type Field, type Override, type Section, type Settings } from '../fields.ts'
import type { Asset, Child, Key, Placement, Scene, Track } from './types.ts'

export const placementSection = group('Placement', [
  num('x', 'X', 0, -500, 2500, '', 1, -6000, 6000),
  num('y', 'Y', 0, -300, 1300, '', 1, -6000, 6000),
  num('scale', 'Scale', 100, 5, 400, '%', 1, 1, 3000),
  num('rotation', 'Rotation', 0, -180, 180, '°', 1, -3600, 3600),
  num('opacity', 'Opacity', 100, 0, 100, '%'),
  choice('mirror', 'Mirror', ['Off', 'On']),
])
export const spreadSections: Section[] = [
  group('Area', [num('w', 'Width', 1500, 20, 4000, '', 1, 1, 20000), num('h', 'Depth', 400, 0, 2000, '', 1, 0, 20000)]),
  group('Amount', [num('count', 'Count', 60, 0, 400, '', 1, 0, 3000), pct('spacing', 'Spacing', 80, 200)]),
  group('Perspective', [pct('far', 'Far size', 30, 200), pct('near', 'Near size', 110, 300), pct('bunch', 'Bunching', 40)]),
  group('Variety', [pct('vary', 'Size variation', 20), pct('clump', 'Clumping', 40), num('turn', 'Turn', 0, 0, 60, '°')]),
]
export const motionSections: Section[] = [
  group(
    'Wind',
    [pct('strength', 'Strength', 48, 160), num('gusts', 'Gusts per loop', 5, 1, 24), num('wave', 'Wavelength', 270, 40, 800)],
    'wind',
  ),
]
export const aspects: Record<string, number> = {
  'Landscape 3:2': 1.5,
  'Classic 4:3': 4 / 3,
  'Wide 16:9': 16 / 9,
  'Square 1:1': 1,
  'Portrait 4:5': 0.8,
  'Tall 9:16': 9 / 16,
}

export const placement = (at: Partial<Placement> = {}): Placement => ({
  x: 0,
  y: 0,
  scale: 100,
  rotation: 0,
  opacity: 100,
  mirror: 0,
  ...at,
})
let counter = 0
export function newId(prefix = '') {
  counter = (counter + 1) % 1296
  return (
    prefix +
    Date.now().toString(36).slice(-5) +
    counter.toString(36).padStart(2, '0') +
    Math.floor(Math.random() * 46656)
      .toString(36)
      .padStart(3, '0')
  )
}
export function slug(name: string) {
  return (
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'untitled'
  )
}
export function uniqueId(name: string, taken: (id: string) => boolean) {
  const base = slug(name)
  if (!taken(base)) return base
  for (let i = 2; ; i++) if (!taken(base + '-' + i)) return base + '-' + i
}

// ---------- Timeline ----------
const smooth = (u: number) => u * u * (3 - 2 * u)
export function sample(keys: Key[], t: number): number {
  if (!keys.length) return NaN
  if (t <= keys[0].t) return keys[0].v
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i],
      b = keys[i + 1]
    if (t < b.t) {
      if (a.ease === 'hold' || b.t <= a.t) return a.v
      const u = (t - a.t) / (b.t - a.t)
      return a.v + (b.v - a.v) * (a.ease === 'linear' ? u : smooth(u))
    }
  }
  return keys[keys.length - 1].v
}
export function sampleColor(keys: Key[], t: number): number {
  if (!keys.length) return NaN
  if (t <= keys[0].t) return keys[0].v
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i],
      b = keys[i + 1]
    if (t < b.t) {
      if (a.ease === 'hold') return a.v
      let u = (t - a.t) / (b.t - a.t)
      if (a.ease === 'smooth') u = smooth(u)
      const ch = (c: number, s: number) => (c >> s) & 255
      const m = (s: number) => Math.round(ch(a.v, s) + (ch(b.v, s) - ch(a.v, s)) * u) << s
      return m(16) | m(8) | m(0)
    }
  }
  return keys[keys.length - 1].v
}
export function trackValue(track: Track, t: number, f?: Field) {
  return f?.color ? sampleColor(track.keys, t) : sample(track.keys, t)
}
export function setKey(keys: Key[], t: number, v: number): Key[] {
  const out = keys.filter((k) => Math.abs(k.t - t) > 1e-4)
  const ease = keys.find((k) => Math.abs(k.t - t) <= 1e-4)?.ease ?? 'smooth'
  out.push({ t, v, ease })
  return out.sort((a, b) => a.t - b.t)
}
// Apply a scene's tracks for one target to a settings object (p:key entries).
export function animate(base: Settings, sections: Section[], tracks: Track[], target: string, prefix: string, t: number) {
  let out = base
  for (const track of tracks) {
    if (track.target !== target || !track.key.startsWith(prefix) || !track.keys.length) continue
    const key = track.key.slice(prefix.length)
    const f = sections.flatMap((s) => s.fields).find((f) => f.key === key)
    if (!f) continue
    const v = trackValue(track, t, f)
    if (!Number.isFinite(v)) continue
    if (out === base) out = { p: { ...base.p }, mods: { ...base.mods } }
    out.p[key] = Math.max(f.floor, Math.min(f.ceiling, v))
  }
  return out
}
export function animatePlacement(at: Placement, tracks: Track[], target: string, t: number): Placement {
  let out = at
  for (const track of tracks) {
    if (track.target !== target || !track.key.startsWith('at:') || !track.keys.length) continue
    const key = track.key.slice(3) as keyof Placement
    if (!(key in at)) continue
    const v = sample(track.keys, t)
    if (!Number.isFinite(v)) continue
    if (out === at) out = { ...at }
    out[key] = v
  }
  return out
}

// ---------- Assets ----------
export type Kinds = Record<string, { sections: Section[] }>
export function assetSections(asset: Asset | undefined, kinds: Kinds): Section[] {
  if (!asset || asset.kind === 'group') return []
  return kinds[asset.kind]?.sections ?? []
}
// An asset's own settings, filled from its kind's defaults.
export function assetSettings(asset: Asset, kinds: Kinds): Settings {
  return settings(assetSections(asset, kinds), asset.params)
}
export function childSettings(asset: Asset, over: Override | undefined, kinds: Kinds) {
  const sections = assetSections(asset, kinds)
  return apply(sections, settings(sections, asset.params), over)
}
export function children(doc: Asset | Scene) {
  return doc.children
}
export function references(c: Child): string[] {
  return c.type === 'place' ? [c.asset] : c.mix.map((m) => m.asset)
}
export interface Use {
  type: 'assets' | 'scenes'
  id: string
  name: string
  via?: string
}
// Who uses an asset, directly and through other assets. Scenes and assets that use
// one of its users update too when it changes.
export function whereUsed(id: string, assets: Asset[], scenes: Scene[]): { direct: Use[]; indirect: Use[] } {
  const parents = (target: string) => {
    const out: Use[] = []
    for (const a of assets)
      if (a.kind === 'group' && a.children.some((c) => references(c).includes(target)))
        out.push({ type: 'assets', id: a.id, name: a.name })
    for (const s of scenes)
      if (s.children.some((c) => references(c).includes(target))) out.push({ type: 'scenes', id: s.id, name: s.name })
    return out
  }
  const direct = parents(id)
  const seen = new Set([...direct.map((u) => u.type + u.id), 'assets' + id])
  const indirect: Use[] = []
  const queue = direct.filter((u) => u.type === 'assets')
  while (queue.length) {
    const u = queue.shift()!
    for (const p of parents(u.id)) {
      if (seen.has(p.type + p.id)) continue
      seen.add(p.type + p.id)
      indirect.push({ ...p, via: u.name })
      if (p.type === 'assets') queue.push(p)
    }
  }
  return { direct, indirect }
}
// True when adding `child` inside `parent` would make an asset contain itself.
export function wouldCycle(parent: string, child: string, assets: Map<string, Asset>): boolean {
  if (parent === child) return true
  const seen = new Set<string>()
  const visit = (id: string): boolean => {
    if (id === parent) return true
    if (seen.has(id)) return false
    seen.add(id)
    const a = assets.get(id)
    return !!a && a.kind === 'group' && a.children.some((c) => references(c).some(visit))
  }
  return visit(child)
}
// A new asset with the same settings that no longer follows the original.
export function duplicateAsset(asset: Asset, taken: (id: string) => boolean, name = asset.name + ' copy'): Asset {
  const copy: Asset = structuredClone(asset)
  copy.name = name
  copy.id = uniqueId(name, taken)
  return copy
}
// Turn one placed child into its own asset, keeping how it looks there.
export function makeUnique(asset: Asset, over: Override | undefined, kinds: Kinds, taken: (id: string) => boolean) {
  const copy = duplicateAsset(asset, taken)
  if (asset.kind !== 'group') copy.params = childSettings(asset, over, kinds)
  return copy
}
export function newScene(name: string, taken: (id: string) => boolean): Scene {
  return {
    version: 1,
    id: uniqueId(name, taken),
    name,
    aspect: 1.5,
    background: 0xf3ead6,
    duration: 12,
    fps: 30,
    loop: true,
    seed: Math.floor(Math.random() * 9000) + 1000,
    engine: {},
    motion: settings(motionSections),
    children: [],
    tracks: [],
  }
}
export function newGroup(name: string, taken: (id: string) => boolean, category = 'Groups'): Asset {
  return { version: 1, id: uniqueId(name, taken), name, category, kind: 'group', params: { p: {}, mods: {} }, children: [] }
}
export function newPlace(asset: string, at: Partial<Placement> = {}): Child {
  return {
    id: newId('c'),
    type: 'place',
    asset,
    seed: Math.floor(Math.random() * 9999),
    at: placement(at),
    over: {},
  }
}
export function newSpread(mix: string[], at: Partial<Placement> = {}, p: Record<string, number> = {}): Child {
  return {
    id: newId('s'),
    type: 'spread',
    name: 'Spread',
    seed: Math.floor(Math.random() * 9999),
    at: placement(at),
    p: { ...settings(spreadSections).p, ...p },
    mix: mix.map((asset) => ({ asset, weight: 1, over: {} })),
  }
}
