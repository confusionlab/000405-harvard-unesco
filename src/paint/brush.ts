import type { Layout } from '../spatial/layout.ts'
import type { Layer } from '../model.ts'
export const pi = Math.PI,
  tau = 2 * pi,
  { sin, cos, abs, sqrt, pow } = Math
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export function mix(a: number, b: number, t: number) {
  t = clamp(t)
  return (
    (((a >> 16) * (1 - t) + (b >> 16) * t) << 16) |
    ((((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t) << 8) |
    (((a & 255) * (1 - t) + (b & 255) * t) | 0)
  )
}
export const tint = (a: number, t: number) => mix(a, t > 0 ? 0xfff4c7 : 0x111327, abs(t))
export function hash(text: string, seed = 0) {
  let x = seed | 0
  for (let i = 0; i < text.length; i++) x = Math.imul(16777619, x ^ text.charCodeAt(i))
  return x
}
export function random(seed: number) {
  return (min = 0, max = 1) => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return min + (max - min) * (((t ^ (t >>> 14)) >>> 0) / 4294967296)
  }
}
export type XY = [number, number]
export const stride = 12
// One instance per mark. Angles follow the paper plane, y points down.
// motion is the local flexibility (zero at a stem's foot), pivot its wind phase.
export class Brush {
  layout?: Layout
  buffer = new Float32Array(4096 * stride)
  n = 0
  motion = 0
  pivot = 0
  flap = 0
  seed: number
  r: ReturnType<typeof random>
  p: Layer['p']
  m: Layer['mods']
  w: number
  h = 1000
  anchor: XY
  layer: Layer
  constructor(layer: Layer, seed: number, aspect: number) {
    this.layer = layer
    this.p = layer.p
    this.m = layer.mods
    this.seed = hash(layer.kind, seed + this.p.seed * 971)
    this.r = random(this.seed)
    this.w = 1000 * aspect
    this.anchor = [this.w * (this.p.cx ?? 50) * 0.01, 10 * (this.p.cy ?? 50)]
  }
  fork(i: number) {
    return random((this.seed + Math.imul(i + 1, 0x35a771)) | 0)
  }
  dab(x: number, y: number, rx: number, ry: number, a: number, col: number, op = 1, tip = 0) {
    if (rx <= 0 || ry <= 0 || op <= 0) return
    let d = this.buffer,
      i = this.n++ * stride
    if (i >= d.length) {
      this.buffer = new Float32Array(d.length * 2)
      this.buffer.set(d)
      d = this.buffer
    }
    d[i++] = x
    d[i++] = y
    d[i++] = rx
    d[i++] = ry
    d[i++] = a
    d[i++] = op
    d[i++] = tip
    d[i++] = col
    d[i++] = this.motion
    d[i++] = this.pivot
    d[i++] = this.flap
    d[i] = 0
  }
  line(x: number, y: number, u: number, v: number, width: number, col: number, op = 1, tip = 1) {
    this.dab(
      (x + u) * 0.5,
      (y + v) * 0.5,
      Math.hypot(u - x, v - y) * 0.51 + width * 0.24,
      width * 0.5,
      Math.atan2(v - y, u - x),
      col,
      op,
      tip,
    )
  }
  // A tapered, quadratic stroke. Vary flexibility from root to tip.
  curve(
    x: number,
    y: number,
    cx: number,
    cy: number,
    u: number,
    v: number,
    width: number,
    col: number,
    end = 0.38,
    n = 8,
    op = 1,
    from = this.motion,
  ) {
    const to = this.motion
    let lx = x,
      ly = y
    for (let i = 1; i <= n; i++) {
      const t = i / n,
        s = 1 - t,
        px = x * s * s + cx * 2 * s * t + u * t * t,
        py = y * s * s + cy * 2 * s * t + v * t * t
      this.motion = from + (to - from) * ((i - 0.5) / n)
      this.line(lx, ly, px, py, width * (s + end * t), col, op)
      lx = px
      ly = py
    }
    this.motion = to
  }
  // Fill a silhouette with narrow, overlapping brush passes, retaining a broken edge.
  poly(points: XY[], color: number, step = 2, opacity = 1) {
    const top = Math.min(...points.map((p) => p[1])),
      bottom = Math.max(...points.map((p) => p[1]))
    for (let y = top + step * 0.32; y < bottom; y += step) {
      const cross: number[] = []
      for (let j = 0; j < points.length; j++) {
        const [x1, y1] = points[j],
          [x2, y2] = points[(j + 1) % points.length]
        if (y1 > y !== y2 > y) cross.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1))
      }
      cross.sort((a, b) => a - b)
      for (let j = 0; j < cross.length - 1; j += 2)
        this.line(cross[j], y, cross[j + 1], y, step * 1.65, color, opacity)
    }
  }
}
export type Painter = (brush: Brush) => void
