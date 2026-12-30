// Fieldwork's painters, carried over as 2D kinds. Their look is the starting point
// for the editor's own objects.
import { choice, group, num, pct, pigment, type Field, type Section } from '../../fields.ts'
import type { Brush } from '../../marks/brush.ts'
import type { Kind } from '../kind.ts'
import { sky, clouds, hills, meadow, grass, wildflowers } from './land.ts'
import { bloom, groveTree } from './botany.ts'
import { cottage, fence, fox } from './subjects.ts'
import { starlings } from './starlings.ts'

const count = (v: number, max: number) => num('count', 'Count', v, 1, max, '', 1, 1, max * 2)
const marks = group('Broken color', [pct('flecks', 'Coverage', 68), pct('contrast', 'Variation', 65)], 'flecks')
const sway = (v = 65) => group('Wind', [pct('sway', 'Sway', v, 200)], 'wind')
const pos = (x: number, y: number): Field[] => [
  num('cx', 'Position X', x, 0, 100, '%', 0.1, -50, 150),
  num('cy', 'Position Y', y, 0, 100, '%', 0.1, -50, 150),
]
// Scale flexibility by the object's own sway, and set how much it stands out.
export function wrap(paint: (b: Brush) => void, relief: number) {
  return (b: Brush) => {
    b.relief = relief
    paint(b)
    const sway = b.m.wind === false ? 0 : (b.p.sway ?? 100) / 100
    if (sway !== 1) for (let i = 8; i < b.n * 12; i += 12) b.buffer[i] *= sway
  }
}
export const flowerForms = ['Poppy', 'Daisy', 'Golden bloom', 'Cornflower']
const flowerSections: Section[] = [
  group('Bloom', [
    choice('form', 'Form', flowerForms),
    num('radius', 'Size', 30, 3, 90, '', 1, 1, 200),
    pct('variance', 'Variation', 65),
    num('petals', 'Petals', 6, 3, 32, '', 1, 2, 80),
    pct('tilt', 'Tilt', 54),
    pigment('light', 'Light', 0xff5530),
    pigment('base', 'Petals', 0xd11d0f),
    pigment('ink', 'Center', 0x241826),
  ]),
  group('Stem and leaves', [num('height', 'Length', 186, 10, 400), num('leaves', 'Leaves', 5, 0, 14), pigment('stem', 'Foliage', 0x25432d)], 'stems'),
  group('Pollen', [pct('pollen', 'Amount', 74), pigment('gold', 'Pollen', 0xffce45)], 'pollen'),
  marks,
  sway(),
]
export const treeTypes = ['Orchard', 'Oak', 'Poplar', 'Fir', 'Weeping willow']

export const fieldworkKinds: Kind[] = [
  {
    id: 'sky',
    name: 'Sky',
    category: 'Land and sky',
    frame: 'scene',
    sections: [
      group('Sky', [pigment('zenith', 'Zenith', 0x416f9c), pigment('haze', 'Horizon', 0xffe9c1), num('fade', 'Horizon height', 39, 10, 100, '%')]),
      group('Sunlight', [...pos(19, 19), pct('glow', 'Radiance', 52), num('sun', 'Disk radius', 0, 0, 130), pigment('sunColor', 'Sun', 0xffe8a3)], 'sun'),
      marks,
    ],
    paint: wrap(sky, 0),
  },
  {
    id: 'clouds',
    name: 'Clouds',
    category: 'Land and sky',
    frame: 'scene',
    sections: [
      group('Clouds', [
        count(7, 28),
        pct('size', 'Volume', 86, 200),
        num('altitude', 'Cloud line', 21, 0, 60, '%'),
        pct('spread', 'Spread', 75),
        pigment('white', 'Sunlit', 0xfff2d7),
        pigment('shadow', 'Shade', 0x9caeba),
      ]),
      marks,
    ],
    paint: wrap(clouds, 0),
  },
  {
    id: 'hills',
    name: 'Rolling hills',
    category: 'Land and sky',
    frame: 'scene',
    sections: [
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
    paint: wrap(hills, 0.12),
  },
  {
    id: 'meadow',
    name: 'Meadow',
    category: 'Land and sky',
    frame: 'scene',
    sections: [
      group('Meadow', [
        num('horizon', 'Horizon', 39, 13, 90, '%'),
        num('slope', 'Slope', -21, -160, 160),
        num('roll', 'Relief', 19, 0, 95),
        pigment('light', 'Sunlit', 0xc6bc3a),
        pigment('base', 'Grasses', 0x839223),
        pigment('deep', 'Undergrowth', 0x123628),
      ]),
      group('Fields of color', [pct('patch', 'Contrast', 84), num('freq', 'Frequency', 5, 1, 14)], 'patch'),
      marks,
    ],
    paint: wrap(meadow, 0.04),
  },
  {
    id: 'grass',
    name: 'Grasses',
    category: 'Plants',
    frame: 'scene',
    sections: [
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
      sway(65),
    ],
    paint: wrap(grass, 0.28),
  },
  {
    id: 'wildflowers',
    name: 'Wildflowers',
    category: 'Plants',
    frame: 'scene',
    sections: [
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
      sway(65),
    ],
    paint: wrap(wildflowers, 0.22),
  },
  {
    id: 'fence',
    name: 'Fence',
    category: 'Buildings',
    frame: 'scene',
    sections: [
      group('Fence', [num('line', 'Height', 40, 5, 95, '%'), num('posts', 'Posts', 27, 5, 65), num('length', 'Post size', 27, 5, 85), pigment('wood', 'Wood', 0x372d23)]),
      group('Rails', [num('rails', 'Rails', 2, 1, 5)], 'rails'),
    ],
    paint: wrap(fence, 0.55),
  },
  {
    id: 'flower',
    name: 'Flower',
    category: 'Plants',
    frame: 'local',
    sections: flowerSections,
    paint: wrap(bloom, 0.5),
  },
  {
    id: 'grove-tree',
    name: 'Grove tree',
    category: 'Trees',
    frame: 'local',
    sections: [
      group('Tree', [
        choice('species', 'Tree type', treeTypes),
        num('height', 'Height', 332, 60, 640),
        num('width', 'Crown width', 94, 16, 240),
        pigment('a', 'Leaves', 0x788428),
        pigment('b', 'Second leaves', 0xe9b72c),
      ]),
      group('Branching', [
        num('clearance', 'Clear trunk', 32, 12, 66, '%'),
        num('lean', 'Lean', 0, -40, 40, '%'),
        pct('bend', 'Crookedness', 46),
        pct('droop', 'Branch droop', 5),
        num('forks', 'Twig levels', 4, 1, 6),
        num('weight', 'Trunk width', 8, 1, 26),
        pigment('wood', 'Bark', 0x30292a),
      ], 'branches'),
      group('Canopy', [pct('density', 'Leaves', 69, 150), num('leaf', 'Leaf size', 5, 1, 16)], 'leaves'),
      group('Gilding', [pct('gild', 'Gold flecks', 32), pigment('foil', 'Leaf gold', 0xffd758)], 'gild'),
      group('Spiral ornaments', [num('coils', 'Spirals', 12, 1, 40), num('loopSize', 'Size', 14, 3, 42), pigment('thread', 'Thread', 0xffda7c)], 'spirals', { off: true }),
      sway(65),
    ],
    paint: wrap(groveTree, 0.9),
  },
  {
    id: 'cottage',
    name: 'Cottage',
    category: 'Buildings',
    frame: 'local',
    sections: [
      group('Cottage', [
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
    paint: wrap(cottage, 1),
  },
  {
    id: 'fox',
    name: 'Fox',
    category: 'Animals',
    frame: 'local',
    sections: [
      group('Fox', [num('length', 'Length', 142, 38, 320), pigment('fur', 'Coat', 0xc04413), pigment('cream', 'Bib and tail', 0xffe9bd), pigment('dark', 'Socks', 0x45251e)]),
      group('Brush tail', [pct('tail', 'Length', 93, 150), num('curl', 'Lift', 8, -34, 65)], 'tail'),
      marks,
    ],
    paint: wrap(fox, 0.8),
  },
  starlings,
]
