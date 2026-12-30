// Cells: a dragonfly wing is a membrane split into cells by veins. Each cell is
// the patch of wing closer to its own center than to any other (a Voronoi
// pattern). Relaxing the centers toward the middle of their cells evens the
// cells out; dividing adds centers one by one, so walls appear and split cells.
import { choice, group, num, pct, pigment, type Section, type Settings } from '../../fields.ts'
import { clamp, hash, mix, random, type Brush, type XY } from '../../marks/brush.ts'
import type { Kind } from '../kind.ts'

const sections: Section[] = [
  group(
    'Cells',
    [
      num('count', 'Cell count', 260, 20, 900, '', 1, 3, 2000),
      pct('even', 'Evenness', 60),
      num('wall', 'Wall thickness', 2.2, 0.4, 8, '', 0.1),
      pct('divide', 'Dividing', 100),
    ],
    undefined,
    { topic: 'cells' },
  ),
  group('Wing', [
    num('length', 'Length', 700, 150, 1400),
    pct('width', 'Width', 19, 60),
    choice('shape', 'Shape', ['Forewing', 'Hindwing']),
    num('veins', 'Long veins', 4, 0, 7),
  ]),
  group('Color', [
    pigment('membrane', 'Membrane', 0xd9e6e2),
    pigment('vein', 'Veins', 0x2a2119),
    pigment('stigma', 'Wing spot', 0x7a4219),
    pct('shimmer', 'Shimmer', 45),
  ]),
]

interface Wing {
  top(x: number): number
  bottom(x: number): number
  inside(x: number, y: number): boolean
}
function outline(L: number, W: number, hind: boolean): Wing {
  // x runs from the root (0) to the tip (L). The leading edge is nearly straight;
  // the trailing edge swells out and rounds into the tip.
  // Both edges curl in to meet at a rounded tip.
  const tip = (t: number) => (t > 0.86 ? 1 - Math.sqrt(Math.max(0, 1 - ((Math.min(t, 1) - 0.86) / 0.14) ** 2)) : 0)
  const meet = W * 0.12
  const top = (x: number) => {
    const t = x / L
    const edge = -W * (0.04 + 0.08 * Math.sin(Math.PI * Math.min(1, t)))
    return edge + (meet - edge) * tip(t)
  }
  const bottom = (x: number) => {
    const t = x / L
    const swell = hind ? Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)), 0.5) * (1.2 - 0.5 * t) : Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.08)), 0.8) * (1.12 - 0.3 * t)
    const edge = W * (0.12 + 0.88 * swell)
    return edge + (meet - edge) * tip(t)
  }
  return { top, bottom, inside: (x, y) => x > 0 && x < L && y > top(x) && y < bottom(x) }
}

// A grid of buckets so the nearest centers are found quickly.
function finder(points: XY[], cell: number) {
  const buckets = new Map<number, number[]>()
  const key = (i: number, j: number) => i * 4096 + j
  points.forEach(([x, y], k) => {
    const id = key(Math.floor(x / cell) + 2048, Math.floor(y / cell) + 2048)
    let list = buckets.get(id)
    if (!list) buckets.set(id, (list = []))
    list.push(k)
  })
  // The two nearest centers to (x, y).
  return (x: number, y: number) => {
    let a = -1,
      b = -1,
      da = Infinity,
      db = Infinity
    const ci = Math.floor(x / cell) + 2048,
      cj = Math.floor(y / cell) + 2048
    for (let ring = 1; ring <= 4; ring++) {
      for (let i = ci - ring; i <= ci + ring; i++)
        for (let j = cj - ring; j <= cj + ring; j++) {
          if (ring > 1 && Math.abs(i - ci) < ring && Math.abs(j - cj) < ring) continue
          for (const k of buckets.get(key(i, j)) ?? []) {
            const d = (points[k][0] - x) ** 2 + (points[k][1] - y) ** 2
            if (d < da) {
              b = a
              db = da
              a = k
              da = d
            } else if (d < db) {
              b = k
              db = d
            }
          }
        }
      if (b >= 0 && Math.sqrt(db) < (ring - 0.5) * cell) break
    }
    return [a, b, da, db] as const
  }
}

interface Cells {
  final: XY[]
  parent: Int32Array
  wing: Wing
}
const cache = new Map<string, Cells>()
function grow(p: Record<string, number>, seed: number): Cells {
  const L = p.length,
    W = (p.width / 100) * L
  const wing = outline(L, W, p.shape === 1)
  const r = random(hash('wing', seed))
  const n = Math.round(p.count)
  // Cells are smaller toward the root and along the leading edge, as in real wings.
  const density = (x: number, y: number) => {
    const t = x / L,
      across = clamp((y - wing.top(x)) / Math.max(1, wing.bottom(x) - wing.top(x)))
    return 1.8 - 0.9 * t - 0.6 * across
  }
  const inside = (): XY => {
    for (;;) {
      const x = r() * L,
        y = -W * 0.3 + r() * W * 1.4
      if (wing.inside(x, y) && r() * 1.8 < density(x, y)) return [x, y]
    }
  }
  const pts: XY[] = Array.from({ length: n }, inside)
  // Lloyd relaxation: move each center to the middle of its cell, weighted by density.
  const rounds = Math.round((p.even / 100) * 10)
  if (rounds) {
    const samples: XY[] = Array.from({ length: Math.min(40000, n * 40) }, () => {
      for (;;) {
        const x = r() * L,
          y = -W * 0.3 + r() * W * 1.4
        if (wing.inside(x, y)) return [x, y] as XY
      }
    })
    const spacing = Math.sqrt((L * W * 0.75) / n)
    for (let k = 0; k < rounds; k++) {
      const near = finder(pts, spacing)
      const sx = new Float64Array(n),
        sy = new Float64Array(n),
        sw = new Float64Array(n)
      for (const [x, y] of samples) {
        const [a] = near(x, y)
        if (a < 0) continue
        const w = density(x, y) ** 2
        sx[a] += x * w
        sy[a] += y * w
        sw[a] += w
      }
      for (let i = 0; i < n; i++) if (sw[i] > 0) pts[i] = [sx[i] / sw[i], sy[i] / sw[i]]
    }
  }
  // Division order: each new cell buds from the nearest cell that is already there.
  const order = pts.map((_, i) => i).sort(() => r() - 0.5)
  const final = order.map((i) => pts[i])
  const parent = new Int32Array(n).fill(-1)
  for (let i = 1; i < n; i++) {
    let best = 0,
      bd = Infinity
    for (let j = 0; j < i; j++) {
      const d = (final[i][0] - final[j][0]) ** 2 + (final[i][1] - final[j][1]) ** 2
      if (d < bd) {
        bd = d
        best = j
      }
    }
    parent[i] = best
  }
  return { final, parent, wing }
}

export function paintWing(b: Brush, s: Settings) {
  const p = s.p
  const key = JSON.stringify([p.count, p.even, p.length, p.width, p.shape, b.seed])
  let cells = cache.get(key)
  if (!cells) {
    if (cache.size > 6) cache.delete(cache.keys().next().value!)
    cells = grow(p, b.seed)
    cache.set(key, cells)
  }
  const { final, parent, wing } = cells
  const L = p.length,
    W = (p.width / 100) * L
  const n = final.length
  // How many cells exist so far; the newest one is still pulling away from its parent.
  const first = Math.min(n, 6)
  const grown = first + ((n - first) * p.divide) / 100
  const m = Math.min(n, Math.ceil(grown))
  const f = grown - Math.floor(grown) || 1
  const pts: XY[] = final.slice(0, m).map((q, i) => {
    if (i !== m - 1 || i < first || f >= 1) return q
    const from = final[parent[i]]
    const e = 0.04 + 0.96 * f
    return [from[0] + (q[0] - from[0]) * e, from[1] + (q[1] - from[1]) * e]
  })
  const ox = -L / 2,
    oy = -W * 0.4
  const r = random(hash('wing-paint', b.seed))
  b.motion = 0.15
  // The membrane: clear, with a thin-film shimmer that drifts along the wing.
  b.relief = 0
  const step = Math.max(5, L / 120)
  for (let x = step / 2; x < L; x += step)
    for (let y = wing.top(x); y < wing.bottom(x); y += step) {
      const t = x / L
      const film = 0.5 + 0.5 * Math.sin(t * 9 + y * 0.02 + r() * 0.6)
      const col = mix(p.membrane, mix(0xc9d9f2, 0xf0dcb8, film), (p.shimmer / 100) * 0.6)
      b.dab(ox + x + (r() - 0.5) * step * 0.4, oy + y, step * 0.85, step * 0.7, 0, col, 0.5)
    }
  // Walls: wherever a point is about equally near two centers, a vein runs between them.
  const spacing = Math.sqrt((L * W * 0.75) / Math.max(1, m))
  const near = finder(pts, spacing)
  const edges = new Map<number, { lo: number; hi: number }>()
  const fine = Math.max(1.5, Math.min(spacing / 5, 3))
  for (let x = fine / 2; x < L; x += fine)
    for (let y = wing.top(x); y < wing.bottom(x); y += fine) {
      const [a, c, da, dc] = near(x, y)
      if (c < 0) continue
      const [i, j] = a < c ? [a, c] : [c, a]
      const gap = Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1])
      if ((dc - da) / (2 * gap) > fine * 0.75) continue
      const mx = (pts[i][0] + pts[j][0]) / 2,
        my = (pts[i][1] + pts[j][1]) / 2
      const ux = -(pts[j][1] - pts[i][1]) / gap,
        uy = (pts[j][0] - pts[i][0]) / gap
      const t = (x - mx) * ux + (y - my) * uy
      const k = i * 4096 + j
      const e = edges.get(k)
      if (e) {
        e.lo = Math.min(e.lo, t)
        e.hi = Math.max(e.hi, t)
      } else edges.set(k, { lo: t, hi: t })
    }
  b.relief = 0.12
  const wall = p.wall
  for (const [k, e] of edges) {
    const i = Math.floor(k / 4096),
      j = k % 4096
    const gap = Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1])
    const mx = (pts[i][0] + pts[j][0]) / 2,
      my = (pts[i][1] + pts[j][1]) / 2
    const ux = -(pts[j][1] - pts[i][1]) / gap,
      uy = (pts[j][0] - pts[i][0]) / gap
    const lo = e.lo - fine * 0.6,
      hi = e.hi + fine * 0.6
    // The newest wall is still thin while it forms.
    const fresh = j === m - 1 && j >= first ? 0.3 + 0.7 * f : 1
    b.line(ox + mx + ux * lo, oy + my + uy * lo, ox + mx + ux * hi, oy + my + uy * hi, wall * fresh, p.vein, 0.95)
  }
  // Long veins run from the root to the tip, and the rim is a vein too.
  const rim = (edge: (x: number) => number, w: number) => {
    const pts: XY[] = []
    for (let x = 0; x <= L; x += L / 60) pts.push([ox + x, oy + edge(x)])
    b.path(pts, w, w * 0.6, p.vein)
  }
  rim(wing.top, wall * 2.4)
  rim(wing.bottom, wall * 1.2)
  for (let v = 1; v <= p.veins; v++) {
    const at = v / (p.veins + 1)
    const pts: XY[] = []
    for (let x = 0; x <= L * 0.97; x += L / 60) {
      const top = wing.top(x),
        bottom = wing.bottom(x)
      // Veins near the leading edge run straight; lower ones fan toward the trailing edge.
      const y = top + (bottom - top) * at * (0.35 + 0.65 * Math.pow(at, 0.5)) * (0.4 + 0.6 * Math.min(1, x / (L * 0.35)))
      if (y < bottom - 1) pts.push([ox + x, oy + y])
    }
    if (pts.length > 1) b.path(pts, wall * (2 - at), wall * 0.7, p.vein)
  }
  // The wing spot near the tip, on the leading edge.
  b.relief = 0.2
  const sx = L * 0.86
  const top = wing.top(sx)
  for (let k = 0; k < 4; k++) b.dab(ox + sx + k * L * 0.008, oy + top + W * 0.07, L * 0.028, W * 0.045, -0.06, p.stigma, 0.9)
  b.motion = 0
}

export const dragonflyWing: Kind = {
  id: 'dragonfly-wing',
  name: 'Dragonfly wing',
  category: 'Animals',
  topics: ['cells'],
  frame: 'local',
  sections,
  paint: paintWing,
}
