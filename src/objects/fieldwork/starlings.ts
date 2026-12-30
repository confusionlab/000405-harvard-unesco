// Starlings: a 2D flock. Each bird watches a few nearest neighbours, keeps its
// distance, matches their heading and drifts toward them. The flock loosely follows
// a looping flight path and, when blooms are in the scene, dives through them.
import { group, num, pct, pigment, type Section, type Settings } from '../../fields.ts'
import { clamp, cos, hash, mix, random, sin, tau, type Brush, type Landmark } from '../../marks/brush.ts'
import type { Kind, KindContext } from '../kind.ts'

export const starlingSections: Section[] = [
  group(
    'Flock',
    [
      num('count', 'Count', 70, 1, 300, '', 1, 1, 600),
      pct('separation', 'Separation', 50),
      pct('alignment', 'Alignment', 55),
      pct('cohesion', 'Cohesion', 45),
      num('neighbors', 'Neighbours watched', 7, 1, 20, '', 1, 1, 40),
      pct('speed', 'Speed', 50, 100),
    ],
    undefined,
    { topic: 'flocking' },
  ),
  group('Flight path', [num('width', 'Width', 1100, 100, 2400), num('height', 'Height', 260, 0, 900), num('spread', 'Spread', 90, 10, 400)]),
  group('Dive through the blooms', [num('when', 'When', 50, 5, 95, '%'), num('reach', 'Reach', 900, 100, 3000), pct('pollen', 'Pick up color', 60)], 'dive'),
  group('Birds', [pct('size', 'Size', 100, 300), num('beats', 'Wing beats', 7, 1, 20, '/s'), pigment('dark', 'Feathers', 0x2a2630), pigment('sheen', 'Sheen', 0x6d6a8c)]),
]

const hz = 30
interface Flight {
  steps: number
  start: number
  // x, y, vx, vy per bird per step, and how close each bird is to a bloom.
  state: Float32Array
  touch: Float32Array
  colors: Int32Array
  size: Float32Array
  phase: Float32Array
}
const flights = new Map<string, Flight>()

function simulate(s: Settings, seed: number, period: number, blooms: Landmark[]): Flight {
  const p = s.p
  const n = Math.max(1, Math.round(p.count))
  const steps = Math.ceil(period * hz)
  // Warm up for a whole loop so the flock has formed before the scene starts.
  const start = -steps
  const total = steps * 2 + 1
  const state = new Float32Array(total * n * 4)
  const touch = new Float32Array(total * n)
  const colors = new Int32Array(total * n).fill(-1)
  const r = random(hash('starlings', seed))
  const ox = new Float32Array(n),
    oy = new Float32Array(n),
    lag = new Float32Array(n),
    size = new Float32Array(n),
    phase = new Float32Array(n)
  // The flock's size grows with the number of birds, so its density stays the same.
  const reach = p.spread * 1.45 * Math.sqrt(n / 70)
  for (let i = 0; i < n; i++) {
    const a = r() * tau,
      d = Math.pow(r(), 0.65)
    ox[i] = cos(a) * d * reach * 1.7
    oy[i] = sin(a) * d * reach * 0.75
    lag[i] = (ox[i] / Math.max(1, p.width)) * 0.08 + r() * 0.03
    size[i] = 0.72 + r() * 0.5
    phase[i] = r() * tau
  }
  // The flight path loops a whole number of times per scene, so the scene loops too.
  const laps = Math.max(1, Math.round((period * (0.2 + p.speed / 100)) / 9))
  const dive = s.mods.dive !== false && blooms.length > 0
  const when = p.when / 100
  // Dive toward the bloom nearest the low point of the path.
  let target: Landmark | undefined
  if (dive) {
    const lx = (p.width / 2) * sin(tau * when * laps),
      ly = p.height / 2
    let best = Infinity
    for (const b of blooms) {
      const d = Math.hypot(b.x - lx, (b.y - ly) * 0.5) - b.r * 3
      if (Math.hypot(b.x, b.y) < p.reach && d < best) {
        best = d
        target = b
      }
    }
  }
  const swoop = Math.min(0.12, 2.2 / period)
  const guide = (t: number, out: number[]) => {
    const u = (((t / period) % 1) + 1) % 1
    const a = tau * u * laps
    let x = (p.width / 2) * sin(a),
      y = (p.height / 2) * sin(2 * a + 0.6) * 0.8 - (p.height / 2) * 0.2 * cos(a)
    if (target) {
      let du = u - when
      du -= Math.round(du)
      const w = Math.exp(-((du / swoop) ** 2) * 1.4)
      // A shallow swoop that skims the bloom heads, then climbs away.
      x += (target.x - x) * w * 0.85
      y += (target.y - target.r * 0.6 - y) * w + (du / swoop) ** 2 * w * 60
    }
    out[0] = x
    out[1] = y
  }
  const g = [0, 0],
    g2 = [0, 0]
  const dt = 1 / hz
  const sep = p.separation / 50,
    ali = p.alignment / 50,
    coh = p.cohesion / 50
  const k = Math.max(1, Math.min(n - 1, Math.round(p.neighbors)))
  const agility = 0.6 + (p.speed / 100) * 1.4
  const maxSpeed = 150 + p.speed * 6 + (p.width * laps) / period
  const near = new Int32Array(k + 1),
    dist = new Float32Array(k + 1)
  // Initial positions along the path.
  for (let i = 0; i < n; i++) {
    guide(start * dt - lag[i] * period, g)
    guide(start * dt - lag[i] * period + dt, g2)
    const o = i * 4
    state[o] = g[0] + ox[i]
    state[o + 1] = g[1] + oy[i]
    state[o + 2] = (g2[0] - g[0]) * hz
    state[o + 3] = (g2[1] - g[1]) * hz
  }
  // Birds keep about a wingspan apart.
  const space = 13 * (p.size / 100)
  for (let step = 1; step < total; step++) {
    const t = (start + step) * dt
    const prev = (step - 1) * n * 4,
      cur = step * n * 4
    for (let i = 0; i < n; i++) {
      const o = prev + i * 4
      const x = state[o],
        y = state[o + 1],
        vx = state[o + 2],
        vy = state[o + 3]
      // The nearest k birds, by distance: starlings watch a fixed number, not a radius.
      let m = 0
      for (let j = 0; j < n; j++) {
        if (j === i) continue
        const q = prev + j * 4
        const d = (state[q] - x) ** 2 + (state[q + 1] - y) ** 2
        if (m === k && d >= dist[k - 1]) continue
        let c = Math.min(m, k - 1)
        if (m < k) m++
        while (c > 0 && dist[c - 1] > d) {
          dist[c] = dist[c - 1]
          near[c] = near[c - 1]
          c--
        }
        dist[c] = d
        near[c] = j
      }
      let fx = 0,
        fy = 0,
        cx = 0,
        cy = 0,
        ax = 0,
        ay = 0
      for (let c = 0; c < m; c++) {
        const q = prev + near[c] * 4
        const dx = state[q] - x,
          dy = state[q + 1] - y
        const d = Math.max(0.5, Math.sqrt(dist[c]))
        const push = Math.max(0, 1 - d / (space * size[i] * 2))
        fx -= (dx / d) * push * 900 * sep
        fy -= (dy / d) * push * 900 * sep
        cx += dx
        cy += dy
        ax += state[q + 2] - vx
        ay += state[q + 3] - vy
      }
      if (m) {
        fx += (cx / m) * 2.2 * coh + (ax / m) * 2.4 * ali
        fy += (cy / m) * 2.2 * coh + (ay / m) * 2.4 * ali
      }
      // Loosely follow the path, each bird at its own place in the flock. The flock's
      // shape rolls and stretches as it goes, the way a murmuration does.
      guide(t - lag[i] * period, g)
      const roll = (tau * t) / period
      const sx = 1 + 0.35 * sin(roll * 2 + ox[i] * 0.004),
        wave = sin(ox[i] * 0.018 - roll * 3) * reach * 0.35
      const tight = 1.15 - coh * 0.15
      const tx = ox[i] * sx * tight,
        ty = (oy[i] / sx + wave) * tight
      fx += (g[0] + tx - x) * 3.2 * agility - vx * 1.1 * agility
      fy += (g[1] + ty - y) * 3.2 * agility - vy * 1.1 * agility
      let nvx = vx + fx * dt,
        nvy = vy + fy * dt
      const sp = Math.hypot(nvx, nvy)
      if (sp > maxSpeed) {
        nvx *= maxSpeed / sp
        nvy *= maxSpeed / sp
      }
      const w = cur + i * 4
      state[w] = x + nvx * dt
      state[w + 1] = y + nvy * dt
      state[w + 2] = nvx
      state[w + 3] = nvy
      if (target) {
        const d = Math.hypot(state[w] - target.x, state[w + 1] - target.y)
        const near = clamp(1 - d / (target.r * 4 + 30))
        const was = touch[(step - 1) * n + i]
        touch[step * n + i] = Math.max(near, was * (1 - dt * 0.6))
        if (near > 0.2) colors[step * n + i] = target.color
        else colors[step * n + i] = colors[(step - 1) * n + i]
      }
    }
  }
  return { steps, start, state, touch, colors, size, phase }
}

function flight(s: Settings, seed: number, ctx: KindContext) {
  const period = Math.max(1, ctx.loop ? ctx.duration : Math.max(ctx.duration, 12))
  const blooms = ctx.landmarks.filter((l) => l.tag === 'bloom')
  const key = JSON.stringify([s, seed, period, blooms.map((b) => [Math.round(b.x), Math.round(b.y), Math.round(b.r), b.color])])
  let f = flights.get(key)
  if (!f) {
    if (flights.size > 6) flights.delete(flights.keys().next().value!)
    f = simulate(s, seed, period, blooms)
    flights.set(key, f)
  }
  return { f, period }
}

export function paintStarlings(b: Brush, s: Settings, ctx: KindContext) {
  const p = s.p
  const { f, period } = flight(s, b.seed, ctx)
  const n = f.size.length
  // Sample the loop; near its end, blend into its start so it repeats seamlessly.
  let t = ctx.time
  if (ctx.loop) t = ((t % period) + period) % period
  const at = clamp(t * hz, 0, f.steps - 1e-3) - f.start
  const i0 = Math.floor(at),
    fr = at - i0
  const blend = ctx.loop ? clamp((t - (period - 1.5)) / 1.5) : 0
  const b0 = Math.floor(at - f.steps),
    bf = at - f.steps - b0
  const read = (step: number, i: number, c: number) => f.state[(step * n + i) * 4 + c]
  const sample = (i: number, c: number) => {
    const a = read(i0, i, c) * (1 - fr) + read(Math.min(i0 + 1, f.steps * 2), i, c) * fr
    if (!blend || b0 < 0) return a
    const z = read(b0, i, c) * (1 - bf) + read(b0 + 1, i, c) * bf
    const e = blend * blend * (3 - 2 * blend)
    return a * (1 - e) + z * e
  }
  const scale = p.size / 100
  b.relief = 0.3
  for (let i = 0; i < n; i++) {
    const x = sample(i, 0),
      y = sample(i, 1),
      vx = sample(i, 2),
      vy = sample(i, 3)
    const head = Math.atan2(vy, vx)
    const flap = t * p.beats * tau + f.phase[i]
    const sz = 6.5 * scale * f.size[i]
    const touched = f.touch[i0 * n + i] * (p.pollen / 100)
    const pollen = f.colors[i0 * n + i]
    const body = touched > 0.02 && pollen >= 0 ? mix(p.dark, pollen, touched * 0.75) : p.dark
    const hx = cos(head),
      hy = sin(head)
    // Wings: swept back, opening and closing with each beat.
    const open = 0.5 + 0.5 * sin(flap)
    const span = sz * (1.1 + 1.1 * open)
    for (const side of [-1, 1]) {
      const nx = -hy * side,
        ny = hx * side
      const tipx = x + nx * span - hx * sz * (0.5 + 0.4 * (1 - open)),
        tipy = y + ny * span - hy * sz * (0.5 + 0.4 * (1 - open))
      const cx = x + nx * span * 0.55 + hx * sz * 0.35,
        cy = y + ny * span * 0.55 + hy * sz * 0.35
      b.curve(x, y, cx, cy, tipx, tipy, sz * 0.62, body, 0.2, 4)
    }
    b.dab(x, y, sz * 0.95, sz * 0.36, head, body, 1, 2)
    b.dab(x + hx * sz * 0.7, y + hy * sz * 0.7, sz * 0.3, sz * 0.26, head, body)
    b.dab(x - hx * sz * 0.95, y - hy * sz * 0.95, sz * 0.42, sz * 0.18, head + 3.14159, body, 0.9, 2)
    if ((f.phase[i] * 10) % 1 < 0.5) b.dab(x + hx * sz * 0.1, y + hy * sz * 0.1 - sz * 0.12, sz * 0.32, sz * 0.12, head, p.sheen, 0.8, 2)
  }
}

export const starlings: Kind = {
  id: 'starlings',
  name: 'Starlings',
  category: 'Animals',
  topics: ['flocking'],
  frame: 'local',
  sections: starlingSections,
  animated: () => true,
  listens: ['bloom'],
  paint: paintStarlings,
}
