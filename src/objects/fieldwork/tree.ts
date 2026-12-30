import { cos, sin, tau, random, tint } from '../../marks/brush.ts'
type Layer = { p: Record<string, number> }

type Point = [number, number, number]
export type Limb = { a: Point; b: Point; radius: number; color: number }
export type Spray = { center: Point; radius: number; color: number; angle: number; hang: number }
export type Tree = {
  rootX: number
  rootY: number
  depthOffset: number
  limbs: Limb[]
  sprays: Spray[]
  seed: number
}

// Positions are relative to the foot of the trunk, with Y up. Both renderers
// consume this skeleton. Leaf density never advances the branch random stream.
export function growTree(p: Layer['p'], seed: number, h: number, width: number, color: number, shift: number) {
  const r = random(seed),
    bark = random(seed + 71),
    pigment = random(seed + 113),
    limbs: Limb[] = [],
    sprays: Spray[] = []
  const oak = p.species === 1,
    poplar = p.species === 2,
    fir = p.species === 3,
    willow = p.species === 4
  const radius = width * (oak ? 1.37 : poplar ? 0.45 : fir ? 0.94 : willow ? 1.22 : 1)
  const base = Math.min(
    0.82,
    Math.max(0.06, p.clearance * 0.01 + (fir ? -0.18 : poplar ? -0.11 : willow ? 0.09 : 0)),
  )
  const bend = p.bend * 0.01 * (fir || poplar ? 0.24 : 1)
  const lean = h * p.lean * 0.01 + shift * (poplar || fir ? 0.24 : 0.68)
  const phase = r(0, tau)
  const axis = (t: number): Point => [
    lean * t + width * bend * 0.22 * t * sin(t * 8 + phase),
    t * h,
    width * bend * 0.18 * t * cos(t * 10 + phase),
  ]
  const wood = (a: Point, b: Point, w: number) =>
    limbs.push({ a, b, radius: Math.max(0.32, w), color: tint(p.wood, bark(-0.15, 0.09)) })
  const trunk = (t: number) => p.weight * (oak ? 1.36 : poplar ? 0.7 : 1) * Math.pow(1 - t, 0.82)
  const levels = fir ? 9 : poplar ? 8 : 6
  const heights = [
    0,
    base * 0.25,
    base * 0.56,
    ...Array.from({ length: levels }, (_, i) => base + ((1 - base) * i) / levels),
    1,
  ]
  for (let i = 1; i < heights.length; i++) {
    const t = heights[i - 1]
    wood(axis(t), axis(heights[i]), trunk(t) * (i === 1 ? 1.35 : 1))
  }
  const cluster = Math.min(width, h * 0.34) * (poplar ? 0.19 : fir ? 0.19 : oak ? 0.33 : 0.3)
  function foliage(center: Point, angle: number, size: number, hang = 0) {
    const shade = (center[1] / h - 0.73) * 0.62 - 0.14 * Math.cos(angle) + pigment(-0.25, 0.19)
    sprays.push({ center, angle, radius: size, color: tint(color, shade), hang })
  }
  for (let i = 0; i < levels; i++) {
    const u = i / levels,
      t = base + (1 - base) * u,
      root = axis(t)
    const n = fir ? 6 : poplar || oak ? 3 : 2
    for (let j = 0; j < n; j++) {
      const angle = phase + i * 2.4 + (j * tau) / n + r(-0.34, 0.34)
      const profile = fir
        ? 1 - u
        : poplar
          ? Math.sqrt(1 - u * u)
          : Math.sqrt(1 - Math.pow((u - 0.22) / 0.83, 2))
      const reach = radius * profile * r(0.67, 1.02)
      const rise = Math.min(
        (1 - t) * h * 0.85,
        h * (1 - base) * (fir ? 0.04 : poplar ? 0.36 : willow ? 0.29 : oak ? 0.25 : 0.35) * r(0.68, 1.12),
      )
      let prev = root
      const steps = fir ? 4 : 5
      for (let k = 1; k <= steps; k++) {
        const v = k / steps,
          a = angle + bend * 0.32 * sin(v * 5 + i)
        const point: Point = [
          root[0] + cos(a) * reach * v + ((lean * rise) / h) * v,
          Math.max(
            h * 0.04,
            root[1] +
              rise * v +
              sin(v * Math.PI) * reach * (willow ? 0.33 : fir ? -0.12 : 0.08) -
              p.droop * 0.01 * reach * v * v,
          ),
          root[2] + sin(a) * reach * v,
        ]
        const thick = trunk(t) * (fir ? 0.33 : 0.54) * (1 - 0.8 * v)
        wood(prev, point, thick)
        prev = point
        if (k < 2) continue
        const size = cluster * r(0.75, 1.16) * (fir ? 1 - u * 0.72 : 1 - u * 0.32)
        const side = k % 2 ? 1 : -1
        // Short lateral shoots fork at successively smaller scales.
        const shoot = random(seed + 100 * i + 10 * j + k)
        function twig(from: Point, dir: number, length: number, level: number) {
          const end: Point = [
            from[0] + cos(dir) * length,
            Math.max(h * 0.025, from[1] + length * shoot(fir ? -0.35 : 0.24, fir ? 0.36 : 1.18)),
            from[2] + sin(dir) * length,
          ]
          wood(from, end, thick * 0.48 * Math.pow(0.68, level))
          if (level === 1 || p.forks === 1) foliage(end, dir, size * 0.72)
          if (level + 1 >= p.forks) return
          twig(end, dir + shoot(0.32, 0.96), length * 0.64, level + 1)
          if (level < 2 && !fir) twig(end, dir - shoot(0.32, 0.96), length * 0.65, level + 1)
        }
        twig(point, a + side * 1.07, size * 0.75, 0)
        foliage(point, a, size)
        if (willow && k >= 3) {
          const drop = Math.min(point[1] * 0.92, h * r(0.21, 0.53))
          let last = point
          for (let q = 1; q <= 6; q++) {
            const next: Point = [
              point[0] + cos(a) * size * 0.52 * sin(q * 0.4),
              point[1] - (drop * q) / 6,
              point[2] + sin(a) * size * 0.7 * sin(q * 0.4),
            ]
            wood(last, next, thick * 0.26)
            foliage(next, a, size * 0.39, drop / 10)
            last = next
          }
        }
      }
    }
  }
  foliage(axis(0.97), phase, cluster * (fir ? 0.38 : 0.78))
  return { limbs, sprays }
}
