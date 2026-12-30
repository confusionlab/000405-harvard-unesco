// Marks are the contract between objects and the painting engine. An object says
// where its shapes are, what color they are and which way they grow. The engine
// decides how they are painted. Objects never import the engine and the engine
// never imports an object.
import type { Settings } from '../fields.ts'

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
export type Random = ReturnType<typeof random>
export type XY = [number, number]

// Per mark: x, y, rx, ry, angle, opacity, tip, color, flex, pivot, emit, relief.
// Angles follow the paper plane with y pointing down; a mark's long axis is the
// direction it grows. Tips: 0 round, 1 square, 2 pointed, 3 solid underpainting.
export const stride = 12
export const Tip = { round: 0, square: 1, point: 2, fill: 3 } as const

export interface Landmark {
  tag: string
  x: number
  y: number
  r: number
  color: number
}

export class Brush {
  buffer = new Float32Array(2048 * stride)
  n = 0
  // Local flexibility: zero at a stem's foot. Wind and passing things move flexible marks.
  motion = 0
  // Wind phase.
  pivot = 0
  // Light the mark gives off (fireflies, stars).
  emit = 0
  // How much the mark stands out of the painting: it casts shade and bends strokes around it.
  relief = 1
  seed: number
  r: Random
  p: Record<string, number>
  m: Record<string, boolean>
  w: number
  h: number
  anchor: XY
  landmarks: Landmark[] = []
  constructor(seed: number, s: Settings, w = 1000, h = 1000, anchor?: XY) {
    this.p = s.p
    this.m = s.mods
    this.seed = seed | 0
    this.r = random(this.seed)
    this.w = w
    this.h = h
    this.anchor = anchor ?? [this.w * (this.p.cx ?? 50) * 0.01, 10 * (this.p.cy ?? 50)]
  }
  fork(i: number) {
    return random((this.seed + Math.imul(i + 1, 0x35a771)) | 0)
  }
  landmark(tag: string, x: number, y: number, r: number, color: number) {
    this.landmarks.push({ tag, x, y, r, color })
  }
  dab(x: number, y: number, rx: number, ry: number, a: number, col: number, op = 1, tip = 0) {
    if (!(rx > 0) || !(ry > 0) || !(op > 0)) return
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
    d[i++] = col & 0xffffff
    d[i++] = this.motion
    d[i++] = this.pivot
    d[i++] = this.emit
    d[i] = this.relief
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
  // A polyline with a width that tapers from w0 to w1.
  path(points: XY[], w0: number, w1: number, col: number, op = 1, tip = 1) {
    for (let i = 1; i < points.length; i++) {
      const t = (i - 0.5) / (points.length - 1)
      this.line(...points[i - 1], ...points[i], w0 + (w1 - w0) * t, col, op, tip)
    }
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
      for (let j = 0; j < cross.length - 1; j += 2) this.line(cross[j], y, cross[j + 1], y, step * 1.65, color, opacity)
    }
  }
  marks() {
    return this.buffer.subarray(0, this.n * stride)
  }
}

// The extent of a set of marks, for selection and framing.
export function bounds(buffer: Float32Array, count = buffer.length / stride) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity
  for (let i = 0; i < count; i++) {
    const o = i * stride,
      r = Math.max(buffer[o + 2], buffer[o + 3])
    if (buffer[o + 5] <= 0) continue
    x0 = Math.min(x0, buffer[o] - r)
    y0 = Math.min(y0, buffer[o + 1] - r)
    x1 = Math.max(x1, buffer[o] + r)
    y1 = Math.max(y1, buffer[o + 1] + r)
  }
  return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: 0, h: 0 }
}
