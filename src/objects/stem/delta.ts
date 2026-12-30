// Erosion: rain runs downhill and gathers into streams, streams into rivers.
// Fast water cuts into the ground and carries it away; where the river meets
// the sea it slows, drops what it carries and builds a fan of new land: a
// delta. The river then wanders across its own fan and splits.
import { group, num, pct, pigment, type Section, type Settings } from '../../fields.ts'
import { clamp, hash, mix, random, tint, type Brush } from '../../marks/brush.ts'
import type { Kind } from '../kind.ts'

const sections: Section[] = [
  group(
    'Erosion',
    [pct('rain', 'Rainfall', 60, 200), pct('steep', 'Steepness', 50), pct('hard', 'Hardness', 40), pct('time', 'Time', 70)],
    undefined,
    { topic: 'erosion' },
  ),
  group('Land', [
    num('w', 'Width', 900, 300, 1800),
    num('h', 'Depth', 600, 200, 1200),
    num('coast', 'Coast', 62, 40, 90, '%'),
    pigment('high', 'Highlands', 0x8f7a5a),
    pigment('low', 'Lowlands', 0x6f8a3c),
    pigment('sand', 'Sand', 0xd9c48e),
    pigment('river', 'Rivers', 0x3f86a8),
    pigment('sea', 'Sea', 0x1f4f6e),
  ]),
]

const GW = 150,
  GH = 100,
  N = GW * GH,
  SNAPS = 30,
  STEPS = 4
const DX = [1, -1, 0, 0, 1, 1, -1, -1],
  DY = [0, 0, 1, -1, 1, -1, 1, -1],
  DL = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2]
interface Snap {
  height: Float32Array
  water: Float32Array
  to: Int32Array
}
const runs = new Map<string, Snap[]>()

function noise(r: () => number) {
  const waves = Array.from({ length: 12 }, (_, i) => ({ fx: (r() - 0.5) * (i + 2) * 0.9, fy: (r() - 0.5) * (i + 2) * 0.9, ph: r() * 6.28, a: 1 / (i + 2) }))
  return (x: number, y: number) => waves.reduce((s, w) => s + w.a * Math.sin(x * w.fx + y * w.fy + w.ph), 0)
}

// A small binary heap of cell indices keyed by height.
class Heap {
  ids = new Int32Array(N)
  keys = new Float32Array(N)
  size = 0
  push(id: number, key: number) {
    let i = this.size++
    while (i > 0) {
      const up = (i - 1) >> 1
      if (this.keys[up] <= key) break
      this.ids[i] = this.ids[up]
      this.keys[i] = this.keys[up]
      i = up
    }
    this.ids[i] = id
    this.keys[i] = key
  }
  pop() {
    const top = this.ids[0]
    const id = this.ids[--this.size],
      key = this.keys[this.size]
    let i = 0
    for (;;) {
      let c = 2 * i + 1
      if (c >= this.size) break
      if (c + 1 < this.size && this.keys[c + 1] < this.keys[c]) c++
      if (this.keys[c] >= key) break
      this.ids[i] = this.ids[c]
      this.keys[i] = this.keys[c]
      i = c
    }
    this.ids[i] = id
    this.keys[i] = key
    return top
  }
}

// Landscape evolution: every step, water finds its way to the sea, cuts down in
// proportion to how much of it flows and how steep the ground is, and carries
// the loosened ground downstream until it settles on the plain or in the sea.
function simulate(p: Record<string, number>, seed: number): Snap[] {
  const r = random(hash('delta', seed))
  const n = noise(r),
    n2 = noise(r)
  const h = new Float32Array(N)
  const coast = p.coast / 100
  const steep = 0.25 + (p.steep / 100) * 1.5
  const mouth = 0.5 + (r() - 0.5) * 0.16
  // A basin of hills draining to one mouth on the coast, so the streams gather
  // into one river. Creases in the hills are where the side streams start.
  for (let y = 0; y < GH; y++)
    for (let x = 0; x < GW; x++) {
      const v = y / (GH - 1),
        u = x / (GW - 1)
      const d = Math.hypot((u - mouth) * 1.9, (coast - v) * 0.85)
      const hills = clamp(d * 2.2)
      h[y * GW + x] =
        v < coast
          ? 0.004 +
            0.012 * clamp((coast - v) * 8) +
            steep * (0.5 * Math.pow(d, 1.35) + hills * (0.026 * Math.abs(n2(u * 34, v * 34)) + 0.014 * n(u * 22, v * 22))) +
            n(u * 9, v * 9) * 0.0006
          : -0.008 - (v - coast) * 0.9 + n(u * 9, v * 9) * 0.002
    }
  const rain = p.rain / 100
  const K = (0.0012 + 0.0024 * rain) * (1 - (p.hard / 100) * 0.8)
  const order = new Int32Array(N)
  const to = new Int32Array(N)
  const area = new Float32Array(N)
  const carry = new Float32Array(N)
  const seen = new Uint8Array(N)
  const memory = new Float32Array(N)
  const heap = new Heap()
  const bias = Float32Array.from({ length: N * 8 }, () => 1 + r() * 0.5)
  const snaps: Snap[] = []
  let count = 0
  const route = () => {
    // Fill hollows so every drop of land water finds a way down to the sea.
    seen.fill(0)
    heap.size = 0
    count = 0
    for (let i = 0; i < N; i++)
      if (h[i] < 0) {
        seen[i] = 1
        to[i] = -1
        heap.push(i, h[i])
      }
    while (heap.size) {
      const c = heap.pop()
      order[count++] = c
      const cx = c % GW,
        cy = (c / GW) | 0
      for (let k = 0; k < 8; k++) {
        const x = cx + DX[k],
          y = cy + DY[k]
        if (x < 0 || y < 0 || x >= GW || y >= GH) continue
        const j = y * GW + x
        if (seen[j]) continue
        seen[j] = 1
        if (h[j] <= h[c]) h[j] = h[c] + 1e-5
        heap.push(j, h[j])
      }
    }
    // Each land cell drains to its steepest neighbour.
    for (let i = 0; i < N; i++) {
      if (h[i] < 0) continue
      const cx = i % GW,
        cy = (i / GW) | 0
      let best = -1,
        drop = 0
      for (let k = 0; k < 8; k++) {
        const x = cx + DX[k],
          y = cy + DY[k]
        if (x < 0 || y < 0 || x >= GW || y >= GH) continue
        const j = y * GW + x
        const s = ((h[i] - h[j]) / DL[k]) * bias[i * 8 + k]
        if (s > drop) {
          drop = s
          best = j
        }
      }
      to[i] = best
    }
    // Gather the rain, from the highest cells down.
    for (let i = 0; i < N; i++) area[i] = h[i] < 0 ? 0 : 1
    for (let q = count - 1; q >= 0; q--) {
      const c = order[q]
      if (to[c] >= 0) area[to[c]] += area[c]
    }
  }
  const step = () => {
    route()
    // Cut down (implicit stream-power step, from the sea upward so it stays stable).
    carry.fill(0)
    for (let q = 0; q < count; q++) {
      const c = order[q],
        d = to[c]
      if (d < 0) continue
      const base = Math.max(h[d], 0)
      const dist = c % GW === d % GW || ((c / GW) | 0) === ((d / GW) | 0) ? 1 : Math.SQRT2
      const f = (K * Math.sqrt(area[c])) / dist
      const next = (h[c] + f * base) / (1 + f)
      if (next < h[c]) {
        carry[c] += h[c] - next
        h[c] = next
      }
    }
    // Carry the loose ground downstream. Slow water on the plain drops some,
    // which raises the riverbed until the river jumps to a new course.
    const mouths: number[] = []
    for (let q = count - 1; q >= 0; q--) {
      const c = order[q],
        d = to[c]
      if (d < 0) continue
      const slope = h[c] - Math.max(h[d], 0)
      const room = Math.sqrt(area[c]) * slope * 40
      if (carry[c] > room && h[c] < 0.03) {
        const drop = Math.min((carry[c] - room) * 0.5, 0.0015)
        h[c] += drop
        carry[c] -= drop
      }
      if (h[d] < 0) {
        if (carry[c] > 0) mouths.push(d, carry[c], c)
      } else carry[d] += carry[c]
    }
    // At the mouth the sea takes the rest: it fills the nearest shallows first,
    // pushing the shore out in a fan ahead of the river.
    for (let m = 0; m < mouths.length; m += 3) {
      let left = mouths[m + 1]
      const start = mouths[m],
        from = mouths[m + 2]
      const sx = start % GW,
        sy = (start / GW) | 0
      const ax = sx - (from % GW),
        ay = sy - ((from / GW) | 0)
      const al = Math.hypot(ax, ay) || 1
      seen.fill(0)
      heap.size = 0
      heap.push(start, 0)
      seen[start] = 1
      let visits = 0
      while (heap.size && left > 1e-6 && visits++ < 3000) {
        const c = heap.pop()
        const cx = c % GW,
          cy = (c / GW) | 0
        const top = 0.0015 + n(cx * 0.37, cy * 0.37) * 0.0008
        if (h[c] < top) {
          const put = Math.min(left, top - h[c])
          h[c] += put
          left -= put
        }
        for (let k = 0; k < 8; k++) {
          const x = cx + DX[k],
            y = cy + DY[k]
          if (x < 0 || y < 0 || x >= GW || y >= GH) continue
          const j = y * GW + x
          if (seen[j] || h[j] > top) continue
          seen[j] = 1
          const ox = x - sx,
            oy = y - sy
          const dist = Math.hypot(ox, oy)
          const ahead = dist ? (ox * ax + oy * ay) / (dist * al) : 1
          heap.push(j, dist * (1.25 - 0.45 * ahead) + (n(x * 0.6 + m, y * 0.6) + 1) * 1.6 - h[j] * 30)
        }
      }
    }
    // Slopes soften a little.
    for (let y = 1; y < GH - 1; y++)
      for (let x = 1; x < GW - 1; x++) {
        const i = y * GW + x
        if (h[i] > 0.04) carry[i] = (h[i - 1] + h[i + 1] + h[i - GW] + h[i + GW] - 4 * h[i]) * 0.008
        else carry[i] = 0
      }
    for (let i = 0; i < N; i++) h[i] += carry[i]
  }
  const snap = () => {
    route()
    // Old courses stay wet for a while, so a delta shows its spreading arms.
    for (let i = 0; i < N; i++) memory[i] = Math.max(h[i] < 0 ? 0 : area[i], memory[i] * 0.75)
    snaps.push({ height: h.slice(), water: memory.slice(), to: to.slice() })
  }
  snap()
  for (let s = 1; s <= SNAPS; s++) {
    for (let k = 0; k < STEPS; k++) step()
    snap()
  }
  return snaps
}

export function paintDelta(b: Brush, s: Settings) {
  const p = s.p
  const key = JSON.stringify([p.rain, p.steep, p.hard, p.coast, b.seed])
  let run = runs.get(key)
  if (!run) {
    if (runs.size > 4) runs.delete(runs.keys().next().value!)
    run = simulate(p, b.seed)
    runs.set(key, run)
  }
  // Time picks a moment between two snapshots.
  const at = (p.time / 100) * SNAPS
  const i0 = Math.floor(Math.min(at, SNAPS - 1e-6)),
    f = at - i0
  const a = run[i0],
    z = run[i0 + 1]
  const H = (i: number) => a.height[i] * (1 - f) + z.height[i] * f
  const cw = p.w / GW,
    ch = p.h / GH
  const r = random(hash('delta-paint', b.seed))
  b.motion = 0
  // Ground and sea.
  for (let y = 1; y < GH - 1; y++)
    for (let x = 1; x < GW - 1; x++) {
      const i = y * GW + x
      const h = H(i)
      const gx = (H(i + 1) - H(i - 1)) / 2,
        gy = (H(i + GW) - H(i - GW)) / 2
      const px = (x - GW / 2) * cw + (r() - 0.5) * cw * 0.6,
        py = (y - GH / 2) * ch + (r() - 0.5) * ch * 0.6
      let col: number
      let angle = Math.atan2(gy, gx) + Math.PI / 2
      if (h < 0) {
        // Shallows over new mud are pale; the open sea is deep.
        const depth = clamp(-h * 9)
        col = mix(mix(p.sand, p.river, 0.55), p.sea, Math.sqrt(depth))
        angle = 0
        b.relief = 0
      } else {
        const up = clamp(h * 3.2)
        // Light from the upper left: slopes facing it are lit.
        const shade = clamp(0.5 - (gx * 0.7 + gy) * 30, 0, 1)
        col = mix(mix(p.sand, p.low, clamp(h * 140)), p.high, clamp(up * 1.3 - 0.1))
        col = tint(col, (shade - 0.5) * 0.8)
        b.relief = 0.04 + up * 0.2
      }
      b.dab(px, py, cw * 0.95, ch * 0.75, angle, tint(col, (r() - 0.5) * 0.07), 1)
    }
  // Rivers: strokes from each wet cell to the cell it drains into, wider where
  // more water has gathered. Two moments fade into each other.
  // More rain: more streams show, and every river runs wider.
  const wet = 0.4 + p.rain / 100
  const least = 30 / wet
  b.relief = 0.01
  const rivers = (snap: { water: Float32Array; to: Int32Array }, op: number) => {
    if (op < 0.02) return
    let most = least * 2
    for (let i = 0; i < N; i++) if (snap.water[i] > most) most = snap.water[i]
    for (let i = 0; i < N; i++) {
      const w = snap.water[i],
        d = snap.to[i]
      if (w < least || d < 0) continue
      const t = Math.log(w / least) / Math.log(most / least)
      const x0 = (i % GW) - GW / 2,
        y0 = ((i / GW) | 0) - GH / 2
      const x1 = (d % GW) - GW / 2,
        y1 = ((d / GW) | 0) - GH / 2
      const width = (0.45 + t * 1.9) * cw * Math.sqrt(wet)
      const col = mix(mix(p.river, p.sand, 0.25), p.river, clamp(t * 2))
      b.line(x0 * cw, y0 * ch, x1 * cw, y1 * ch, width, col, op * clamp(0.45 + t), 0)
    }
  }
  rivers(a, 1 - f)
  rivers(z, f)
}

export const riverDelta: Kind = {
  id: 'river-delta',
  name: 'River delta',
  category: 'Land and sky',
  topics: ['erosion'],
  frame: 'local',
  sections,
  paint: paintDelta,
}
