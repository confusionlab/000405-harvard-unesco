// Fill the library with Fieldwork's objects and scenes and a study scene per STEM topic.
// Only documents that do not exist yet are written; nothing already there is touched.
//   node scripts/seed.ts [library folder]
import { mkdir, writeFile, access } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { settings } from '../src/fields.ts'
import { engineSections } from '../src/engine/settings.ts'
import { kinds } from '../src/objects/index.ts'
import { motionSections, placement } from '../src/scene/model.ts'
import type { Asset, Child, Key, Placement, Scene, Track } from '../src/scene/types.ts'
import { studies } from './studies.ts'

const root = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'library')
let seeds = 100
const assets: Asset[] = []
const scenes: Scene[] = []

export function asset(id: string, name: string, category: string, kind: string, p: Record<string, number> = {}, mods: Record<string, boolean> = {}): Asset {
  if (kind !== 'group' && !kinds[kind]) throw new Error('No kind ' + kind)
  const a: Asset = { version: 1, id, name, category, kind, params: { p, mods }, children: [] }
  assets.push(a)
  return a
}
export function group(id: string, name: string, category: string, children: Child[]): Asset {
  const a = asset(id, name, category, 'group')
  a.children = children
  return a
}
export function place(id: string, assetId: string, at: Partial<Placement> = {}, over: Child extends never ? never : { p?: Record<string, number>; mods?: Record<string, boolean> } = {}, name?: string): Child {
  return { id, type: 'place', asset: assetId, seed: seeds++ * 37, at: placement(at), over, ...(name ? { name } : {}) }
}
export function spread(id: string, mix: [string, number, { p?: Record<string, number> }?][], at: Partial<Placement>, p: Record<string, number>, name?: string): Child {
  return {
    id,
    type: 'spread',
    name,
    seed: seeds++ * 53,
    at: placement(at),
    p,
    mix: mix.map(([asset, weight, over]) => ({ asset, weight, over: over ?? {} })),
  }
}
export function track(target: string, key: string, keys: [number, number, Key['ease']?][]): Track {
  return { id: 't-' + target + '-' + key.replace(':', '-'), target, key, keys: keys.map(([t, v, ease]) => ({ t, v, ease: ease ?? 'smooth' })) }
}
export function scene(id: string, name: string, children: Child[], extra: Partial<Scene> = {}): Scene {
  const s: Scene = {
    version: 1,
    id,
    name,
    aspect: 1.5,
    background: 0xf3ead6,
    duration: 12,
    fps: 30,
    loop: true,
    seed: 2841,
    engine: {},
    motion: settings(motionSections),
    children,
    tracks: [],
    ...extra,
  }
  scenes.push(s)
  return s
}
const at0 = { x: 0, y: 0 }

// ---------- Fieldwork's objects ----------
asset('sky', 'Summer sky', 'Land and sky', 'sky')
asset('clouds', 'Clouds', 'Land and sky', 'clouds')
asset('hills', 'Rolling hills', 'Land and sky', 'hills')
asset('meadow', 'Meadow', 'Land and sky', 'meadow')
asset('grasses', 'Wild grasses', 'Plants', 'grass')
asset('wildflower-haze', 'Distant wildflowers', 'Plants', 'wildflowers')
asset('fence', 'Fence', 'Buildings', 'fence')
asset('cottage', 'Cottage', 'Buildings', 'cottage')
asset('fox', 'Fox', 'Animals', 'fox')
asset('starlings', 'Starlings', 'Animals', 'starlings')
asset('poppy', 'Poppy', 'Flowers', 'flower', { form: 0, radius: 33 })
asset('daisy', 'Daisy', 'Flowers', 'flower', { form: 1, radius: 21, petals: 13, light: 0xfffdf2, base: 0xffefcb, ink: 0xd8820e, height: 150 })
asset('golden-bloom', 'Golden bloom', 'Flowers', 'flower', { form: 2, radius: 26, petals: 14, light: 0xffe27a, base: 0xf2a91c, ink: 0x6b3a12, height: 210 })
asset('cornflower', 'Cornflower', 'Flowers', 'flower', { form: 3, radius: 15, petals: 9, light: 0xabb9f8, base: 0x415da2, ink: 0x242644, height: 170 })
const forms = ['Orchard tree', 'Oak', 'Poplar', 'Fir', 'Weeping willow']
forms.forEach((name, i) =>
  asset(['orchard-tree', 'oak', 'poplar', 'fir', 'weeping-willow'][i], name, 'Trees', 'grove-tree', {
    species: i,
    a: [0x788428, 0x859135, 0xe9ad26, 0x286154, 0x8eac43][i],
    height: [332, 435, 490, 490, 415][i],
    width: [94, 113, 116, 145, 124][i],
    weight: i === 1 ? 14 : 8,
  }),
)

// Fields are objects made of flower objects, spread by count, spacing and mix.
const fieldArea = { w: 1500, h: 420, count: 130, spacing: 80, far: 26, near: 115, bunch: 40, vary: 22, clump: 45, turn: 0 }
group('poppy-field', 'Poppy field', 'Fields', [
  spread('s-poppies', [['poppy', 4], ['daisy', 1], ['cornflower', 1]], at0, fieldArea, 'Poppies with a few daisies'),
])
group('daisy-field', 'Daisy field', 'Fields', [
  spread('s-daisies', [['daisy', 4], ['golden-bloom', 1], ['cornflower', 1]], at0, { ...fieldArea, count: 150, clump: 60 }, 'Daisies'),
])
group('wildflower-field', 'Wildflower field', 'Fields', [
  spread('s-wild', [['poppy', 2], ['daisy', 2], ['golden-bloom', 1], ['cornflower', 2]], at0, { ...fieldArea, count: 170, clump: 70 }, 'Mixed flowers'),
])
// An object made of other objects: a cottage with its own patch of poppies.
group('cottage-garden', 'Cottage garden', 'Buildings', [
  place('g-cottage', 'cottage', { x: 0, y: 0 }),
  spread('g-poppies', [['poppy', 3], ['golden-bloom', 1]], { x: -260, y: 18 }, { w: 520, h: 90, count: 34, spacing: 70, far: 34, near: 48, bunch: 30, vary: 20, clump: 20, turn: 0 }, 'Garden poppies'),
])

// ---------- Fieldwork's scenes ----------
const land = (prefix: string, over: Record<string, Record<string, number>> = {}): Child[] => [
  place(prefix + '-sky', 'sky', at0, { p: over.sky }),
  place(prefix + '-clouds', 'clouds', at0, { p: over.clouds }),
  place(prefix + '-hills', 'hills', at0, { p: over.hills }),
  place(prefix + '-meadow', 'meadow', at0, { p: over.meadow }),
]
const clean = (c: Child) => {
  if (c.type === 'place' && !c.over.p) c.over = {}
  return c
}
scene(
  'poppy-meadow',
  'Poppy Meadow',
  [
    ...land('pm'),
    place('pm-fence', 'fence', at0),
    place('pm-cottage', 'cottage', { x: 400, y: 412 }),
    place('pm-tree', 'orchard-tree', { x: 1215, y: 404 }),
    place('pm-haze', 'wildflower-haze', at0),
    place('pm-field', 'poppy-field', { x: 0, y: 600 }),
    place('pm-fox', 'fox', { x: 980, y: 770, scale: 90 }),
    place('pm-grass', 'grasses', at0),
    place('pm-starlings', 'starlings', { x: 760, y: 300 }, { p: { count: 110, size: 92 } }),
  ].map(clean),
)
scene(
  'golden-orchard',
  'Golden Orchard',
  [
    ...land('go', {
      sky: { zenith: 0x174b58, haze: 0xe7b451, cx: 31, cy: 17, sun: 104, sunColor: 0xffdd77, glow: 27 },
      clouds: { count: 4, altitude: 38, white: 0xf7c861, shadow: 0xa25136 },
      hills: { near: 0xca6739, far: 0x725459, ridge: 40, roll: 86 },
      meadow: { deep: 0x1d2a32, base: 0x6d591e, light: 0xf9ba29, horizon: 47 },
    }),
    ...[0, 1, 2, 3, 4].map((i) =>
      place('go-tree-' + i, 'orchard-tree', { x: [330, 560, 820, 1050, 1260][i], y: [640, 610, 650, 600, 630][i], scale: [112, 96, 118, 92, 104][i] }, {
        p: { width: 203, height: 606, b: 0xe8a92d, a: 0x903810, gild: 74, weight: 21, leaf: 9, density: 62, coils: 24, loopSize: 32, thread: 0xffde83 },
        mods: { spirals: true },
      }),
    ),
    place('go-haze', 'wildflower-haze', at0, { p: { start: 48, blue: 0x239498, red: 0xfa7623 } }),
    place('go-field', 'daisy-field', { x: 0, y: 640 }, {}, 'Golden blooms'),
    place('go-grass', 'grasses', at0, { p: { light: 0xe8b122, grass: 0x716124, deep: 0x213336 } }),
    place('go-starlings', 'starlings', { x: 520, y: 170 }, { p: { count: 61, size: 70, height: 160 } }),
  ],
  { seed: 3176, engine: { p: { tiles: 87, outline: 64, metal: 49, foil: 0xffcb52, grain: 20, warp: 0.78 }, mods: { mosaic: true } } },
)
scene(
  'blue-hour',
  'Blue Hour',
  [
    ...land('bh', {
      sky: { zenith: 0x121833, haze: 0xbd9da0, sunColor: 0xffedc7, cx: 64, cy: 14, sun: 51, glow: 16 },
      clouds: { white: 0xaa90a1, shadow: 0x354462, count: 7, altitude: 27 },
      hills: { far: 0x625781, near: 0x34445f, dark: 0x112239 },
      meadow: { base: 0x385074, light: 0x64789a, deep: 0x172032 },
    }),
    place('bh-cottage', 'cottage', { x: 560, y: 430, scale: 70 }, { p: { roof: 0x242638, wall: 0xd7c8b6, glass: 0xffca55 } }),
    place('bh-tree', 'oak', { x: 1290, y: 420 }, { p: { a: 0x24344b, b: 0x455378 } }),
    place('bh-haze', 'wildflower-haze', at0, { p: { blue: 0x7971c1, red: 0xa77196, white: 0xe6c3d8, yellow: 0xffba56 } }),
    place('bh-field', 'daisy-field', { x: 0, y: 620 }),
    place('bh-grass', 'grasses', at0, { p: { light: 0x7da4ae, grass: 0x294957, deep: 0x1e1e38 } }),
    place('bh-starlings', 'starlings', { x: 520, y: 210 }, { p: { count: 170, size: 60, dark: 0x111021 } }),
  ],
  { seed: 8392, engine: { p: { lightColor: 0xc9d4ff, shadowColor: 0x1d2148, warmth: 30 } } },
)
scene(
  'five-tree-forms',
  'Five tree forms',
  [
    ...land('ft').filter((c) => c.id !== 'ft-clouds' || true),
    ...['orchard-tree', 'oak', 'poplar', 'fir', 'weeping-willow'].map((id, i) =>
      place('ft-' + id, id, { x: [210, 560, 900, 1210, 1580][i], y: [780, 700, 620, 560, 520][i] }),
    ),
  ].map(clean),
  { aspect: 16 / 9 },
)
scene(
  'flock-and-flowers',
  'Flock & Flowers',
  [
    place('ff-field', 'wildflower-field', { x: 0, y: 560 }),
    place('ff-starlings', 'starlings', { x: 760, y: 360 }, { p: { count: 140 } }),
  ].map(clean),
  { background: null },
)

// ---------- A study scene per STEM topic ----------
studies({ asset, group, place, spread, track, scene, kinds })

async function exists(path: string) {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}
async function write(path: string, doc: unknown) {
  if (await exists(path)) return false
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, JSON.stringify(doc, null, 2) + '\n', { flag: 'wx' })
  return true
}
let made = 0
if (await write(join(root, 'engine.json'), { version: 1, settings: settings(engineSections) })) made++
for (const a of assets) if (await write(join(root, 'assets', a.id + '.json'), a)) made++
for (const s of scenes) if (await write(join(root, 'scenes', s.id + '.json'), s)) made++
console.log(`Library at ${root}: ${made} new, ${assets.length + scenes.length + 1 - made} already there.`)
