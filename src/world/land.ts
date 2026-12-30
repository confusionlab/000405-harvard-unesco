import { type Painter, clamp, cos, sin, mix, tint, pi, abs, pow } from '../paint/brush.ts'

export const sky: Painter = (b) => {
  const { r, p, m, w } = b,
    top = p.fade * 10
  const color = (x: number, y: number) => {
    const q = clamp((y + sin(x * 0.008) * 16) / top)
    const sky = mix(p.zenith, p.haze, q * 0.92 + 0.08 * sin(0.011 * x + y * 0.014))
    const d = Math.hypot((x - p.cx * w * 0.01) * 0.64, y - p.cy * 10)
    return m.sun ? mix(sky, p.sunColor, clamp(1 - d / (0.38 * w)) * p.glow * 0.01) : sky
  }
  for (let y = -10; y <= 1020; y += 12) b.dab(w / 2, y, w * 0.6, 11, 0, color(w * 0.58, y), 1, 3)
  for (let y = -10; y < Math.max(520, top + 120); y += 13)
    for (let x = 0; x < w + 35; x += 22)
      b.dab(x, y, 36, 22, r(-0.3, 0.2), tint(color(x, y), r(-0.06, 0.08)), 0.85)
  if (m.flecks)
    for (let i = 0; i < 19000 * p.flecks * 0.01; i++) {
      const x = r(-18, w + 18),
        y = r(-10, Math.max(550, top + 60))
      b.dab(
        x,
        y,
        r(3, 26),
        r(0.75, 5),
        sin(x * 0.013 + y * 0.021) * 0.31 + r(-0.27, 0.29),
        tint(color(x, y), r(-0.19, 0.25) * p.contrast * 0.01),
        r(0.18, 0.72),
        i % 3 ? 1 : 0,
      )
    }
  if (m.sun && p.sun > 0) {
    b.dab(...b.anchor, p.sun, p.sun, 0, p.sunColor)
    b.dab(...b.anchor, p.sun * 0.9, p.sun * 0.93, 0.2, 0xfffbe1, 0.65)
  }
}
export const clouds: Painter = (b) => {
  const { m, p, w } = b
  for (let j = 0; j < p.count; j++) {
    const r = b.fork(j),
      x = (j === 0 ? 0.04 : j === 1 ? 0.43 : r(-0.1, 1.15)) * w
    const y = p.altitude * 10 + (j === 0 ? -31 : j === 1 ? 30 : r(-1, 1) * p.spread * 1.65)
    const size = p.size * 0.01 * (j === 0 ? 1.42 : j === 1 ? 0.98 : r(0.32, 0.9))
    b.pivot = r(0, 6)
    for (let k = 0; k < 13; k++) {
      const v = r(-1, 1),
        cx = x + v * 183 * size,
        cy = y + r(-28, 28) * size
      const radius = r(43, 89) * size * (1 - v * v * 0.46)
      b.layout?.clouds.push({ cx, cy, radius, index: j })
      const high = cy - radius
      for (let i = 0; i < 56; i++) {
        const h = r(-1, 1),
          dx = r(-1, 1) * Math.sqrt(1 - h * h)
        b.dab(
          cx + radius * dx,
          cy + h * radius * 0.71,
          r(16, 66) * size,
          r(6, 27) * size,
          r(-0.34, 0.24),
          mix(p.white, p.shadow, clamp((h + 0.2) * 0.46 + 0.16 * v + r(-0.22, 0.22))),
          r(0.12, 0.48),
        )
      }
      if (m.flecks) {
        const f = b.fork(j * 500 + k + 51)
        for (let i = 0; i < 74 * p.flecks * 0.01; i++) {
          const h = f(0, 1.6)
          b.dab(
            cx + f(-1, 1) * radius,
            high + radius * (0.12 + h),
            f(4, 32) * size,
            f(1, 6) * size,
            f(-0.55, 0.26),
            tint(mix(p.white, p.shadow, clamp(h - 0.72) * 0.6), f(-0.16, 0.18) * p.contrast * 0.01),
            f(0.18, 0.6),
            1,
          )
        }
      }
    }
  }
}
export const hills: Painter = (b) => {
  const { p, m, w } = b
  for (let k = 0; k < p.rows; k++) {
    const r = b.fork(k),
      phase = r(0, 7),
      t = k / Math.max(1, p.rows - 1)
    const yAt = (x: number) =>
      p.ridge * 10 +
      t * 84 +
      p.roll *
        (sin(x * 0.007 + phase) * 0.53 +
          sin(x * 0.017 + phase * 2) * 0.23 +
          0.07 * cos(x * 0.041) +
          0.035 * sin(x * 0.15))
    const col = mix(p.far, p.near, t),
      base = p.ridge * 10 + 280
    b.layout?.ridges.push({ yAt, col })
    for (let x = 0; x <= w + 8; x += 6) {
      const y = yAt(x)
      b.dab(x, (y + base) * 0.5, 6, (base - y) * 0.5, 0, tint(col, r(-0.04, 0.08)), 1, 3)
      for (let a = 0; a < 6; a++)
        b.dab(x + r(-9, 9), y + r(2, 81), r(8, 33), r(2, 13), r(-0.33, 0.33), tint(col, r(-0.11, 0.22)), 0.79)
    }
    if (m.flecks)
      for (let i = 0; i < p.flecks * 28; i++) {
        const x = r(0, w),
          y = yAt(x)
        b.dab(
          x,
          y + r(2, 88),
          r(3, 17),
          r(0.6, 3),
          r(-0.42, 0.28),
          tint(col, r(-0.35, 0.46) * p.contrast * 0.01),
          0.71,
          1,
        )
      }
    if (m.hedges)
      for (let i = 0; i < p.hedges * 2.6; i++) {
        const x = r(0, w),
          y = yAt(x) + r(1, 18),
          h = (0.65 + 0.38 * cos(x * 0.035) + 0.16 * cos(x * 0.011)) * r(5, 33)
        const c = mix(p.dark, col, r(0.05, 0.58) + (1 - t) * 0.34)
        b.dab(x, y - h * 0.37, h * 0.37, h * 0.7, r(-0.33, 0.32), c, 0.91)
        for (let j = 0; j < 10; j++)
          b.dab(
            x + r(-0.34, 0.34) * h,
            y - h * r(0.05, 1),
            r(1, 3),
            r(1, 5),
            r(-1, 1),
            tint(c, r(-0.16, 0.21)),
            0.76,
          )
      }
  }
}
export const meadow: Painter = (b) => {
  const { r, p, m, w } = b
  const rim = (x: number) =>
    p.horizon * 10 + p.slope * (x / w - 0.5) + p.roll * (0.62 * sin(x * 0.006) + 0.38 * sin(x * 0.013))
  const hue = (x: number, y: number) => {
    const f = p.freq * 0.001
    const depth = clamp((y - p.horizon * 10) / (1000 - p.horizon * 10))
    const swirl =
      sin(x * f * 1.7 + y * 0.016) + sin(x * f * 3.6 - y * 0.033) * 0.45 + sin(x * f * 7.2 + y * 0.044) * 0.28
    const t = depth + (m.patch ? p.patch * 0.002 * (swirl - sin(0.034 * y + 0.002 * x) * 0.39) : 0)
    return t < 0.39 ? mix(p.light, p.base, 0.14 + t * 2.21) : mix(p.base, p.deep, (t - 0.39) * 2.57)
  }
  if (b.layout) {
    b.layout.rim = rim
    b.layout.hue = hue
  }
  for (let x = 0; x < w + 9; x += 9) {
    const y = rim(x)
    for (let j = y; j < 1040; j += 23) b.dab(x, j + 12, 9, 21, 0, hue(x, j), 1, 3)
  }
  for (let i = 0; i < 9200; i++) {
    const x = r(0, w),
      y = r(rim(x), 1040)
    b.dab(x, y, r(6, 33), r(4, 14), r(-0.92, 0.92), tint(hue(x, y), r(-0.09, 0.17)), 0.64)
  }
  if (!m.flecks) return
  for (let i = 0; i < 560 * p.flecks; i++) {
    const x = r(0, w),
      y = r(rim(x) - 4, 1030),
      t = clamp((y - 350) / 650)
    let c = hue(x, y)
    c = tint(c, r(-0.6, 0.57) * p.contrast * 0.01)
    if (i % 7 === 0) c = mix(c, i % 3 ? 0xe9af15 : 0x26676b, 0.51)
    b.dab(
      x,
      y,
      r(1.5, 8) * (1 + t * 1.8),
      r(0.5, 2.6) * (1 + t * 0.84),
      r(0.78, 2.36) + sin(x * 0.008 + y * 0.008) * 0.48,
      c,
      r(0.28, 0.88),
      i % 3,
    )
  }
}
export const grass: Painter = (b) => {
  const { p, r } = b
  for (let i = 0; i < p.count; i++) {
    const x = r(-28, b.w + 28),
      y = r(p.start * 10, 1160),
      t = clamp((y - p.start * 10) / (1140 - p.start * 10))
    const h = r(0.15, 1.4) * p.height * (0.34 + t * 0.92),
      dx = (r(-0.56, 0.56) + p.bend * 0.01) * h,
      tone = r()
    const col = tone > 0.76 ? mix(p.grass, p.light, r(0.18, 0.9)) : mix(p.deep, p.grass, r())
    const weight = r(1, 4.3) * (t + 0.36)
    b.pivot = x
    b.layout?.grass.push({ x, y, h, dx, col, weight })
    b.motion = h * 0.116
    b.curve(x, y, x + dx * 0.26, y - h * 0.67, x + dx, y - h, weight, col, 0.14, 5, 0.91, 0)
    const f = b.fork(i)
    if (b.m.seeds && f() < p.seeds * 0.01) {
      const a = Math.atan2(-h, dx * 1.6)
      for (let j = 0; j < 7; j++) {
        const z = j * 0.06 * p.size
        b.dab(
          x + dx + cos(a) * z,
          y - h + sin(a) * z,
          f(1.8, 6) * p.size * 0.014,
          f(0.6, 1.6),
          a + (j % 2 ? 1 : -1) * 0.46,
          tint(col, f(0.03, 0.62)),
          0.94,
          2,
        )
      }
    }
  }
}
export const wildflowers: Painter = (b) => {
  const { p, r, m } = b
  for (let i = 0; i < p.count; i++) {
    const x = r(-6, b.w + 6),
      t = pow(r(), 1.6),
      y = 10 * (p.start + (p.end - p.start) * t)
    const patches = sin(x * p.freq * 0.002 + y * 0.041 + 2 * cos(y * 0.018)) + 0.6 * cos(y * 0.072 - x * 0.033)
    const v = m.clusters ? p.cluster * 0.01 : 0
    const choice = r(-1, 1) * (1 - v * 0.83) + patches * v
    const col = choice > 0.77 ? p.red : choice < -0.74 ? p.white : choice < -0.35 ? p.blue : p.yellow
    if (v > 0.1 && r() < v * 0.52 && abs(patches) < 0.85) continue
    const s = p.radius * r(0.32, 1.42) * (0.38 + t * 1.1)
    b.pivot = x
    b.layout?.blooms.push({ x, y, size: s, base: col, i })
    b.motion = 2 + t * 5
    b.line(x, y, x + r(-7, 7), y + s * 6, 0.46 + s * 0.22, 0x375024, 0.74)
    b.dab(x, y, s * 1.22, s, r(-1, 1), tint(col, r(-0.21, 0.22)), 0.94)
    b.dab(x + s * 0.33, y - s * 0.43, s * 0.76, s * 0.51, r(-pi, pi), tint(col, 0.34), 0.85, 2)
    if (i % 3) b.dab(x, y, s * 0.36, s * 0.31, 0, col === p.white ? 0xf0aa26 : 0x443324, 0.94)
  }
}
