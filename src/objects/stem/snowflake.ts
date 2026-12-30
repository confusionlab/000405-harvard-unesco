// Crystals: a snowflake grows outward from a tiny hexagon of ice. Temperature
// decides its habit (thin plates, needles, or branching stars, as in Nakaya's
// diagram); humidity decides how fast the tips run ahead and how often they
// branch. Every arm meets the same weather on its fall, so the arms match.
// Randomness is how much each arm's own small surroundings differ.
import { group, num, pct, pigment, type Section, type Settings } from '../../fields.ts'
import { clamp, hash, mix, random, type Brush, type XY } from '../../marks/brush.ts'
import type { Kind } from '../kind.ts'

const sections: Section[] = [
  group(
    'Crystal',
    [
      num('temp', 'Temperature', -15, -30, -1, '°C', 0.5),
      pct('humid', 'Humidity', 70),
      num('arms', 'Symmetry', 6, 3, 12),
      pct('random', 'Randomness', 8),
      pct('growth', 'Growth', 100),
    ],
    undefined,
    { topic: 'crystals' },
  ),
  group('Ice', [
    num('size', 'Size', 300, 40, 900),
    num('thick', 'Thickness', 5, 1, 20, '', 0.5),
    pigment('ice', 'Ice', 0xeaf5ff),
    pigment('edge', 'Edges', 0x8fbfe6),
    pct('sparkle', 'Sparkle', 55),
  ]),
]

// Habits from Nakaya's diagram, by temperature: plates near -2 and -10 to -22,
// needles from -4 to -9, and fern-like stars around -15 when the air is wet.
function habit(t: number) {
  const bump = (c: number, w: number) => Math.exp(-(((t - c) / w) ** 2))
  return {
    plate: clamp(bump(-2, 1.4) + bump(-12, 2.5) * 0.8 + bump(-19, 2.5) * 0.8 + bump(-26, 4) * 0.6),
    needle: clamp(bump(-6.5, 2)),
    star: clamp(bump(-15, 2.6)),
  }
}

export function paintSnowflake(b: Brush, s: Settings) {
  const p = s.p
  const R = p.size
  const g = p.growth / 100
  const n = Math.round(p.arms)
  const wet = p.humid / 100
  const T = p.temp
  const rnd = p.random / 100
  const r = random(hash('snowflake', b.seed))
  // The weather on the way down, one entry per step of growth, shared by all arms.
  const STEPS = 48
  const weather = Array.from({ length: STEPS }, (_, k) => {
    const drift = Math.sin(k * 0.37 + r() * 0.5) * 2.5 + (r() - 0.5) * 1.5
    const h = habit(T + drift)
    const moist = clamp(wet + (r() - 0.5) * 0.3)
    return {
      // Branching needs wet air, and is strongest in the star habit.
      branch: r() < moist * (0.15 + 0.85 * h.star) * 0.55 + moist * h.plate * 0.12,
      plate: h.plate * (1 - moist * 0.6),
      reach: 0.25 + 0.75 * moist,
    }
  })
  // Needles barely branch and stay thin; plates stay short and wide.
  const h0 = habit(T)
  const tipReach = R * (1 - h0.plate * (1 - wet) * 0.45)
  const thick = p.thick * (1 - h0.needle * 0.5)
  const side = n === 6 ? Math.PI / 3 : Math.min(1.3, Math.max(0.6, (2 * Math.PI) / n))
  const ice = p.ice,
    edge = p.edge
  b.relief = 0.15
  b.motion = 0
  const sparkle = p.sparkle / 100
  const line = (x0: number, y0: number, x1: number, y1: number, w: number, glow: number) => {
    b.emit = sparkle * glow * 0.5
    b.line(x0, y0, x1, y1, w * 1.9, edge, 0.55)
    b.emit = sparkle * glow
    b.line(x0, y0, x1, y1, w, ice, 0.95)
  }
  const plate = (pts: XY[], amount: number) => {
    b.emit = sparkle * 0.25
    b.poly(pts, mix(edge, ice, 0.45), Math.max(1.5, R / 120), 0.35 + amount * 0.35)
  }
  // The first hexagon at the heart of the crystal.
  // Plate weather in dry air grows a broad hexagonal plate before any arms.
  const core = R * (0.07 + 0.1 * h0.plate + 0.4 * h0.plate * (1 - wet) ** 1.5)
  if (g > 0) {
    const c = core * Math.min(1, g * 6)
    const hex: XY[] = []
    for (let k = 0; k <= n; k++) hex.push([Math.cos((k / n) * Math.PI * 2) * c, Math.sin((k / n) * Math.PI * 2) * c])
    plate(hex, 1)
    for (let k = 0; k < n; k++) {
      line(hex[k][0], hex[k][1], hex[k + 1][0], hex[k + 1][1], thick * 0.5, 0.6)
      // Ridges and an inner rim, as on real plates.
      line(0, 0, hex[k][0], hex[k][1], thick * 0.3, 0.4)
      line(hex[k][0] * 0.62, hex[k][1] * 0.62, hex[k + 1][0] * 0.62, hex[k + 1][1] * 0.62, thick * 0.3, 0.4)
    }
  }
  for (let arm = 0; arm < n; arm++) {
    const ra = random(hash('arm', b.seed * 31 + arm))
    const own = () => 1 + (ra() - 0.5) * 2 * rnd
    const a = (arm / n) * Math.PI * 2 - Math.PI / 2 + (ra() - 0.5) * rnd * 0.25
    const ux = Math.cos(a),
      uy = Math.sin(a)
    const vx = -uy,
      vy = ux
    const at = (along: number, across: number): XY => [ux * along + vx * across, uy * along + vy * across]
    const tip = tipReach * g * own()
    // The spine.
    let last = core * 0.6
    for (let k = 0; ; k++) {
      const d = Math.min(tip, (tipReach * (k + 1)) / STEPS)
      if (d <= last) {
        if (d >= tip) break
        continue
      }
      const w = weather[Math.min(k, STEPS - 1)]
      const [x0, y0] = at(last, 0),
        [x1, y1] = at(d, 0)
      line(x0, y0, x1, y1, thick * (1 - (0.5 * k) / STEPS), 1)
      // Plate growth widens the arm into a flat, ridged blade.
      if (w.plate > 0.35 && ra() > rnd * 0.5) {
        const wide = thick * 2 + R * 0.07 * w.plate * own()
        plate([at(last, -wide * 0.7), at(d, -wide), at(d, wide), at(last, wide * 0.7)], w.plate)
      }
      last = d
      // A branch: a pair of side arms that keep growing as long as the crystal does.
      if (w.branch && k > 2 && ra() > rnd * 0.3) {
        const born = d / tipReach
        // Side arms stop where they would meet the next arm's, and shorten toward
        // the tip, so the star keeps a clean hexagonal outline.
        const room = Math.min(d * (n === 6 ? 0.8 : 0.6), (tip - d) * 1.1)
        const len = Math.min(room, Math.max(0, (g - born) * tipReach * w.reach * 0.75)) * own()
        if (len < thick) continue
        for (const sign of [-1, 1]) {
          const sa = sign * side + (ra() - 0.5) * rnd * 0.3
          const bx = Math.cos(sa),
            by = Math.sin(sa)
          const end = (l: number) => at(d + bx * l, by * l)
          const [ex, ey] = end(len * (sign > 0 ? 1 : own()))
          const [sx, sy] = at(d, 0)
          line(sx, sy, ex, ey, thick * 0.7, 0.85)
          // Wet air: the side arms branch again, parallel to the spine.
          if (wet > 0.45) {
            const twigs = Math.floor(len / (R * 0.07))
            for (let t = 1; t <= twigs; t++) {
              const f = t / (twigs + 1)
              const tl = Math.min(len * (1 - f) * 0.35 * (wet - 0.3), len * f * 0.5)
              if (tl < thick) continue
              const [px, py] = end(len * f)
              const [qx, qy] = [px + ux * tl, py + uy * tl]
              line(px, py, qx, qy, thick * 0.45, 0.7)
            }
          }
          // A small plate on the side arm in plate weather.
          if (w.plate > 0.5) {
            const [mx, my] = end(len * 0.5)
            plate(
              [
                [sx, sy],
                [mx + vx * thick * sign, my + vy * thick * sign],
                [ex, ey],
                [mx - vx * thick * sign, my - vy * thick * sign],
              ],
              w.plate * 0.6,
            )
          }
        }
      }
    }
    // Needles end in a sharp point; plates and stars end in a small hexagonal facet.
    if (tip > core) {
      const [tx, ty] = at(tip, 0)
      b.emit = sparkle * 0.6
      b.dab(tx, ty, thick * (0.8 - h0.needle * 0.4), thick * (0.6 - h0.needle * 0.3), a, ice, 0.9)
    }
  }
  b.emit = 0
}

export const snowflake: Kind = {
  id: 'snowflake',
  name: 'Snowflake',
  category: 'Water',
  topics: ['crystals'],
  frame: 'local',
  sections,
  paint: paintSnowflake,
}
