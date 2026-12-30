// Spiral growth: a fern frond grows from a tight logarithmic coil. Its curvature
// rises toward the tip so the coil keeps its shape as it unrolls; each turn is a
// scaled copy of the last.
import { group, num, pct, pigment, type Section, type Settings } from '../../fields.ts'
import { clamp, cos, mix, sin, tint, type Brush, type XY } from '../../marks/brush.ts'
import type { Kind } from '../kind.ts'

const sections: Section[] = [
  group(
    'Spiral growth',
    [pct('rate', 'Growth rate', 55), num('turns', 'Turns', 2.6, 0.5, 5, '', 0.05, 0, 8), pct('tight', 'Tightness', 55), pct('unfurl', 'Unfurled', 45)],
    undefined,
    { topic: 'spiral' },
  ),
  group('Fronds', [
    num('fronds', 'Fronds', 3, 1, 7),
    num('length', 'Length', 380, 80, 800),
    num('pinnae', 'Leaflets', 22, 6, 40),
    pct('stagger', 'Different ages', 45),
    pigment('green', 'Green', 0x6f9e32),
    pigment('light', 'Young green', 0xb7cf55),
    pigment('stem', 'Stem', 0x55602a),
  ]),
  group('Fuzz', [pct('fuzz', 'Amount', 60), pigment('scales', 'Scales', 0x8b6b3d)], 'fuzz'),
  group('Wind', [pct('sway', 'Sway', 50, 200)], 'wind'),
]

interface Point {
  x: number
  y: number
  a: number
  s: number
  coil: number // 0 on the open stem, rising to 1 deep in the coil
}
// The rachis: a gentle arch, then a logarithmic coil with exactly `turns` turns.
function rachis(L: number, u: number, turns: number, b: number, a0: number, side: number, x0: number) {
  const Lc = L * (1 - u),
    Lu = L - Lc
  const shrink = Math.exp(-2 * Math.PI * turns * b)
  const S = Lc / Math.max(1e-4, 1 - shrink) // arc length from the coil's start to its center
  const steps = 140
  const ds = L / steps
  const pts: Point[] = []
  let x = x0,
    y = 0,
    a = a0
  for (let i = 0; i <= steps; i++) {
    const s = i * ds
    pts.push({ x, y, a, s, coil: s <= Lu ? 0 : (s - Lu) / Math.max(Lc, 1e-4) })
    let k: number
    if (s < Lu) k = (0.55 / L) * side * (0.4 + u) // the open part arches gently
    else k = (side * 1) / (b * Math.max(S - (s - Lu), S * shrink)) // κ = 1 / (b · distance to center)
    a += k * ds
    x += cos(a) * ds
    y += sin(a) * ds
  }
  return pts
}

export function paintFern(b: Brush, s: Settings) {
  const p = s.p
  const n = Math.round(p.fronds)
  const r = b.fork(11)
  const bSpiral = 0.34 - (p.tight / 100) * 0.27
  b.relief = 0.55
  for (let f = 0; f < n; f++) {
    const mid = (n - 1) / 2
    const age = n === 1 ? 0 : (f - mid) / Math.max(1, mid)
    const u = clamp(p.unfurl / 100 - age * (p.stagger / 100) * 0.35 + (r() - 0.5) * 0.05)
    // Growth rate: how quickly the frond lengthens as it opens.
    const grow = 0.35 + 0.65 * Math.pow(u, 1.6 - (p.rate / 100) * 1.3)
    const L = p.length * grow * (0.85 + r() * 0.3)
    const side = f % 2 ? -1 : 1
    const lean = (n === 1 ? 0 : (f - mid) * 0.22) + (r() - 0.5) * 0.15
    const pts = rachis(L, u, p.turns, bSpiral, -Math.PI / 2 + lean, side, (f - mid) * 22)
    // Leaflets: full grown on the open stem, small and tucked in on the coil.
    const count = Math.round(p.pinnae)
    for (let k = 1; k < count; k++) {
      const t = k / count
      const pt = pts[Math.round(t * (pts.length - 1))]
      const open = 1 - clamp(pt.coil * 1.6)
      const along = Math.pow(sin(Math.PI * Math.min(1, t * 1.08)), 0.8)
      const len = L * 0.2 * along * (0.15 + 0.85 * open) * (0.6 + 0.4 * grow)
      if (len < 2) continue
      b.motion = t * t * 14 * (p.sway / 50)
      for (const dir of [-1, 1]) {
        const base = pt.a + dir * (Math.PI / 2 - 0.45 + (1 - open) * 0.9)
        const curl = -dir * side * 0.012 * (1 + (1 - open) * 4)
        let x = pt.x,
          y = pt.y,
          a = base
        const lobes = Math.max(3, Math.round(len / 5))
        const step = len / lobes
        const col0 = mix(p.green, p.light, clamp(pt.coil * 0.9 + (1 - t) * 0.1))
        for (let j = 0; j < lobes; j++) {
          const w = (1 - j / lobes) * step * 1.05 + 1
          a += curl * step
          x += cos(a) * step
          y += sin(a) * step
          const col = tint(col0, (r() - 0.5) * 0.18 + (dir < 0 ? -0.06 : 0.04))
          b.dab(x, y, w, w * 0.55, a + dir * 0.9, col, 0.97, 2)
        }
      }
    }
    // The stem over the leaflets, thicker at the base.
    const line: XY[] = pts.map((q) => [q.x, q.y])
    for (let i = 1; i < line.length; i++) {
      const t = i / line.length
      b.motion = t * t * 14 * (p.sway / 50)
      const w = 6.5 * (1 - t * 0.7) * (0.6 + 0.4 * grow)
      const col = mix(p.stem, p.light, pts[i].coil * 0.6)
      b.line(...line[i - 1], ...line[i], w, col)
      if (s.mods.fuzz && r() < (p.fuzz / 100) * (0.25 + pts[i].coil)) {
        const q = pts[i]
        b.dab(q.x + (r() - 0.5) * w * 2, q.y + (r() - 0.5) * w * 2, w * 0.5, w * 0.22, q.a + r(), p.scales, 0.8)
      }
    }
  }
}

export const fern: Kind = {
  id: 'fern',
  name: 'Unfurling fern',
  category: 'Plants',
  topics: ['spiral'],
  frame: 'local',
  sections,
  paint: paintFern,
}
