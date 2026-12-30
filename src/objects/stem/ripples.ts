// Waves: raindrops start rings that travel outward and fade. Where rings from two
// drops meet, their heights add: crests on crests grow, crests on troughs cancel.
import { group, num, pct, pigment, type Section, type Settings } from '../../fields.ts'
import { clamp, hash, mix, random, sin, tint, type Brush } from '../../marks/brush.ts'
import type { Kind, KindContext } from '../kind.ts'

const sections: Section[] = [
  group(
    'Waves',
    [
      num('wavelength', 'Wavelength', 34, 8, 120, '', 1, 2, 400),
      pct('height', 'Height', 70, 200),
      num('speed', 'Speed', 80, 5, 300, '/s', 1, 0, 1000),
      num('sources', 'Drops', 4, 1, 12, '', 1, 0, 40),
      pct('fade', 'Fading', 30),
    ],
    undefined,
    { topic: 'waves' },
  ),
  group('Pond', [
    num('w', 'Width', 900, 200, 2000),
    num('h', 'Depth', 360, 80, 1000),
    pigment('deep', 'Deep water', 0x183447),
    pigment('water', 'Water', 0x3f6e84),
    pigment('sky', 'Sky in the water', 0xbcd3db),
    pigment('glint', 'Glint', 0xfff3d6),
  ]),
  group('Falling drops', [pct('streak', 'Streaks', 70)], 'rain'),
]

interface Drop {
  x: number
  y: number
  at: number
  every: number
}
// Each source drips again and again, a whole number of times per loop.
function drops(p: Record<string, number>, seed: number, period: number): Drop[] {
  const r = random(hash('drops', seed))
  const out: Drop[] = []
  const n = Math.round(p.sources)
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2,
      d = Math.sqrt(r()) * 0.7
    const every = period / Math.max(1, Math.round(period / (2.4 + r() * 1.6)))
    out.push({ x: Math.cos(a) * d * p.w * 0.5, y: Math.sin(a) * d * p.h * 0.5, at: r() * every, every })
  }
  return out
}

export function paintRipples(b: Brush, s: Settings, ctx: KindContext) {
  const p = s.p
  const period = Math.max(1, ctx.duration)
  const list = drops(p, b.seed, period)
  const k = (2 * Math.PI) / p.wavelength
  const fade = 0.15 + (p.fade / 100) * 1.6
  const amp = p.height / 100
  const squash = p.h / p.w
  // Water height at a point: every drop's ring packet, added up.
  const height = (x: number, y: number) => {
    let h = 0
    for (const d of list) {
      let e = (ctx.time - d.at) % d.every
      if (e < 0) e += d.every
      const front = p.speed * e
      const dx = x - d.x,
        dy = (y - d.y) / squash
      const rr = Math.hypot(dx, dy)
      const behind = front - rr
      if (behind < -p.wavelength) continue
      const packet = Math.exp(-((behind - p.wavelength * 1.2) ** 2) / (2 * (p.wavelength * 1.6) ** 2))
      h += amp * Math.exp(-fade * e) * packet * sin(k * behind) * (1 / Math.sqrt(1 + rr / 60))
    }
    return h
  }
  b.relief = 0
  b.motion = 0
  const r = random(hash('pond', b.seed))
  const sx = 5.5,
    sy = 4
  const hw = p.w / 2,
    hh = p.h / 2
  for (let y = -hh; y <= hh; y += sy)
    for (let x = -hw; x <= hw; x += sx) {
      const jx = x + (r() - 0.5) * sx,
        jy = y + (r() - 0.5) * sy
      const edge = (jx / hw) ** 2 + (jy / hh) ** 2
      if (edge > 1) continue
      const h = height(jx, jy)
      const gx = (height(jx + 2, jy) - h) / 2,
        gy = (height(jx, jy + 2) - h) / 2
      // Slopes facing us reflect the bright sky; slopes facing away show the deep water.
      const tilt = clamp(0.5 - gy * 9 + gx * 2)
      const depth = clamp(0.35 + jy / p.h + edge * 0.3)
      const calm = mix(p.water, p.deep, depth * 0.8)
      let col = mix(calm, p.sky, clamp((tilt - 0.5) * 2.2 + 0.12 + (1 - depth) * 0.25))
      col = mix(col, p.deep, clamp((0.5 - tilt) * 2.4))
      if (tilt > 0.78) col = mix(col, p.glint, clamp((tilt - 0.78) * 4))
      const len = sx * (1.1 + r() * 0.5)
      b.dab(jx, jy, len, sy * 0.62, Math.atan2(gy, 1) * 0.6 + (r() - 0.5) * 0.08, tint(col, (r() - 0.5) * 0.06), clamp(1.4 - edge * 1.2))
    }
  // A falling drop, just before it lands.
  if (s.mods.rain)
    for (const d of list) {
      let e = (ctx.time - d.at) % d.every
      if (e < 0) e += d.every
      const before = d.every - e
      if (before > 0.35) continue
      const fall = before * 900
      b.relief = 0.1
      b.line(d.x, d.y - fall - 26, d.x, d.y - fall, 2.2, p.glint, (p.streak / 100) * 0.9)
    }
}

export const ripples: Kind = {
  id: 'ripples',
  name: 'Raindrop ripples',
  category: 'Water',
  topics: ['waves'],
  frame: 'local',
  sections,
  animated: () => true,
  paint: paintRipples,
}
