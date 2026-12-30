import type { Override, Settings } from '../fields.ts'

// Where a child sits inside its scene or object. Paper units: the scene is 1000 high.
export interface Placement {
  x: number
  y: number
  scale: number // %
  rotation: number // degrees
  opacity: number // %
  mirror: number // 0 or 1
}
// One asset placed by hand. Its overrides stay when the asset itself changes.
export interface PlaceChild {
  id: string
  type: 'place'
  asset: string
  name?: string
  hidden?: boolean
  seed: number
  at: Placement
  over: Override
}
export interface MixEntry {
  asset: string
  weight: number
  over: Override
}
// Many assets spread automatically over an area by count, spacing and mix.
export interface SpreadChild {
  id: string
  type: 'spread'
  name?: string
  hidden?: boolean
  seed: number
  at: Placement
  p: Record<string, number>
  mix: MixEntry[]
}
export type Child = PlaceChild | SpreadChild

// An asset is either one procedural kind with its parameters, or a group of other assets.
export interface Asset {
  version: 1
  id: string
  name: string
  category: string
  kind: string // a kind id from src/objects, or 'group'
  params: Settings
  children: Child[]
  notes?: string
}
export type Ease = 'smooth' | 'linear' | 'hold'
export interface Key {
  t: number
  v: number
  ease: Ease
}
// target: a child id, 'engine' or 'scene'. key: 'at:x', 'p:angle', 'spread:count'.
export interface Track {
  id: string
  target: string
  key: string
  keys: Key[]
}
export interface Scene {
  version: 1
  id: string
  name: string
  aspect: number
  background: number | null // null: transparent
  duration: number
  fps: number
  loop: boolean
  seed: number
  engine: Override // this scene's changes on top of the engine settings
  motion: Settings
  children: Child[]
  tracks: Track[]
}
export interface EngineDoc {
  version: 1
  settings: Settings
}
export type DocType = 'assets' | 'scenes' | 'engine'
export interface Entry<T> {
  doc: T
  rev: string
}
export interface LibraryData {
  assets: Entry<Asset>[]
  scenes: Entry<Scene>[]
  engine: Entry<EngineDoc> | null
}
