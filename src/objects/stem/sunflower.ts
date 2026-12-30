// Golden angle packing: each new seed turns 137.5° from the one before. Only that
// angle packs them evenly; a little off and the seeds line up in spokes and gaps.
import { choice, group, num, pct, pigment, type Section, type Settings } from '../../fields.ts'
import { clamp, cos, mix, sin, tint, type Brush } from '../../marks/brush.ts'
import type { Kind } from '../kind.ts'

const sections: Section[] = [
  group(
    'Golden angle',
    [
      num('angle', 'Turn angle', 137.508, 130, 145, '°', 0.001, 0, 360),
      num('count', 'Seeds', 700, 10, 2500, '', 1, 1, 5000),
      num('spacing', 'Spacing', 6, 1.5, 12, '', 0.05, 0.5, 30),
      pct('petal', 'Petal size', 100, 250),
    ],
    undefined,
    { topic: 'golden-angle' },
  ),
  group('Flower', [
    num('petals', 'Petals', 34, 0, 89),
    pigment('yellow', 'Petals', 0xf6b318),
    pigment('yellow2', 'Petal light', 0xffe066),
    pigment('disk', 'Seeds', 0x9a5f26),
    pigment('disk2', 'Young seeds', 0xd6a640),
    pigment('gap', 'Between seeds', 0x1c0e07),
  ]),
  group('Stem and leaves', [num('height', 'Height', 420, 0, 900), num('leaves', 'Leaves', 4, 0, 10), pigment('stem', 'Green', 0x4b6b25)], 'stem'),
  group('Look', [choice('face', 'Facing', ['Toward us', 'Turned a little']), pct('droop', 'Droop', 10)]),
  group('Wind', [pct('sway', 'Sway', 40, 200)], 'wind'),
]
const golden = (2 * Math.PI) / ((1 + Math.sqrt(5)) / 2) ** 2

export function paintSunflower(b: Brush, s: Settings) {
  const p = s.p
  const r = b.fork(3)
  const H = s.mods.stem ? p.height : 0
  const n = Math.round(p.count)
  const c = p.spacing
  const R = c * Math.sqrt(n) + c
  const squash = p.face === 1 ? 0.78 : 1
  const tiltA = p.face === 1 ? 0.18 : 0
  const hx = H * (p.droop / 100) * 0.35,
    hy = -H
  const at = (u: number, v: number): [number, number] => {
    const x = u,
      y = v * squash
    return [hx + x * cos(tiltA) - y * sin(tiltA), hy + x * sin(tiltA) + y * cos(tiltA)]
  }
  // Stem and leaves.
  if (s.mods.stem && H > 0) {
    b.relief = 0.5
    const steps = 14
    const pts: [number, number][] = []
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      pts.push([hx * t * t, -H * t])
    }
    for (let i = 1; i < pts.length; i++) {
      b.motion = (i / steps) ** 2 * 10 * (p.sway / 40)
      b.line(...pts[i - 1], ...pts[i], c * 3.2 * (1.1 - (i / steps) * 0.4), mix(p.stem, 0x1d2c12, 0.25))
      b.line(pts[i - 1][0] - 2, pts[i - 1][1], pts[i][0] - 2, pts[i][1], c * 1.1, tint(p.stem, 0.25), 0.8)
    }
    for (let k = 0; k < p.leaves; k++) {
      const t = 0.18 + (k / Math.max(1, p.leaves)) * 0.62
      const side = k % 2 ? 1 : -1
      const [x, y] = [hx * t * t, -H * t]
      const L = R * (0.75 - t * 0.3)
      b.motion = t * t * 10 * (p.sway / 40)
      for (let j = 0; j < 9; j++) {
        const u = j / 8
        const w = sin(u * Math.PI) * L * 0.36
        const lx = x + side * L * u,
          ly = y + L * 0.25 * u * u - L * 0.12 * u
        b.dab(lx, ly, L * 0.13, w, side > 0 ? 0.3 : -0.3, tint(p.stem, (r() - 0.5) * 0.25 + 0.05 - u * 0.1), 0.95)
      }
      b.line(x, y, x + side * L, y + L * 0.13, 1.6, tint(p.stem, 0.35), 0.7)
    }
  }
  b.motion = 10 * (p.sway / 40)
  b.relief = 0.6
  // Ray petals behind the disk, also placed at golden-angle turns.
  const P = Math.round(p.petals)
  const pl = R * 0.62 * (p.petal / 100)
  for (let layer = 0; layer < 2; layer++)
    for (let i = 0; i < P; i++) {
      const a = i * golden + layer * 0.21 + r() * 0.08
      const len = pl * (0.85 + r() * 0.3) * (layer ? 0.9 : 1)
      const d = R + len * 0.42
      const [x, y] = at(cos(a) * d, sin(a) * d)
      const col = mix(p.yellow, p.yellow2, r() * 0.7 + (layer ? 0.2 : 0) - sin(a) * 0.15)
      b.dab(x, y, len * 0.55, len * 0.17, Math.atan2(sin(a) * squash, cos(a)) + tiltA, tint(col, layer ? 0 : -0.15), 1, 2)
    }
  // The disk: seed n sits at angle n·θ and radius c·√n.
  b.relief = 0.66
  const [cx, cy] = at(0, 0)
  b.dab(cx, cy, R * 1.03, R * 1.03 * squash, tiltA, p.gap)
  const theta = (p.angle * Math.PI) / 180
  // Each seed is a small lozenge pointing out from the center, lit on one side, with
  // dark showing between seeds: wherever they fail to pack, the gaps show.
  for (let i = 1; i <= n; i++) {
    const rad = c * Math.sqrt(i)
    const a = i * theta
    const [x, y] = at(cos(a) * rad, sin(a) * rad)
    const young = clamp(1 - rad / R) ** 1.6
    const col = tint(mix(p.disk, p.disk2, young + (r() - 0.5) * 0.15), (r() - 0.5) * 0.1)
    const size = c * 0.44
    const dir = Math.atan2(sin(a) * squash, cos(a)) + tiltA
    b.dab(x, y, size * 1.08, size * 0.8 * squash, dir, col, 1, 0)
    b.dab(x - cos(dir) * size * 0.25 - size * 0.12, y - sin(dir) * size * 0.25 - size * 0.18, size * 0.42, size * 0.24, dir, tint(col, 0.45), 0.85)
  }
}

export const sunflower: Kind = {
  id: 'sunflower',
  name: 'Sunflower',
  category: 'Flowers',
  topics: ['golden-angle'],
  frame: 'local',
  sections,
  paint: paintSunflower,
}
