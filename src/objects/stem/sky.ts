// Flow and turbulence: the sky is painted along its own currents. A few vortices
// turn the air around them; turbulence adds eddies at every smaller scale.
import { group, num, pct, pigment, type Section, type Settings } from '../../fields.ts'
import { clamp, cos, hash, mix, random, sin, tint, type Brush, type XY } from '../../marks/brush.ts'
import type { Kind, KindContext } from '../kind.ts'

const sections: Section[] = [
  group(
    'Flow and turbulence',
    [
      pct('strength', 'Strength', 65, 200),
      num('swirl', 'Swirl size', 150, 30, 500),
      num('vortices', 'Vortices', 4, 0, 12),
      pct('turbulence', 'Turbulence', 35, 150),
    ],
    undefined,
    { topic: 'flow' },
  ),
  group('Sky', [
    num('bottom', 'Reaches down to', 72, 10, 100, '%'),
    num('wind', 'Steady wind', 30, -100, 100),
    pigment('deep', 'Deep', 0x1f3a6b),
    pigment('mid', 'Blue', 0x4a72a6),
    pigment('light', 'Light', 0xb2cbdc),
    pigment('glow', 'Glow', 0xf2e29a),
  ]),
  group('Brushwork', [num('density', 'Strokes', 11, 6, 30), num('length', 'Stroke length', 9, 2, 20)]),
  group('Drift', [pct('drift', 'Speed', 40)], 'drift'),
]

interface Vortex {
  x: number
  y: number
  turn: number
  r: number
  phase: number
}
export function paintSwirlingSky(b: Brush, s: Settings, ctx: KindContext) {
  const p = s.p
  const W = b.w,
    H = (b.h * p.bottom) / 100
  const r0 = random(hash('vortices', b.seed))
  const period = Math.max(1, ctx.duration)
  const moving = s.mods.drift ? (p.drift / 100) * 1 : 0
  const phase = (2 * Math.PI * ctx.time) / period
  const vortices: Vortex[] = []
  for (let i = 0; i < p.vortices; i++)
    vortices.push({ x: (0.1 + 0.8 * r0()) * W, y: (0.15 + 0.6 * r0()) * H, turn: i % 2 ? -1 : 1, r: p.swirl * (0.7 + r0() * 0.6), phase: r0() * 6.28 })
  const strength = p.strength / 100,
    turb = p.turbulence / 100
  // Velocity: steady wind, the vortices (which wander in small loops), then curl noise.
  const flow = (x: number, y: number): XY => {
    let vx = p.wind / 100,
      vy = 0
    for (const v of vortices) {
      const cx = v.x + cos(phase + v.phase) * v.r * 0.25 * moving,
        cy = v.y + sin(phase + v.phase) * v.r * 0.15 * moving
      const dx = x - cx,
        dy = y - cy
      const d2 = (dx * dx + dy * dy) / (v.r * v.r)
      const f = (strength * 3 * v.turn * Math.exp(-d2)) / Math.max(0.3, Math.sqrt(d2) + 0.3)
      vx += -dy / v.r * f
      vy += (dx / v.r) * f
    }
    // Turbulence: the curl of layered waves, so it swirls without piling up.
    let scale = 1 / 90,
      amp = turb * 1.2
    for (let o = 0; o < 3; o++) {
      const t = phase * moving * (o + 1)
      const px = x * scale,
        py = y * scale
      // ψ = sin(px + a)·cos(py + b) → v = (∂ψ/∂y, −∂ψ/∂x)
      vx += -amp * sin(px + 1.7 * o + t) * sin(py + 2.3 * o - t)
      vy += -amp * cos(px + 1.7 * o + t) * cos(py + 2.3 * o - t)
      scale *= 2.1
      amp *= 0.5
    }
    return [vx, vy]
  }
  b.relief = 0
  b.motion = 0
  const r = random(hash('sky-strokes', b.seed))
  // An underlayer, so no paper shows between the strokes.
  for (let y = 0; y < H; y += 40)
    for (let x = 0; x < W + 40; x += 40) {
      const fade = clamp((H - y) / (H * 0.12))
      b.dab(x, y, 34, 30, 0, mix(p.deep, p.mid, clamp((y / H) * 1.1)), fade, 3)
    }
  const step = p.density
  const segs = 6
  for (let y = 0; y < H + step; y += step * 0.8)
    for (let x = -step; x < W + step; x += step) {
      let px = x + (r() - 0.5) * step,
        py = y + (r() - 0.5) * step
      const fade = clamp((H - py) / (H * 0.12))
      if (fade <= 0) continue
      // How much this spot turns: vortex cores glow.
      let core = 0
      for (const v of vortices) core = Math.max(core, Math.exp(-((px - v.x) ** 2 + (py - v.y) ** 2) / (v.r * v.r * 0.35)))
      const height = py / Math.max(1, H)
      let col = mix(p.deep, p.mid, clamp(height * 1.2 + (r() - 0.5) * 0.35))
      col = mix(col, p.light, clamp(core * 0.9 + (r() - 0.5) * 0.3))
      if (core > 0.55 && r() < 0.35) col = mix(col, p.glow, 0.7)
      col = tint(col, (r() - 0.5) * 0.12)
      const w = step * (0.32 + r() * 0.12)
      for (let k = 0; k < segs; k++) {
        const [vx, vy] = flow(px, py)
        const speed = Math.hypot(vx, vy) + 1e-6
        const len = p.length * (0.6 + 0.4 * clamp(speed))
        const nx = px + (vx / speed) * len,
          ny = py + (vy / speed) * len
        b.line(px, py, nx, ny, w * (1 - (k / segs) * 0.5), col, fade)
        px = nx
        py = ny
      }
    }
}

export const swirlingSky: Kind = {
  id: 'swirling-sky',
  name: 'Swirling sky',
  category: 'Land and sky',
  topics: ['flow'],
  frame: 'scene',
  sections,
  animated: (s) => !!s.mods.drift && s.p.drift > 0,
  paint: paintSwirlingSky,
}
