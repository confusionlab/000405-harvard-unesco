// Structural checks for documents arriving from a browser or a hand-edited file.
// Parameter values are clamped later by each kind's own fields.
import type { Asset, Child, EngineDoc, Key, Scene, Track } from './types.ts'
import type { Override, Settings } from '../fields.ts'

export const idPattern = /^[a-z0-9][a-z0-9-]{0,63}$/
const fail = (what: string): never => {
  throw new Error('Invalid ' + what)
}
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const text = (v: unknown, what: string, max = 120) =>
  typeof v === 'string' && v.length <= max ? v : fail(what)
function numbers(v: unknown, what: string, max = 400): Record<string, number> {
  if (v === undefined) return {}
  if (!v || typeof v !== 'object' || Array.isArray(v)) fail(what)
  const out: Record<string, number> = {}
  const entries = Object.entries(v as object)
  if (entries.length > max) fail(what)
  for (const [k, n] of entries) {
    if (k.length > 64) fail(what)
    if (isNum(n)) out[k] = n
  }
  return out
}
function booleans(v: unknown, what: string): Record<string, boolean> {
  if (v === undefined) return {}
  if (!v || typeof v !== 'object' || Array.isArray(v)) fail(what)
  const out: Record<string, boolean> = {}
  for (const [k, b] of Object.entries(v as object)) if (typeof b === 'boolean' && k.length <= 64) out[k] = b
  return out
}
export function readSettings(v: unknown, what = 'settings'): Settings {
  const s = (v ?? {}) as Settings
  if (typeof s !== 'object') fail(what)
  return { p: numbers(s.p, what), mods: booleans(s.mods, what) }
}
export function readOverride(v: unknown, what = 'override'): Override {
  const o = (v ?? {}) as Override
  if (typeof o !== 'object' || Array.isArray(o)) fail(what)
  const out: Override = {}
  const p = numbers(o.p, what),
    mods = booleans(o.mods, what)
  if (Object.keys(p).length) out.p = p
  if (Object.keys(mods).length) out.mods = mods
  return out
}
function readPlacement(v: unknown) {
  const a = (v ?? {}) as Record<string, unknown>
  const n = (k: string, d: number) => (isNum(a[k]) ? (a[k] as number) : d)
  return {
    x: n('x', 0),
    y: n('y', 0),
    scale: n('scale', 100),
    rotation: n('rotation', 0),
    opacity: n('opacity', 100),
    mirror: n('mirror', 0) ? 1 : 0,
  }
}
export function readChildren(v: unknown): Child[] {
  if (v === undefined) return []
  if (!Array.isArray(v) || v.length > 2000) fail('children')
  const ids = new Set<string>()
  return (v as Record<string, unknown>[]).map((c) => {
    if (!c || typeof c !== 'object') fail('child')
    const id = text(c.id, 'child id', 64)
    if (!idPattern.test(id) || ids.has(id)) fail('child id')
    ids.add(id)
    const base = {
      id,
      name: c.name === undefined ? undefined : text(c.name, 'child name', 80),
      hidden: c.hidden === true ? true : undefined,
      seed: isNum(c.seed) ? Math.round(c.seed as number) : 0,
      at: readPlacement(c.at),
    }
    if (c.type === 'place') {
      const asset = text(c.asset, 'child asset', 64)
      if (!idPattern.test(asset)) fail('child asset')
      return { ...base, type: 'place' as const, asset, over: readOverride(c.over) }
    }
    if (c.type === 'spread') {
      if (!Array.isArray(c.mix) || c.mix.length > 64) fail('mix')
      const mix = (c.mix as Record<string, unknown>[]).map((m) => {
        const asset = text(m?.asset, 'mix asset', 64)
        if (!idPattern.test(asset)) fail('mix asset')
        return { asset, weight: isNum(m.weight) ? Math.max(0, m.weight as number) : 1, over: readOverride(m.over) }
      })
      return { ...base, type: 'spread' as const, p: numbers(c.p, 'spread'), mix }
    }
    return fail('child type')
  })
}
function readKeys(v: unknown): Key[] {
  if (!Array.isArray(v) || v.length > 2000) fail('keys')
  return (v as Record<string, unknown>[])
    .map((k) => {
      if (!isNum(k?.t) || !isNum(k?.v)) fail('key')
      const ease = k.ease === 'linear' || k.ease === 'hold' ? k.ease : 'smooth'
      return { t: Math.max(0, k.t as number), v: k.v as number, ease } as Key
    })
    .sort((a, b) => a.t - b.t)
}
function readTracks(v: unknown): Track[] {
  if (v === undefined) return []
  if (!Array.isArray(v) || v.length > 500) fail('tracks')
  const ids = new Set<string>()
  return (v as Record<string, unknown>[]).map((t) => {
    const id = text(t?.id, 'track id', 64)
    if (!idPattern.test(id) || ids.has(id)) fail('track id')
    ids.add(id)
    return {
      id,
      target: text(t.target, 'track target', 64),
      key: text(t.key, 'track key', 80),
      keys: readKeys(t.keys),
    }
  })
}
export function readAsset(v: unknown, id?: string): Asset {
  const a = (v ?? {}) as Record<string, unknown>
  if (a.version !== 1) fail('asset version')
  const assetId = text(a.id, 'asset id', 64)
  if (!idPattern.test(assetId) || (id && id !== assetId)) fail('asset id')
  const kind = text(a.kind, 'asset kind', 64)
  return {
    version: 1,
    id: assetId,
    name: text(a.name, 'asset name', 80),
    category: a.category === undefined ? 'Objects' : text(a.category, 'category', 40),
    kind,
    params: readSettings(a.params),
    children: kind === 'group' ? readChildren(a.children) : [],
    notes: a.notes === undefined ? undefined : text(a.notes, 'notes', 4000),
  }
}
export function readScene(v: unknown, id?: string): Scene {
  const s = (v ?? {}) as Record<string, unknown>
  if (s.version !== 1) fail('scene version')
  const sceneId = text(s.id, 'scene id', 64)
  if (!idPattern.test(sceneId) || (id && id !== sceneId)) fail('scene id')
  const aspect = isNum(s.aspect) ? Math.min(4, Math.max(0.25, s.aspect as number)) : 1.5
  const background = s.background === null ? null : isNum(s.background) ? (s.background as number) & 0xffffff : 0xf3ead6
  return {
    version: 1,
    id: sceneId,
    name: text(s.name, 'scene name', 80),
    aspect,
    background,
    duration: isNum(s.duration) ? Math.min(600, Math.max(0.5, s.duration as number)) : 12,
    fps: isNum(s.fps) ? Math.min(60, Math.max(6, Math.round(s.fps as number))) : 30,
    loop: s.loop !== false,
    seed: isNum(s.seed) ? Math.round(s.seed as number) : 1,
    engine: readOverride(s.engine, 'engine override'),
    motion: readSettings(s.motion, 'motion'),
    children: readChildren(s.children),
    tracks: readTracks(s.tracks),
  }
}
export function readEngine(v: unknown): EngineDoc {
  const e = (v ?? {}) as Record<string, unknown>
  if (e.version !== 1) fail('engine version')
  return { version: 1, settings: readSettings(e.settings, 'engine settings') }
}
