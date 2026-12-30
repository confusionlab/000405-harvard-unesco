// Gravity and orbits: every star falls around the heavy center on an ellipse. Inner
// stars go round faster. The ellipses are turned a little more the farther out
// they are, so stars crowd together along spiral arms while passing through them.
import { group, num, pct, pigment, type Section, type Settings } from '../../fields.ts'
import { clamp, cos, hash, mix, random, sin, type Brush } from '../../marks/brush.ts'
import type { Kind, KindContext } from '../kind.ts'

const sections: Section[] = [
  group(
    'Gravity and orbits',
    [
      pct('mass', 'Mass', 60, 300),
      num('distance', 'Distance', 380, 60, 900),
      pct('speed', 'Starting speed', 80, 140),
      num('bodies', 'Bodies', 2600, 50, 8000, '', 1, 1, 20000),
      pct('trails', 'Trails', 40),
    ],
    undefined,
    { topic: 'orbits' },
  ),
  group('Shape', [num('arms', 'Arms', 2, 1, 6), num('twist', 'Twist', 1.3, 0, 3, '', 0.01), num('tilt', 'Tilt', 35, 0, 80, '°')]),
  group('Light', [pigment('core', 'Core', 0xffe2a0), pigment('arm', 'Arms', 0xa9c2ff), pigment('young', 'Young stars', 0xe9f1ff), pct('shine', 'Shine', 75)]),
  group('Dust', [pct('dust', 'Amount', 50), pigment('dustColor', 'Dust', 0x3a2a3c)], 'dust'),
]

export function paintGalaxy(b: Brush, s: Settings, ctx: KindContext) {
  const p = s.p
  const R = p.distance
  const n = Math.round(p.bodies)
  const cosTilt = cos((p.tilt * Math.PI) / 180)
  const r = random(hash('galaxy', b.seed))
  const v = p.speed / 100
  // Started slower or faster than a circular orbit, a star swings in and out.
  const eBase = clamp(Math.abs(1 - v * v), 0, 0.85)
  const GM = p.mass / 60
  const trail = Math.round((p.trails / 100) * 8)
  b.relief = 0
  b.motion = 0
  // A soft bright bulge at the center.
  b.emit = 0.6
  for (let k = 0; k < 6; k++) {
    const rad = R * (0.07 + k * 0.035)
    b.dab(0, 0, rad, rad * cosTilt, 0, mix(p.core, 0xffffff, k / 8), 0.22)
  }
  for (let i = 0; i < n; i++) {
    // Most stars live near the center; the disk thins outward.
    const a = R * (0.04 + 0.96 * Math.pow(r(), 1.35))
    const arm = Math.floor(r() * p.arms)
    const omega = (arm * 2 * Math.PI) / p.arms + p.twist * Math.PI * (a / R) + (r() - 0.5) * 0.16
    const e = clamp(eBase * (0.6 + r() * 0.8) + (1 - a / R) * 0.05, 0, 0.9)
    // Kepler: mean motion n = √(GM/a³), scaled to scene units.
    const nMean = 0.9 * Math.sqrt(GM) * Math.pow(a / 200, -1.5)
    const M0 = r() * Math.PI * 2
    const young = r()
    const bright = 0.35 + 0.65 * r() ** 2
    let E = 0
    const at = (t: number) => {
      const M = M0 + nMean * t
      E = M
      for (let k = 0; k < 4; k++) E -= (E - e * sin(E) - M) / (1 - e * cos(E))
      const ox = a * (cos(E) - e),
        oy = a * Math.sqrt(1 - e * e) * sin(E)
      const x = ox * cos(omega) - oy * sin(omega),
        y = ox * sin(omega) + oy * cos(omega)
      return [x, y * cosTilt] as const
    }
    const [x, y] = at(ctx.time)
    // Stars linger far out on their ellipses, where neighbours crowd: the arms.
    const crowd = (1 - cos(E)) / 2
    const inner = clamp(1 - a / (R * 0.35))
    const col = mix(mix(p.core, mix(p.arm, p.young, young), crowd), p.core, inner)
    const glow = bright * (0.45 + 0.55 * crowd)
    const size = 1.1 + glow * 2.4
    b.emit = (p.shine / 100) * glow
    b.dab(x, y, size, size, 0, col, 0.4 + glow * 0.6)
    for (let k = 1; k <= trail; k++) {
      const [tx, ty] = at(ctx.time - k * 0.09)
      b.dab(tx, ty, size * (1 - k / (trail + 2)), size * 0.7 * (1 - k / (trail + 2)), 0, col, (0.4 * (trail + 1 - k)) / (trail + 1))
    }
    // Dust lanes trail the inner edge of the arms.
    if (s.mods.dust && r() < (p.dust / 100) * 0.5 && a > R * 0.12 && crowd > 0.55) {
      b.emit = 0
      const [dx, dy] = [x * 0.96, y * 0.96]
      b.dab(dx, dy, 3 + r() * 4, 1.2 + r() * 1.5, Math.atan2(dy, dx) + Math.PI / 2, p.dustColor, 0.22)
    }
  }
  b.emit = 0
}

export const galaxy: Kind = {
  id: 'galaxy',
  name: 'Spiral galaxy',
  category: 'Space',
  topics: ['orbits'],
  frame: 'local',
  sections,
  animated: () => true,
  paint: paintGalaxy,
}
