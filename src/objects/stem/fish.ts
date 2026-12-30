// Animal patterns: two substances spread through the skin and react. One feeds
// the other and the other uses it up (Gray-Scott reaction-diffusion). Starting
// from a few random specks the marks form by themselves. The balance of feeding
// and fading decides whether they settle into spots or stripes.
import { group, num, pct, pigment, type Section, type Settings } from '../../fields.ts'
import { clamp, hash, mix, random, tint, type Brush, type XY } from '../../marks/brush.ts'
import type { Kind, KindContext } from '../kind.ts'

const sections: Section[] = [
  group(
    'Pattern',
    [
      pct('stripes', 'Spots ↔ stripes', 15),
      pct('scale', 'Scale', 100, 300),
      pct('speed', 'Growth speed', 50, 300),
      pct('contrast', 'Contrast', 70),
      pct('formed', 'Formed at start', 100),
    ],
    undefined,
    { topic: 'patterns' },
  ),
  group('Body', [num('length', 'Length', 520, 120, 1400), pct('height', 'Height', 38, 70), pct('fins', 'Fins', 100, 200)]),
  group('Color', [
    pigment('back', 'Back', 0x5d7f86),
    pigment('base', 'Sides', 0xe3c27a),
    pigment('belly', 'Belly', 0xf3ead2),
    pigment('mark', 'Marks', 0x262636),
    pigment('fin', 'Fins', 0xd79a4e),
  ]),
  group('Swim', [num('beat', 'Tail beats', 1.2, 0.2, 4, '/s', 0.1)], 'swim', { off: true }),
]

// The skin is a small grid that wraps around, so it can be tiled at any scale.
const GW = 128,
  GH = 64,
  N = GW * GH,
  STEPS = 6000,
  EVERY = 100
interface Skin {
  u: Float32Array
  v: Float32Array
  done: number
  snaps: Float32Array[]
}
const skins = new Map<string, Skin>()
function skin(stripes: number, seed: number): Skin {
  const key = `${stripes}:${seed}`
  let s = skins.get(key)
  if (s) return s
  if (skins.size > 4) skins.delete(skins.keys().next().value!)
  const r = random(hash('fish', seed))
  const u = new Float32Array(N).fill(1),
    v = new Float32Array(N)
  // A few specks to start from.
  for (let k = 0; k < 40; k++) {
    const cx = Math.floor(r() * GW),
      cy = Math.floor(r() * GH)
    for (let j = -2; j <= 2; j++)
      for (let i = -2; i <= 2; i++) {
        const c = ((cy + j + GH) % GH) * GW + ((cx + i + GW) % GW)
        u[c] = 0.5
        v[c] = 0.25 + r() * 0.1
      }
  }
  s = { u, v, done: 0, snaps: [v.slice()] }
  skins.set(key, s)
  return s
}
// Spots (F .0367, k .0649) through to stripes and mazes (F .0545, k .062).
function react(s: Skin, upto: number, stripes: number) {
  const F = 0.0367 + (0.0545 - 0.0367) * stripes,
    K = 0.0649 + (0.062 - 0.0649) * stripes
  let u: Float32Array = s.u,
    v: Float32Array = s.v,
    nu: Float32Array = new Float32Array(N),
    nv: Float32Array = new Float32Array(N)
  while (s.done < upto) {
    for (let y = 0; y < GH; y++) {
      const up = ((y + GH - 1) % GH) * GW,
        row = y * GW,
        dn = ((y + 1) % GH) * GW
      for (let x = 0; x < GW; x++) {
        const l = (x + GW - 1) % GW,
          rr = (x + 1) % GW
        const i = row + x
        const lu = 0.2 * (u[row + l] + u[row + rr] + u[up + x] + u[dn + x]) + 0.05 * (u[up + l] + u[up + rr] + u[dn + l] + u[dn + rr]) - u[i]
        const lv = 0.2 * (v[row + l] + v[row + rr] + v[up + x] + v[dn + x]) + 0.05 * (v[up + l] + v[up + rr] + v[dn + l] + v[dn + rr]) - v[i]
        const uvv = u[i] * v[i] * v[i]
        nu[i] = u[i] + lu - uvv + F * (1 - u[i])
        nv[i] = v[i] + 0.5 * lv + uvv - (F + K) * v[i]
      }
    }
    ;[u, nu] = [nu, u]
    ;[v, nv] = [nv, v]
    s.done++
    if (s.done % EVERY === 0) s.snaps.push(v.slice())
  }
  s.u = u
  s.v = v
}
// The pattern at a moment of its growth, 0 to 1.
function patternAt(stripes: number, seed: number, grown: number) {
  const s = skin(stripes, seed)
  const at = clamp(grown) * STEPS
  const need = Math.min(STEPS, Math.ceil(at / EVERY) * EVERY)
  if (s.done < need) react(s, need, stripes)
  const i0 = Math.min(s.snaps.length - 1, Math.floor(at / EVERY)),
    i1 = Math.min(s.snaps.length - 1, i0 + 1),
    f = at / EVERY - Math.floor(at / EVERY)
  const a = s.snaps[i0],
    b = s.snaps[i1]
  return (gx: number, gy: number) => {
    const x = ((gx % GW) + GW) % GW,
      y = ((gy % GH) + GH) % GH
    const x0 = Math.floor(x),
      y0 = Math.floor(y),
      x1 = (x0 + 1) % GW,
      y1 = (y0 + 1) % GH,
      fx = x - x0,
      fy = y - y0
    const at = (g: Float32Array) =>
      g[y0 * GW + x0] * (1 - fx) * (1 - fy) + g[y0 * GW + x1] * fx * (1 - fy) + g[y1 * GW + x0] * (1 - fx) * fy + g[y1 * GW + x1] * fx * fy
    return at(a) * (1 - f) + at(b) * f
  }
}

export function paintFish(b: Brush, s: Settings, ctx: KindContext) {
  const p = s.p
  const L = p.length,
    H = (p.height / 100) * L
  const grown = p.formed / 100 + (ctx.time * (p.speed / 100)) / 14
  const pattern = patternAt(Math.round(p.stripes) / 100, b.seed, grown)
  const cell = (L / 190) * (p.scale / 100)
  const r = random(hash('fish-paint', b.seed))
  const swim = s.mods.swim ? Math.sin(ctx.time * Math.PI * 2 * p.beat) : 0
  const fins = p.fins / 100
  // Along the body t runs from the tail (0) to the snout (1).
  const xAt = (t: number) => (t - 0.5) * L
  const half = (t: number) => {
    const k = clamp((t - 0.1) / 0.9)
    return (H / 2) * (0.13 + 0.87 * Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.pow(k, 1.25)))))
  }
  const top = (t: number) => -half(t) * 1.12 + swim * (1 - t) ** 3 * H * 0.04
  const bottom = (t: number) => half(t) * 0.88 + swim * (1 - t) ** 3 * H * 0.04
  const mark = (x: number, y: number) => {
    const v = pattern(x / cell + 37, y / cell + 11)
    return clamp(0.5 + (v - 0.19) * (3 + (p.contrast / 100) * 22)) * (0.25 + 0.75 * (p.contrast / 100))
  }
  b.motion = 0.1
  const fin = (outline: XY[], base: XY, rays: XY[], col: number) => {
    b.relief = 0.05
    b.poly(outline, mix(col, p.belly, 0.25), Math.max(2, L / 160), 0.75)
    b.relief = 0.08
    for (const end of rays) b.line(base[0], base[1], end[0], end[1], Math.max(1, L / 420), tint(col, -0.25), 0.7)
  }
  // Tail fin: a forked fan beyond the narrow end of the body.
  {
    const x0 = xAt(0.04),
      reach = L * 0.24 * fins,
      lobe = H * 0.42 * Math.max(0.5, fins)
    const sway = swim * 0.18
    const edge: XY[] = []
    for (let k = 0; k <= 16; k++) {
      const t = k / 16
      const across = (t - 0.5) * 2
      // Long at the two lobes, short in the fork between them.
      const len = reach * (0.55 + 0.45 * Math.pow(Math.abs(across), 0.7))
      const a = Math.PI + across * 0.75 + sway
      edge.push([x0 + Math.cos(a) * len, Math.sin(a) * len * (lobe / reach) * 0.95])
    }
    const base: XY = [x0 + L * 0.02, 0]
    fin([[x0 + L * 0.02, -half(0.04)], ...edge, [x0 + L * 0.02, half(0.04)]], base, edge, p.fin)
  }
  // Dorsal fin on the back; anal and pelvic fins below.
  const sail = (t0: number, t1: number, height: number, up: number, n: number) => {
    const pts: XY[] = []
    const rays: XY[] = []
    for (let k = 0; k <= n; k++) {
      const t = t0 + ((t1 - t0) * k) / n
      const y = up < 0 ? top(t) + 2 : bottom(t) - 2
      pts.push([xAt(t), y])
    }
    for (let k = n; k >= 0; k--) {
      const t = t0 + ((t1 - t0) * k) / n
      const shape = Math.sin(Math.PI * Math.pow(1 - k / n, 0.6)) * height * fins
      const y = (up < 0 ? top(t) : bottom(t)) + up * shape
      const end: XY = [xAt(t) - shape * 0.45, y]
      pts.push(end)
      rays.push(end)
    }
    b.relief = 0.05
    b.poly(pts, mix(p.fin, p.back, up < 0 ? 0.35 : 0), Math.max(2, L / 160), 0.75)
    b.relief = 0.08
    rays.forEach((end, k) => {
      const t = t1 - ((t1 - t0) * k) / n
      b.line(xAt(t), up < 0 ? top(t) : bottom(t), end[0], end[1], Math.max(1, L / 420), tint(p.fin, -0.3), 0.7)
    })
  }
  sail(0.38, 0.66, H * 0.36, -1, 12)
  sail(0.2, 0.36, H * 0.24, 1, 7)
  sail(0.52, 0.6, H * 0.2, 1, 5)
  // The body, painted in scale-sized dabs: dark back, pale belly, marks on top.
  const step = Math.max(2.5, L / 150)
  b.relief = 0.25
  for (let x = xAt(0.02); x < xAt(1); x += step) {
    const t = x / L + 0.5
    const y0 = top(t),
      y1 = bottom(t)
    for (let y = y0 + step * 0.3; y < y1; y += step * 0.8) {
      const px = x + (r() - 0.5) * step * 0.5,
        py = y + (r() - 0.5) * step * 0.3
      const across = (py - y0) / (y1 - y0)
      let col = across < 0.35 ? mix(p.back, p.base, across / 0.35) : mix(p.base, p.belly, clamp((across - 0.62) / 0.38))
      // Rounded body: darker toward the edges, lit from above.
      const round = 1 - Math.pow(Math.abs(across - 0.45) * 2, 2)
      col = tint(col, (round - 0.55) * 0.35 + (0.4 - across) * 0.12)
      // Marks fade toward the belly and stay off the snout.
      const m = mark(px, py) * clamp(1.4 - across) * clamp((0.97 - t) * 12)
      col = mix(col, p.mark, m)
      b.dab(px, py, step * 0.75, step * 0.6, -0.15 + (r() - 0.5) * 0.3, col, 1)
    }
  }
  // Gill cover, pectoral fin, eye and mouth.
  b.relief = 0.3
  const g = 0.79
  const gill: XY[] = []
  for (let k = 0; k <= 10; k++) {
    const a = -1.1 + (k / 10) * 2.1
    gill.push([xAt(g) + Math.cos(a) * half(g) * 0.35, Math.sin(a) * half(g) * 0.78 + half(g) * 0.05])
  }
  b.path(gill, Math.max(1.5, L / 260), Math.max(1, L / 400), tint(p.back, -0.35))
  {
    const base: XY = [xAt(0.74), half(0.74) * 0.35]
    const rays: XY[] = []
    const flap = swim * 0.15
    for (let k = 0; k <= 7; k++) {
      const a = Math.PI + 0.15 + (k / 7) * 0.55 + flap
      rays.push([base[0] + Math.cos(a) * H * 0.33 * fins, base[1] + Math.sin(-a) * H * 0.12 * fins + (k / 7) * H * 0.1])
    }
    fin([base, ...rays], base, rays, mix(p.fin, p.belly, 0.2))
  }
  const ex = xAt(0.905),
    ey = -half(0.905) * 0.28,
    er = H * 0.075
  b.relief = 0.4
  b.dab(ex, ey, er * 1.25, er * 1.25, 0, mix(p.base, 0xf5e9c8, 0.5), 1)
  b.dab(ex, ey, er, er, 0, 0x14141c, 1)
  b.emit = 0.3
  b.dab(ex - er * 0.35, ey - er * 0.35, er * 0.28, er * 0.28, 0, 0xffffff, 0.95)
  b.emit = 0
  b.line(xAt(0.985), half(0.985) * 0.15, xAt(0.95), half(0.95) * 0.2, Math.max(1, L / 350), tint(p.back, -0.4), 0.8)
  b.motion = 0
}

export const patternedFish: Kind = {
  id: 'patterned-fish',
  name: 'Patterned fish',
  category: 'Animals',
  topics: ['patterns'],
  frame: 'local',
  sections,
  animated: (s) => (s.p.formed < 100 && s.p.speed > 0) || s.mods.swim,
  paint: paintFish,
}
