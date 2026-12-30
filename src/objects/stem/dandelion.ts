// Entropy, with the golden angle: the seed head is packed in perfect order, each seed
// turned 137.5° from the last. Released seeds wander off in every direction and never
// come back together: order gives way to disorder as time goes on.
import { group, num, pct, pigment, type Section, type Settings } from '../../fields.ts'
import { clamp, cos, hash, mix, random, sin, tint, type Brush } from '../../marks/brush.ts'
import type { Kind, KindContext } from '../kind.ts'

const sections: Section[] = [
  group(
    'Entropy',
    [
      pct('disorder', 'Order → disorder', 55),
      pct('energy', 'Energy', 60, 200),
      pct('spread', 'Spread', 55, 150),
      pct('time', 'Time', 45),
    ],
    undefined,
    { topic: 'entropy' },
  ),
  group('Seed head', [num('count', 'Seeds', 160, 20, 400), num('radius', 'Size', 62, 20, 160)], undefined, { topic: 'golden-angle' }),
  group('Plant', [num('height', 'Stem', 300, 0, 700), pigment('seed', 'Seeds', 0xf7f2e4), pigment('core', 'Seed bodies', 0x8a6a3a), pigment('stem', 'Stem', 0x6b7d3b)]),
  group('Keep drifting', [num('drift', 'Speed', 6, 0, 30, '%/s')], 'drift', { off: true }),
  group('Wind', [pct('sway', 'Sway', 40, 200)], 'wind'),
]
const golden = (2 * Math.PI) / ((1 + Math.sqrt(5)) / 2) ** 2

// One pappus: a fine stalk with a star of filaments, seen from the side.
function pappus(b: Brush, x: number, y: number, a: number, len: number, col: number, core: number, op: number) {
  const ux = cos(a),
    uy = sin(a)
  b.line(x, y, x + ux * len * 0.72, y + uy * len * 0.72, Math.max(0.8, len * 0.03), tint(col, -0.2), op * 0.85)
  const tx = x + ux * len * 0.72,
    ty = y + uy * len * 0.72
  // The parachute: fine filaments fanning out from the top of the stalk.
  for (let k = 0; k < 9; k++) {
    const f = a + (k - 4) * 0.27
    const l = len * (0.36 + 0.06 * Math.abs(k - 4) * 0.25)
    b.line(tx, ty, tx + cos(f) * l, ty + sin(f) * l, Math.max(0.6, len * 0.026), col, op * 0.9)
  }
  b.dab(x, y, len * 0.07, len * 0.035, a, core, op)
}

export function paintDandelion(b: Brush, s: Settings, ctx: KindContext) {
  const p = s.p
  const H = p.height
  const R = p.radius
  const hx = 0,
    hy = -H
  let time = p.time / 100
  if (s.mods.drift) time += (ctx.time * p.drift) / 100
  // Stem.
  b.relief = 0.45
  if (H > 0) {
    const steps = 12
    for (let i = 1; i <= steps; i++) {
      const t0 = (i - 1) / steps,
        t1 = i / steps
      b.motion = t1 * t1 * 9 * (p.sway / 40)
      const bend = (t: number) => sin(t * 2.2) * H * 0.04
      b.line(bend(t0), -H * t0, bend(t1), -H * t1, 4.2 - t1 * 1.6, p.stem)
    }
  }
  b.motion = 9 * (p.sway / 40)
  b.dab(hx, hy, R * 0.16, R * 0.14, 0, tint(p.core, -0.3))
  const n = Math.round(p.count)
  const released = p.disorder / 100
  const rr = random(hash('dandelion', b.seed))
  const order: number[] = []
  for (let i = 0; i < n; i++) order.push(rr())
  // Seeds on a sphere, spaced by the golden angle; the ones turned away are fainter.
  for (let i = 0; i < n; i++) {
    const z = 1 - (2 * (i + 0.5)) / n
    const ring = Math.sqrt(1 - z * z)
    const phi = i * golden
    const dx = ring * cos(phi),
      dy = z,
      dz = ring * sin(phi)
    const a = Math.atan2(dy, dx)
    const len = R * Math.hypot(dx, dy) * 0.92 + R * 0.08
    const front = 0.45 + 0.55 * clamp(dz * 0.5 + 0.5)
    const gone = order[i] < released
    if (!gone) {
      b.relief = 0.5
      pappus(b, hx + dx * R * 0.12, hy + dy * R * 0.12, a, len, mix(p.seed, 0xb8c4c8, 1 - front), p.core, 0.55 + 0.4 * front)
      continue
    }
    // A released seed: carried by the wind, jostled at random, never returning.
    const r = random(hash('seed', b.seed * 7919 + i))
    const leave = order[i] / Math.max(released, 1e-3) // who left first
    const t = clamp(time * 1.25 - leave * 0.25, 0, 4)
    if (t <= 0) {
      pappus(b, hx + dx * R * 0.12, hy + dy * R * 0.12, a, len, p.seed, p.core, 0.9)
      continue
    }
    const energy = p.energy / 100,
      spread = p.spread / 100
    let x = hx + dx * R,
      y = hy + dy * R
    // Wind, then a random walk whose reach grows like the square root of time.
    x += t * energy * 520 * (0.6 + r() * 0.8)
    y -= t * energy * 160 * (r() - 0.25)
    const walk = Math.sqrt(t) * spread * 260
    let wx = 0,
      wy = 0
    for (let k = 1; k <= 4; k++) {
      const f = r() * 6 + k
      wx += sin(t * f + r() * 6.28) / k
      wy += cos(t * f * 0.8 + r() * 6.28) / k
    }
    x += wx * walk * 0.6 + (r() - 0.5) * walk
    y += wy * walk * 0.45 + (r() - 0.5) * walk * 0.7
    const tumble = -Math.PI / 2 + sin(t * (2 + r() * 3) + r() * 6) * 0.6
    b.relief = 0.2
    b.motion = 0
    pappus(b, x, y, tumble, R * (0.55 + r() * 0.2), p.seed, p.core, 0.95)
  }
}

export const dandelion: Kind = {
  id: 'dandelion',
  name: 'Dandelion',
  category: 'Flowers',
  topics: ['entropy', 'golden-angle'],
  frame: 'local',
  sections,
  animated: (s) => !!s.mods.drift,
  paint: paintDandelion,
}
