import { treeTypes, type Kind, type Painting, createLayer, motionSpec, settings, styleSpec } from './model.ts'

// Stored front-to-back, in the order shown in the Layers panel.
export const stack: Kind[] = [
  'poppies',
  'daisies',
  'alliums',
  'cornflowers',
  'grass',
  'fox',
  'wildflowers',
  'cottage',
  'trees',
  'fence',
  'meadow',
  'hills',
  'birds',
  'clouds',
  'sky',
]
export function preset(index = 0): Painting {
  if (index === 4) {
    const meadow = preset(0)
    const keep: Kind[] = [
      'poppies',
      'daisies',
      'alliums',
      'cornflowers',
      'grass',
      'wildflowers',
      'meadow',
      'birds',
    ]
    meadow.title = 'Flock & Flowers'
    meadow.layers = meadow.layers.filter((l) => keep.includes(l.kind))
    meadow.layers.find((l) => l.kind === 'meadow')!.p.extension = 0
    meadow.style.mods.ground = false
    return meadow
  }
  const world: Painting = {
    version: 1,
    title: ['Poppy Meadow', 'Golden Orchard', 'Blue Hour', 'Five tree forms'][index],
    seed: [2841, 3176, 8392, 2841][index],
    aspect: 1.5,
    layers: stack.map((k) => createLayer(k)),
    style: settings(styleSpec),
    motion: settings(motionSpec),
  }
  const edit = (k: Kind, changes: Record<string, number>) =>
    Object.assign(world.layers.find((l) => l.kind === k)!.p, changes)
  const hide = (...kinds: Kind[]) =>
    world.layers.forEach((l) => {
      if (kinds.includes(l.kind)) l.on = false
    })
  if (index === 0) edit('birds', { count: 128, spread: 46, size: 88, dark: 0x181826, beats: 46 })
  if (index === 1) {
    hide('cottage', 'poppies', 'fence', 'fox', 'cornflowers')
    world.style.mods.mosaic = true
    Object.assign(world.style.p, { tiles: 87, outline: 64, metal: 49, foil: 0xffcb52, grain: 20, warp: 0.78 })
    edit('sky', { zenith: 0x174b58, haze: 0xe7b451, cx: 31, cy: 17, sun: 104, sunColor: 0xffdd77, glow: 27 })
    edit('clouds', { count: 4, altitude: 38, white: 0xf7c861, shadow: 0xa25136 })
    world.layers.find((l) => l.kind === 'trees')!.mods.spirals = true
    edit('trees', {
      count: 5,
      cx: 56,
      cy: 63,
      spread: 326,
      width: 203,
      height: 606,
      b: 0xe8a92d,
      a: 0x903810,
      c: 0x155457,
      gild: 74,
      weight: 21,
      leaf: 9,
      density: 62,
      coils: 24,
      loopSize: 32,
      thread: 0xffde83,
    })
    edit('meadow', { deep: 0x1d2a32, base: 0x6d591e, light: 0xf9ba29, horizon: 47 })
    edit('hills', { near: 0xca6739, far: 0x725459, ridge: 40, roll: 86 })
    edit('alliums', { count: 80, radius: 45, start: 60 })
    edit('wildflowers', { start: 48, blue: 0x239498, red: 0xfa7623 })
    edit('grass', { light: 0xe8b122, grass: 0x716124, deep: 0x213336 })
    edit('birds', { cx: 34, cy: 11, count: 61, size: 52, spread: 30 })
  }
  if (index === 2) {
    hide('poppies', 'fox', 'fence', 'alliums')
    edit('sky', { zenith: 0x121833, haze: 0xbd9da0, sunColor: 0xffedc7, cx: 64, cy: 14, sun: 51, glow: 16 })
    edit('clouds', { white: 0xaa90a1, shadow: 0x354462, count: 7, altitude: 27, opacity: 56 })
    edit('birds', { cx: 34, cy: 16, count: 170, size: 39, spread: 31, dark: 0x111021 })
    edit('cottage', { cx: 38, roof: 0x242638, wall: 0xd7c8b6, glass: 0xffca55, width: 157 })
    edit('hills', { far: 0x625781, near: 0x34445f, dark: 0x112239 })
    edit('meadow', { base: 0x385074, light: 0x64789a, deep: 0x172032 })
    edit('trees', { cx: 86, a: 0x24344b, b: 0x455378, c: 0x29346a, foil: 0xffce71, gild: 18 })
    edit('wildflowers', { blue: 0x7971c1, red: 0xa77196, white: 0xe6c3d8, yellow: 0xffba56 })
    edit('grass', { light: 0x7da4ae, grass: 0x294957, deep: 0x1e1e38 })
    edit('daisies', { base: 0xb4cbe9, light: 0xfffbd2, count: 144 })
    edit('cornflowers', { radius: 36, base: 0x5853b7 })
  }
  if (index === 3) {
    const w = world
    w.aspect = 16 / 9
    w.layers = w.layers.filter((l) => ['meadow', 'hills', 'sky', 'clouds'].includes(l.kind))
    const forms = treeTypes
    const trees = forms.map((name, i) => {
      const l = createLayer('trees', 'tree-' + i)
      l.name = name
      Object.assign(l.p, {
        species: i,
        count: 1,
        cx: [12, 32, 51, 68, 89][i],
        cy: [76, 67, 57, 49, 42][i],
        a: [0xcd642e, 0x859135, 0xe9ad26, 0x286154, 0x8eac43][i],
        height: [360, 435, 490, 490, 415][i],
        width: [106, 113, 116, 145, 124][i],
        seed: 530 + i,
        weight: i === 1 ? 14 : 9,
        gild: i === 3 ? 0 : 20,
      })
      return l
    })
    w.layers.unshift(...trees)
  }
  return world
}
