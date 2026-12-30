// Small, pure edits on documents. Each returns a new document.
import type { Section, Settings, Override } from '../fields.ts'
import { cleanOverride, diff, isEmpty } from '../fields.ts'
import { newId, sample, setKey } from '../scene/model.ts'
import type { Asset, Child, Ease, Scene, Track } from '../scene/types.ts'

export type Holder = Scene | Asset
export function updateChild(doc: Holder, id: string, fn: (c: Child) => Child): Holder {
  return { ...doc, children: doc.children.map((c) => (c.id === id ? fn(c) : c)) } as Holder
}
export function removeChildren(doc: Holder, ids: string[]): Holder {
  const next = { ...doc, children: doc.children.filter((c) => !ids.includes(c.id)) } as Holder
  if ('tracks' in next) (next as Scene).tracks = (next as Scene).tracks.filter((t) => !ids.includes(t.target))
  return next
}
export function addChild(doc: Holder, child: Child): Holder {
  return { ...doc, children: [...doc.children, child] } as Holder
}
// Move a child in the stacking order: later children are painted on top.
export function moveChild(doc: Holder, id: string, to: number): Holder {
  const list = [...doc.children]
  const from = list.findIndex((c) => c.id === id)
  if (from < 0) return doc
  const [c] = list.splice(from, 1)
  list.splice(Math.max(0, Math.min(list.length, to)), 0, c)
  return { ...doc, children: list } as Holder
}
// What a placed child changes on top of its asset, keeping only real differences.
export function override(sections: Section[], base: Settings, next: Settings): Override {
  return cleanOverride(sections, diff(base, next))
}
export function withoutKey(o: Override, key: string): Override {
  const out: Override = { p: { ...(o.p ?? {}) }, mods: { ...(o.mods ?? {}) } }
  delete out.p![key]
  delete out.mods![key]
  return isEmpty(out) ? {} : out
}

// ---------- Tracks ----------
export function findTrack(scene: Scene, target: string, key: string) {
  return scene.tracks.find((t) => t.target === target && t.key === key)
}
const near = (a: number, b: number) => Math.abs(a - b) < 1 / 120
export function keyAt(track: Track | undefined, t: number) {
  return track?.keys.find((k) => near(k.t, t))
}
export function setTrackKey(scene: Scene, target: string, key: string, t: number, v: number): Scene {
  const track = findTrack(scene, target, key)
  if (!track) return { ...scene, tracks: [...scene.tracks, { id: newId('t'), target, key, keys: [{ t, v, ease: 'smooth' }] }] }
  return { ...scene, tracks: scene.tracks.map((x) => (x === track ? { ...x, keys: setKey(x.keys, t, v) } : x)) }
}
export function removeKey(scene: Scene, trackId: string, t: number): Scene {
  const tracks = scene.tracks
    .map((x) => (x.id === trackId ? { ...x, keys: x.keys.filter((k) => !near(k.t, t)) } : x))
    .filter((x) => x.keys.length > 0)
  return { ...scene, tracks }
}
export function moveKey(scene: Scene, trackId: string, from: number, to: number): Scene {
  return {
    ...scene,
    tracks: scene.tracks.map((x) => {
      if (x.id !== trackId) return x
      const k = x.keys.find((k) => near(k.t, from))
      if (!k) return x
      const rest = x.keys.filter((o) => o !== k && !near(o.t, to))
      return { ...x, keys: [...rest, { ...k, t: to }].sort((a, b) => a.t - b.t) }
    }),
  }
}
export function easeKey(scene: Scene, trackId: string, t: number, ease: Ease): Scene {
  return {
    ...scene,
    tracks: scene.tracks.map((x) => (x.id === trackId ? { ...x, keys: x.keys.map((k) => (near(k.t, t) ? { ...k, ease } : k)) } : x)),
  }
}
export function removeTrack(scene: Scene, trackId: string): Scene {
  return { ...scene, tracks: scene.tracks.filter((x) => x.id !== trackId) }
}
// Set a value in a scene: on its track at the playhead if it has one, else as the value itself.
export function trackedValue(scene: Scene | undefined, target: string, key: string, t: number, fallback: number) {
  const track = scene && findTrack(scene, target, key)
  if (!track?.keys.length) return fallback
  const v = sample(track.keys, t)
  return Number.isFinite(v) ? v : fallback
}
