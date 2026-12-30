// Fields describe the inspector, the defaults and the bounds for untrusted JSON.
// A slider has a suggested range and, where useful, a wider range for typing.
export interface Field {
  key: string
  label: string
  start: number
  min: number
  max: number
  step: number
  unit: string
  floor: number
  ceiling: number
  color?: boolean
  choices?: string[]
}
export const num = (
  key: string,
  label: string,
  start: number,
  min = 0,
  max = 100,
  unit = '',
  step = 1,
  floor = min,
  ceiling = max,
): Field => ({ key, label, start, min, max, step, unit, floor, ceiling })
const pigment = (key: string, label: string, start: number): Field => ({
  ...num(key, label, start, 0, 0xffffff),
  color: true,
})
export type Section = { name: string; fields: Field[]; modifier?: string }
const group = (name: string, fields: Field[], modifier?: string): Section => ({ name, fields, modifier })
const pct = (key: string, label: string, v: number, max = 100) =>
  num(key, label, v, 0, max, '%', 1, 0, max === 100 ? 100 : max * 2)
const count = (v: number, max: number) => num('count', 'Count', v, 1, max, '', 1, 1, max * 2)
const wind = group('Wind', [pct('sway', 'Sway', 65), num('phase', 'Phase', 0, 0, 360, '°')], 'wind')
const marks = group('Broken color', [pct('flecks', 'Coverage', 68), pct('contrast', 'Variation', 65)], 'flecks')
const pos = (x: number, y: number) => [
  num('cx', 'Position X', x, 0, 100, '%', 0.1, -50, 150),
  num('cy', 'Position Y', y, 0, 100, '%', 0.1, -50, 150),
]
const flora = (
  n: number,
  size: number,
  a: number,
  b: number,
  c: number,
  petals: number,
  band: number,
): Section[] => [
  group('Blooms', [
    count(n, 150),
    num('radius', 'Size', size, 3, 72, '', 1, 1, 160),
    pct('variance', 'Variation', 65),
    num('petals', 'Petals', petals, 3, 32, '', 1, 2, 80),
    pigment('light', 'Light', a),
    pigment('base', 'Petals', b),
    pigment('ink', 'Centers', c),
  ]),
  group('Distribution', [
    num('start', 'Far edge', band, 30, 105, '%'),
    num('end', 'Near edge', 102, 45, 145, '%'),
    pct('cluster', 'Clumping', 43),
    pct('tilt', 'Tilt', 54),
  ]),
  group(
    'Stems & leaves',
    [
      num('height', 'Length', 186, 10, 400),
      num('leaves', 'Leaves', 5, 0, 14),
      pigment('stem', 'Foliage', 0x25432d),
    ],
    'stems',
  ),
  group('Pollen', [pct('pollen', 'Amount', 74), pigment('gold', 'Pollen', 0xffce45)], 'pollen'),
  marks,
  wind,
]
export const treeTypes = ['Orchard', 'Oak', 'Poplar', 'Fir', 'Weeping willow']
export const specs = {
  sky: [
    group('Sky', [
      pigment('zenith', 'Zenith', 0x416f9c),
      pigment('haze', 'Horizon', 0xffe9c1),
      num('fade', 'Horizon height', 39, 10, 100, '%'),
    ]),
    group(
      'Sunlight',
      [
        ...pos(19, 19),
        pct('glow', 'Radiance', 52),
        num('sun', 'Disk radius', 0, 0, 130),
        pigment('sunColor', 'Sun', 0xffe8a3),
      ],
      'sun',
    ),
    marks,
  ],
  clouds: [
    group('Clouds', [
      count(7, 28),
      pct('size', 'Volume', 86, 200),
      num('altitude', 'Cloud line', 21, 0, 60, '%'),
      pct('spread', 'Spread', 75),
      pigment('white', 'Sunlit', 0xfff2d7),
      pigment('shadow', 'Shade', 0x9caeba),
    ]),
    marks,
    group('Drift', [num('drift', 'Travel', 62, -300, 300), pct('lift', 'Lift', 18)], 'drift'),
  ],
  birds: [
    group('Starlings', [
      count(19, 350),
      ...pos(47, 15),
      pct('size', 'Wingspan', 87, 250),
      pct('spread', 'Spread', 49),
      num('arc', 'Arc', 31, -150, 150),
      pigment('dark', 'Feathers', 0x302c30),
    ]),
    group(
      'Flight',
      [
        num('speed', 'Travel', 121, -700, 700),
        num('beats', 'Wing beats', 28, 1, 90),
        pct('bob', 'Undulation', 60),
      ],
      'flight',
    ),
  ],
  hills: [
    group('Hills', [
      num('ridge', 'Horizon', 32, 10, 80, '%'),
      num('rows', 'Ridges', 4, 1, 8),
      num('roll', 'Relief', 41, 0, 160),
      pigment('far', 'Far', 0x79949c),
      pigment('near', 'Near', 0x7e9343),
    ]),
    group('Hedgerows', [pct('hedges', 'Density', 60), pigment('dark', 'Trees', 0x2b5451)], 'hedges'),
    marks,
  ],
  meadow: [
    group('Meadow', [
      num('horizon', 'Horizon', 39, 13, 90, '%'),
      pct('extension', 'Beyond horizon', 100),
      num('slope', 'Slope', -21, -160, 160),
      num('roll', 'Relief', 19, 0, 95),
      pigment('light', 'Sunlit', 0xc6bc3a),
      pigment('base', 'Grasses', 0x839223),
      pigment('deep', 'Undergrowth', 0x123628),
    ]),
    group('Fields of color', [pct('patch', 'Contrast', 84), num('freq', 'Frequency', 5, 1, 14)], 'patch'),
    marks,
  ],
  fence: [
    group('Fence', [
      num('line', 'Height', 40, 5, 95, '%'),
      num('posts', 'Posts', 27, 5, 65),
      num('length', 'Post size', 27, 5, 85),
      pigment('wood', 'Wood', 0x372d23),
    ]),
    group('Rails', [num('rails', 'Rails', 2, 1, 5)], 'rails'),
  ],
  cottage: [
    group('Cottage', [
      ...pos(25, 41),
      num('width', 'Width', 236, 65, 450),
      num('rise', 'Roof pitch', 54, 20, 95),
      pigment('wall', 'Plaster', 0xfff2cf),
      pigment('roof', 'Slate', 0x413b40),
      pigment('door', 'Door', 0x486284),
    ]),
    group('Windows', [num('windows', 'Upstairs', 3, 1, 6), pigment('glass', 'Glass', 0x243145)], 'windows'),
    group('Chimneys', [num('chimneys', 'Chimneys', 2, 1, 4)], 'chimneys'),
    group('Climbing roses', [pct('roses', 'Spread', 62), pigment('rose', 'Roses', 0xc03932)], 'roses'),
    marks,
  ],
  trees: [
    group('Grove', [
      {
        ...num('species', 'Tree type', 0, 0, 4),
        choices: treeTypes,
      },
      count(4, 14),
      ...pos(82, 41),
      num('height', 'Height', 332, 60, 640),
      num('spread', 'Spacing', 138, 10, 430),
      num('width', 'Crown width', 94, 16, 240),
      pigment('a', 'Umber', 0x722d21),
      pigment('b', 'Gold', 0xe9b72c),
      pigment('c', 'Green', 0x788428),
    ]),
    group(
      'Branching',
      [
        num('clearance', 'Clear trunk', 32, 12, 66, '%'),
        num('lean', 'Lean', 0, -40, 40, '%'),
        pct('bend', 'Crookedness', 46),
        pct('droop', 'Branch droop', 5),
        num('forks', 'Twig levels', 4, 1, 6),
        num('weight', 'Trunk width', 8, 1, 26),
        pigment('wood', 'Bark', 0x30292a),
      ],
      'branches',
    ),
    group('Canopy', [pct('density', 'Leaves', 69, 150), num('leaf', 'Leaf size', 5, 1, 16)], 'leaves'),
    group('Gilding', [pct('gild', 'Gold flecks', 32), pigment('foil', 'Leaf gold', 0xffd758)], 'gild'),
    group(
      'Spiral ornaments',
      [
        num('coils', 'Spirals', 12, 1, 40),
        num('loopSize', 'Size', 14, 3, 42),
        pigment('thread', 'Thread', 0xffda7c),
      ],
      'spirals',
    ),
    wind,
  ],
  fox: [
    group('Fox', [
      ...pos(65, 56),
      num('length', 'Length', 142, 38, 320),
      pigment('fur', 'Coat', 0xc04413),
      pigment('cream', 'Bib & tail', 0xffe9bd),
      pigment('dark', 'Socks', 0x45251e),
    ]),
    group('Brush tail', [pct('tail', 'Length', 93, 150), num('curl', 'Lift', 8, -34, 65)], 'tail'),
    group('Listening', [pct('twitch', 'Tail flick', 67), num('cycles', 'Cycles', 6, 1, 20)], 'idle'),
    marks,
  ],
  grass: [
    group('Wild grasses', [
      count(1900, 4000),
      num('start', 'Far edge', 66, 35, 105, '%'),
      num('height', 'Blade length', 145, 25, 350),
      num('bend', 'Lean', 8, -100, 100),
      pigment('deep', 'Shade', 0x123829),
      pigment('grass', 'Grass', 0x657826),
      pigment('light', 'Light', 0xdab648),
    ]),
    group('Seed heads', [pct('seeds', 'Frequency', 25), pct('size', 'Size', 65, 180)], 'seeds'),
    wind,
  ],
  wildflowers: [
    group('Distant blooms', [
      count(2300, 5000),
      num('start', 'Far edge', 41, 20, 94, '%'),
      num('end', 'Near edge', 84, 35, 130, '%'),
      num('radius', 'Size', 5, 1, 20),
      pigment('red', 'Red', 0xd63419),
      pigment('blue', 'Blue', 0x476aa2),
      pigment('white', 'White', 0xfff5cf),
      pigment('yellow', 'Yellow', 0xffcf19),
    ]),
    group('Color drifts', [pct('cluster', 'Clumping', 81), num('freq', 'Frequency', 8, 1, 18)], 'clusters'),
    wind,
  ],
  poppies: flora(58, 33, 0xff5530, 0xd11d0f, 0x241826, 6, 59),
  daisies: flora(128, 21, 0xfffdf2, 0xffefcb, 0xd8820e, 12, 60),
  alliums: flora(33, 38, 0xffe965, 0xe6a216, 0x9b5b15, 24, 62),
  cornflowers: flora(80, 13, 0xabb9f8, 0x415da2, 0x242644, 9, 56),
}
export type Kind = keyof typeof specs
export const names: Record<Kind, string> = {
  sky: 'Sky',
  clouds: 'Clouds',
  birds: 'Starlings',
  hills: 'Rolling hills',
  meadow: 'Meadow',
  fence: 'Fence',
  cottage: 'Cottage',
  trees: 'Trees',
  fox: 'Fox',
  grass: 'Grasses',
  wildflowers: 'Wildflowers',
  poppies: 'Poppies',
  daisies: 'Daisies',
  alliums: 'Golden blooms',
  cornflowers: 'Cornflowers',
}
export const transform = group('Common parameters', [
  num('opacity', 'Opacity', 100, 0, 100, '%'),
  num('scale', 'Scale', 100, 5, 250, '%', 1, 1, 600),
  num('rotation', 'Rotation', 0, -180, 180, '°'),
  num('x', 'Offset X', 0, -100, 100, '%', 0.1, -300, 300),
  num('y', 'Offset Y', 0, -100, 100, '%', 0.1, -300, 300),
  num('seed', 'Layer seed', 0, 0, 9999, '', 1, 0, 999999),
])
export const brushOverride = group(
  'Local brush',
  [
    num('strokeSize', 'Brush size', 100, 40, 220, '%'),
    num('stretch', 'Length', 100, 30, 260, '%'),
    num('turn', 'Tip rotation', 0, -90, 90, '°'),
    num('scatter', 'Scatter', 0, 0, 18, '', 0.1),
    pct('dryness', 'Dry brush', 58),
    pct('bristles', 'Bristles', 61),
  ],
  'local',
)
export const layerFields = (kind: Kind) => [...specs[kind], transform, brushOverride]
export const styleSpec = [
  group(
    'Camera painting',
    [
      pct('dots', 'Color dots', 65),
      pct('variation', 'Pigment variation', 62),
      pct('flatness', 'Flatten light', 78),
    ],
    'projection',
  ),
  group(
    'Brushwork',
    [
      num('scale', 'Brush size', 100, 45, 200, '%'),
      pct('dry', 'Dry brush', 58),
      pct('texture', 'Bristles', 61),
    ],
    'brush',
  ),
  group(
    'Broken edges',
    [num('warp', 'Displacement', 1.25, 0, 6, '', 0.1), num('tooth', 'Scale', 3, 1, 12, '', 0.1)],
    'edge',
  ),
  group(
    'Pigment',
    [
      num('saturation', 'Saturation', 105, 0, 200, '%'),
      num('contrast', 'Contrast', 104, 40, 170, '%'),
      num('warmth', 'Warmth', 3, -50, 50),
    ],
    'color',
  ),
  group('Canvas grain', [pct('grain', 'Amount', 29), num('weave', 'Weave size', 1, 0.5, 4, '', 0.1)], 'grain'),
  group(
    'Mosaic',
    [
      pct('tiles', 'Square tips', 68),
      pct('outline', 'Rim strength', 49),
      pct('metal', 'Leaf gold', 55),
      pigment('foil', 'Foil', 0xffcc56),
    ],
    'mosaic',
  ),
  group('Ground', [pigment('paper', 'Paper', 0xf3ead6)], 'ground'),
]
export const motionSpec = [
  group('Playback', [
    num('timeScale', 'Speed', 1, 0.1, 3, '×', 0.1),
    num('period', 'Loop length', 24, 4, 120, 's'),
  ]),
  group(
    'Wind',
    [
      pct('strength', 'Strength', 48, 160),
      num('gusts', 'Gusts per loop', 5, 1, 24),
      num('wave', 'Wavelength', 270, 40, 800),
    ],
    'wind',
  ),
  group('Cloud drift', [pct('cloud', 'Distance', 100, 200)], 'drift'),
  group('Bird flight', [pct('flight', 'Distance', 100, 200)], 'flight'),
  group('Animal motion', [pct('idle', 'Movement', 100, 200)], 'idle'),
]
export interface Settings {
  p: Record<string, number>
  mods: Record<string, boolean>
}
export interface Layer extends Settings {
  kind: Kind
  id: string
  name: string
  on: boolean
}
export interface Painting {
  version: 1
  title: string
  seed: number
  aspect: number
  layers: Layer[]
  style: Settings
  motion: Settings
}
export const ratios: Record<string, number> = {
  'Landscape · 3:2': 1.5,
  'Classic · 4:3': 4 / 3,
  'Wide · 16:9': 16 / 9,
  'Square · 1:1': 1,
  'Portrait · 4:5': 0.8,
}
export function settings(groups: Section[], source?: Settings): Settings {
  const target: Settings = { p: {}, mods: {} }
  for (const { modifier, fields } of groups) {
    if (modifier) {
      const enabled = source?.mods?.[modifier]
      target.mods[modifier] =
        typeof enabled === 'boolean' ? enabled : !['spirals', 'local', 'mosaic'].includes(modifier)
    }
    for (const f of fields) {
      const v = source?.p?.[f.key]
      target.p[f.key] =
        v !== undefined && Number.isFinite(v)
          ? Math.max(f.floor, Math.min(f.ceiling, f.step === 1 ? Math.round(v) : v))
          : f.start
    }
  }
  return target
}
export function createLayer(kind: Kind, id: string = kind): Layer {
  const s = settings(layerFields(kind))
  return { id, kind, name: names[kind], on: true, ...s }
}
export function readPainting(data: Painting): Painting {
  if (
    data?.version !== 1 ||
    !Array.isArray(data.layers) ||
    data.layers.length > 64 ||
    !Object.values(ratios).includes(data.aspect) ||
    !Number.isSafeInteger(data.seed) ||
    typeof data.title !== 'string'
  )
    throw Error('Invalid Fieldwork scene')
  const ids = new Set()
  const layers = data.layers.map((l) => {
    if (
      !Object.hasOwn(specs, l.kind) ||
      typeof l.id !== 'string' ||
      !l.id ||
      ids.has(l.id) ||
      typeof l.name !== 'string' ||
      !l.p
    )
      throw Error('Invalid layer')
    ids.add(l.id)
    return {
      ...createLayer(l.kind, l.id),
      name: l.name.slice(0, 64),
      on: l.on !== false,
      ...settings(layerFields(l.kind), l),
    }
  })
  return {
    version: 1,
    title: data.title.slice(0, 64),
    aspect: data.aspect,
    seed: data.seed,
    layers,
    style: settings(styleSpec, data.style),
    motion: settings(motionSpec, data.motion),
  }
}
