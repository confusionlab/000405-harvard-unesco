// Synchrony: every firefly keeps its own rhythm, a little faster or slower than
// the others. Each time it sees the swarm flashing, it nudges its own clock
// toward theirs (the Kuramoto model). Weak nudges change nothing; past a
// threshold the whole swarm falls into step and flashes as one.
import { group, num, pct, pigment, type Section, type Settings } from '../../fields.ts'
import { clamp, hash, mix, random, type Brush } from '../../marks/brush.ts'
import type { Kind, KindContext } from '../kind.ts'

const sections: Section[] = [
  group(
    'Synchrony',
    [
      num('count', 'Count', 70, 2, 300, '', 1, 1, 800),
      pct('coupling', 'Coupling', 45),
      pct('spread', 'Rhythm differences', 30),
      num('rhythm', 'Rhythm', 0.8, 0.2, 3, '/s', 0.05),
    ],
    undefined,
    { topic: 'synchrony' },
  ),
  group('Swarm', [num('w', 'Width', 900, 100, 2000), num('h', 'Height', 420, 50, 1200), num('wander', 'Wander', 30, 0, 200)]),
  group('Light', [pigment('glow', 'Glow', 0xdff26a), pigment('body', 'Body', 0x2a2418), num('size', 'Size', 7, 2, 30), pct('halo', 'Halo', 60)]),
]

const DT = 1 / 60
interface Swarm {
  omega: Float64Array
  phases: Float32Array[]
  now: Float64Array
}
const swarms = new Map<string, Swarm>()
// Phases over time, from random starts, stepped forward as far as needed.
function phasesAt(p: Record<string, number>, seed: number, time: number) {
  const n = Math.round(p.count)
  const key = JSON.stringify([n, p.coupling, p.spread, p.rhythm, seed])
  let s = swarms.get(key)
  if (!s) {
    if (swarms.size > 4) swarms.delete(swarms.keys().next().value!)
    const r = random(hash('fireflies', seed))
    const w0 = 2 * Math.PI * p.rhythm
    // Natural rhythms spread around the average (a normal spread, by Box-Muller).
    const omega = Float64Array.from({ length: n }, () => {
      const g = Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r())
      return w0 * (1 + g * (p.spread / 100) * 0.25)
    })
    const now = Float64Array.from({ length: n }, () => r() * 2 * Math.PI)
    s = { omega, phases: [Float32Array.from(now)], now }
    swarms.set(key, s)
  }
  const K = (p.coupling / 100) * 3
  const steps = Math.max(0, Math.round(time / DT))
  while (s.phases.length <= steps) {
    // The swarm's flashing as a whole: how together it is (R) and its phase (psi).
    let cx = 0,
      cy = 0
    for (const th of s.now) {
      cx += Math.cos(th)
      cy += Math.sin(th)
    }
    const R = Math.hypot(cx, cy) / n,
      psi = Math.atan2(cy, cx)
    for (let i = 0; i < n; i++) s.now[i] += (s.omega[i] + K * R * Math.sin(psi - s.now[i])) * DT
    s.phases.push(Float32Array.from(s.now))
  }
  return s.phases[steps]
}

export function paintFireflies(b: Brush, s: Settings, ctx: KindContext) {
  const p = s.p
  const phase = phasesAt(p, b.seed, Math.max(0, ctx.time))
  const r = random(hash('firefly-paths', b.seed))
  const t = ctx.time
  b.relief = 0
  for (let i = 0; i < phase.length; i++) {
    // Each firefly drifts slowly around its own spot.
    const x0 = (r() - 0.5) * p.w,
      y0 = (r() - 0.5) * p.h
    const fa = 0.2 + r() * 0.3,
      fb = 0.13 + r() * 0.2,
      pa = r() * 6.28,
      pb = r() * 6.28
    const x = x0 + p.wander * (Math.sin(t * fa + pa) + 0.5 * Math.sin(t * fb * 1.7 + pb)),
      y = y0 + p.wander * 0.6 * (Math.cos(t * fb + pb) + 0.5 * Math.sin(t * fa * 1.3 + pa))
    // A short flash just after the clock turns over, then a slow fade.
    const ph = (((phase[i] % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI)
    const flash = ph < 0.06 ? ph / 0.06 : Math.exp(-(ph - 0.06) * 9)
    const size = p.size * (0.8 + 0.4 * r())
    b.motion = 0
    b.emit = 0
    b.dab(x, y, size * 0.55, size * 0.32, -0.4, p.body, 0.8)
    if (flash > 0.02) {
      b.emit = flash
      b.dab(x + size * 0.15, y + size * 0.1, size * 0.45, size * 0.35, 0, mix(p.body, p.glow, clamp(flash * 1.5)), 1)
      if (p.halo > 0) {
        b.emit = flash * (p.halo / 100)
        b.dab(x, y, size * 3, size * 3, 0, p.glow, flash * 0.13 * (p.halo / 100))
      }
    }
  }
  b.emit = 0
}

export const fireflies: Kind = {
  id: 'fireflies',
  name: 'Fireflies',
  category: 'Animals',
  topics: ['synchrony'],
  frame: 'local',
  sections,
  animated: () => true,
  paint: paintFireflies,
}
