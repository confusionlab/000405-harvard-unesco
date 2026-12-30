// One study scene per STEM topic: its first object, animated on the timeline.
import type { Kind } from '../src/objects/kind.ts'
import type { Asset, Child, Key, Placement, Scene, Track } from '../src/scene/types.ts'

interface Tools {
  asset: (id: string, name: string, category: string, kind: string, p?: Record<string, number>, mods?: Record<string, boolean>) => Asset
  group: (id: string, name: string, category: string, children: Child[]) => Asset
  place: (id: string, asset: string, at?: Partial<Placement>, over?: { p?: Record<string, number>; mods?: Record<string, boolean> }, name?: string) => Child
  spread: (id: string, mix: [string, number, { p?: Record<string, number> }?][], at: Partial<Placement>, p: Record<string, number>, name?: string) => Child
  track: (target: string, key: string, keys: [number, number, Key['ease']?][]) => Track
  scene: (id: string, name: string, children: Child[], extra?: Partial<Scene>) => Scene
  kinds: Record<string, Kind>
}

export function studies({ asset, place, track, scene, kinds }: Tools) {
  const at0 = { x: 0, y: 0 }
  const first = (id: string, name: string, kind: string, p: Record<string, number> = {}, mods: Record<string, boolean> = {}) =>
    asset(id, name, kinds[kind].category, kind, p, mods)
  // The first object of every topic, kept in the library to reuse anywhere.
  first('branching-tree', 'Branching tree', 'branching-tree')
  first('dandelion', 'Dandelion', 'dandelion')
  first('sunflower', 'Sunflower', 'sunflower')
  first('fern', 'Fern', 'fern')
  first('ripples', 'Raindrop ripples', 'ripples')
  first('swirling-sky', 'Swirling sky', 'swirling-sky')
  first('galaxy', 'Spiral galaxy', 'galaxy')
  first('river-delta', 'River delta', 'river-delta')
  first('dragonfly-wing', 'Dragonfly wing', 'dragonfly-wing')
  first('patterned-fish', 'Patterned fish', 'patterned-fish')
  first('snowflake', 'Snowflake', 'snowflake')
  first('fireflies', 'Fireflies', 'fireflies')

  // Branching: a tree grows level by level, then its branches spread wider.
  const branching = scene(
    'study-branching',
    'Branching',
    [place('br-sky', 'sky', at0), place('br-hills', 'hills', at0), place('br-meadow', 'meadow', at0), place('br-tree', 'branching-tree', { x: 860, y: 900, scale: 120 }, { p: { green: 0x3f6e2a, green2: 0x9aa83a } }), place('br-grass', 'grasses', at0)],
    { loop: false, duration: 12 },
  )
  branching.tracks.push(
    track('br-tree', 'p:growth', [
      [0, 0],
      [8, 100],
    ]),
    track('br-tree', 'p:angle', [
      [8, 26],
      [12, 34],
    ]),
  )

  // Flocking: the same birds, loose and scattered, then pulled into a tight flock.
  const flocking = scene(
    'study-flocking',
    'Flocking',
    [
      place('fl-sky', 'sky', at0),
      place('fl-clouds', 'clouds', at0),
      place('fl-hills', 'hills', at0),
      place('fl-meadow', 'meadow', at0),
      place('fl-field', 'wildflower-field', { x: 0, y: 600 }),
      place('fl-starlings', 'starlings', { x: 760, y: 190 }, { p: { count: 160 } }),
      place('fl-grass', 'grasses', at0),
    ],
    { duration: 12 },
  )
  flocking.tracks.push(
    track('fl-starlings', 'p:cohesion', [
      [0, 10],
      [6, 85],
      [12, 10],
    ]),
    track('fl-starlings', 'p:alignment', [
      [0, 15],
      [6, 80],
      [12, 15],
    ]),
  )

  // Entropy: the seed head lets go and its seeds spread out; order becomes disorder.
  const entropy = scene(
    'study-entropy',
    'Entropy',
    [place('en-sky', 'sky', at0), place('en-hills', 'hills', at0), place('en-meadow', 'meadow', at0), place('en-dandelion', 'dandelion', { x: 620, y: 900, scale: 140 }), place('en-grass', 'grasses', at0)],
    { loop: false, duration: 12 },
  )
  entropy.tracks.push(
    track('en-dandelion', 'p:time', [
      [1, 0],
      [11, 100],
    ]),
  )

  // Golden angle: two sunflowers. The right one's turn drifts off 137.5° and back.
  const golden = scene(
    'study-golden-angle',
    'Golden angle',
    [
      place('ga-sky', 'sky', at0),
      place('ga-hills', 'hills', at0),
      place('ga-meadow', 'meadow', at0),
      place('ga-left', 'sunflower', { x: 440, y: 960, scale: 88 }, {}, 'At 137.5°'),
      place('ga-right', 'sunflower', { x: 1070, y: 960, scale: 88 }, {}, 'Drifting'),
    ],
    { duration: 12 },
  )
  golden.tracks.push(
    track('ga-right', 'p:angle', [
      [0, 137.508],
      [2, 137.508],
      [6, 135],
      [8, 135],
      [11, 137.508],
    ]),
  )

  // Spiral growth: fiddleheads uncurl into fronds.
  const spiral = scene(
    'study-spiral',
    'Spiral growth',
    [
      place('sp-a', 'fern', { x: 430, y: 930, scale: 210 }),
      place('sp-b', 'fern', { x: 850, y: 940, scale: 175, mirror: 1 }),
      place('sp-c', 'fern', { x: 1200, y: 950, scale: 140 }),
    ],
    { loop: false, duration: 12, background: 0xe7e0cb },
  )
  for (const [id, delay] of [
    ['sp-a', 0],
    ['sp-b', 1.5],
    ['sp-c', 3],
  ] as const)
    spiral.tracks.push(
      track(id, 'p:unfurl', [
        [delay, 0],
        [delay + 8, 100],
      ]),
    )

  // Waves: rain on a pond. Longer waves, then short ones; the rings cross and interfere.
  const waves = scene('study-waves', 'Waves', [place('wa-pond', 'ripples', { x: 750, y: 520, scale: 165 })], { duration: 12, background: 0x1d3b45 })
  waves.tracks.push(
    track('wa-pond', 'p:wavelength', [
      [0, 30],
      [6, 56],
      [12, 30],
    ]),
  )

  // Flow and turbulence: the wind over a cottage stirs up into swirls and calms.
  const flow = scene(
    'study-flow',
    'Flow and turbulence',
    [
      place('fw-sky', 'swirling-sky', at0),
      place('fw-hills', 'hills', at0, { p: { far: 0x4a5a86, near: 0x2f4a5c } }),
      place('fw-meadow', 'meadow', at0, { p: { base: 0x34506a, light: 0x5d7894, deep: 0x16202e } }),
      place('fw-cottage', 'cottage', { x: 960, y: 540, scale: 60 }, { p: { roof: 0x242638, wall: 0xd7c8b6, glass: 0xffca55 } }),
      place('fw-grass', 'grasses', at0, { p: { light: 0x7da4ae, grass: 0x294957, deep: 0x1e1e38 } }),
    ],
    { duration: 12, engine: { p: { lightColor: 0xc9d4ff, shadowColor: 0x1d2148 } } },
  )
  flow.tracks.push(
    track('fw-sky', 'p:strength', [
      [0, 25],
      [6, 95],
      [12, 25],
    ]),
  )

  // Gravity and orbits: started a little slower than a circle, stars swing into arms.
  const orbits = scene('study-orbits', 'Gravity and orbits', [place('or-galaxy', 'galaxy', { x: 750, y: 500, scale: 115 })], { duration: 12, background: 0x0b0d1a })
  orbits.tracks.push(
    track('or-galaxy', 'p:speed', [
      [0, 100],
      [5, 70],
      [12, 100],
    ]),
  )

  // Erosion: rain cuts valleys and the river builds its delta into the sea.
  const erosion = scene('study-erosion', 'Erosion', [place('er-delta', 'river-delta', { x: 750, y: 500, scale: 150 })], { loop: false, duration: 12, background: 0xe9e2cf })
  erosion.tracks.push(
    track('er-delta', 'p:time', [
      [0, 0],
      [11, 100],
    ]),
  )

  // Cells: a pair of wings divides into more and more cells.
  const cells = scene(
    'study-cells',
    'Cells',
    [
      place('ce-fore', 'dragonfly-wing', { x: 800, y: 330, scale: 150, rotation: -7 }, {}, 'Forewing'),
      place('ce-hind', 'dragonfly-wing', { x: 780, y: 690, scale: 145, rotation: 7 }, { p: { shape: 1, width: 24 } }, 'Hindwing'),
    ],
    { loop: false, duration: 12, background: 0xdfe3d4 },
  )
  for (const id of ['ce-fore', 'ce-hind'])
    cells.tracks.push(
      track(id, 'p:divide', [
        [0, 0],
        [10, 100],
      ]),
    )

  // Animal patterns: two fish start plain; spots form on one and stripes on the other.
  scene(
    'study-patterns',
    'Animal patterns',
    [
      place('pa-spots', 'patterned-fish', { x: 560, y: 330, scale: 110 }, { p: { formed: 0, speed: 120, stripes: 10 } }, 'Spots'),
      place('pa-stripes', 'patterned-fish', { x: 940, y: 700, scale: 110, mirror: 1 }, { p: { formed: 0, speed: 120, stripes: 75, base: 0xd9d2c0, mark: 0x2b2533 } }, 'Stripes'),
    ],
    { loop: false, duration: 12, background: 0x2f5d6b },
  )

  // Crystals: three snowflakes grow at three temperatures: a plate, needles and a star.
  const crystals = scene(
    'study-crystals',
    'Crystals',
    [
      place('cr-plate', 'snowflake', { x: 330, y: 520, scale: 70 }, { p: { temp: -2, humid: 30 } }, '−2 °C'),
      place('cr-needle', 'snowflake', { x: 760, y: 470, scale: 80 }, { p: { temp: -6, humid: 60 } }, '−6 °C'),
      place('cr-star', 'snowflake', { x: 1180, y: 540, scale: 85 }, { p: { temp: -15, humid: 75 } }, '−15 °C'),
    ],
    { loop: false, duration: 12, background: 0x16223a },
  )
  for (const id of ['cr-plate', 'cr-needle', 'cr-star'])
    crystals.tracks.push(
      track(id, 'p:growth', [
        [0, 0],
        [10, 100],
      ]),
    )

  // Synchrony: fireflies over a dark meadow fall into step by themselves.
  scene(
    'study-synchrony',
    'Synchrony',
    [
      place('sy-meadow', 'meadow', at0, { p: { base: 0x1c2a2c, light: 0x2c4040, deep: 0x0b1014, horizon: 55 }, mods: { flecks: false } }),
      place('sy-flies', 'fireflies', { x: 750, y: 440 }, { p: { count: 90, w: 1300, h: 380, size: 10, halo: 85 } }),
      place('sy-grass', 'grasses', at0, { p: { light: 0x3a5a4c, grass: 0x1c3328, deep: 0x080c10, start: 80 }, mods: { seeds: false } }),
    ],
    { loop: false, duration: 16, background: 0x0d1322 },
  )
}
