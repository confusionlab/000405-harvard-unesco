import { growTree } from './tree.ts'
import { type Brush, type XY, clamp, cos, sin, mix, tint, pi, tau } from '../../marks/brush.ts'
type Painter = (b: Brush) => void

// One tree with its trunk foot at the origin.
export const groveTree: Painter = (b) => {
  const { p, m } = b
  {
    const i = 0,
      r = b.fork(i),
      rootX = 0
    const rootY = 0
    const h = p.height,
      rx = p.width
    const color = p.a
    const seed = Math.floor(r(0, 2147483647))
    const { limbs, sprays } = growTree(p, seed, h, rx, color, r(-0.44, 0.35) * rx * (p.lean === 0 ? 1 : 0.3))
    b.pivot = rootX
    const clusters = sprays.map(({ center, radius, color }) => ({
      x: rootX + center[0],
      y: rootY - center[1],
      size: radius,
      c: color,
    }))
    function crown(front: boolean) {
      const f = b.fork(1000 + i + (front ? 701 : 0))
      for (const { x, y, size, c } of clusters) {
        const amount = p.density * 0.01 * (front ? 0.22 : 0.86)
        for (let j = 0; j < size * 0.88 * amount; j++) {
          const a = f(0, tau),
            d = Math.sqrt(f()) * size
          const X = x + cos(a) * d,
            Y = y + sin(a) * d * 1.13
          b.motion = (rootY - Y) * 0.021
          const rad = p.leaf * f(0.41, front ? 1.34 : 1.86)
          let hue = tint(c, f(-0.28, 0.29) + 0.13 * cos(a + 1.6))
          if (f() < 0.16) hue = mix(hue, color, 0.83)
          else if (f() < 0.22) hue = mix(hue, p.b, 0.7)
          b.dab(X, Y, rad, rad * f(0.45, 1), f(-pi, pi), hue, f(0.78, 1), j % 4 === 1 ? 1 : 0)
          if (j % 5 === 0) b.dab(X - 1, Y - 1, rad * 0.56, rad * 0.24, a, tint(hue, 0.47), 0.82)
        }
      }
    }
    if (m.leaves) crown(false)
    if (m.branches)
      for (const { a, b: end, radius, color } of limbs) {
        b.motion = end[1] * 0.021
        b.line(rootX + a[0], rootY - a[1], rootX + end[0], rootY - end[1], radius * 1.75, color)
      }
    if (m.leaves) crown(true)
    if (m.spirals) {
      const f = b.fork(829 + i)
      for (let j = 0; j < p.coils; j++) {
        const { x, y } = clusters[j % clusters.length],
          extent = f(0.46, 1.38) * p.loopSize
        b.motion = (rootY - y) * 0.021
        let u = x,
          v = y
        for (let q = 1; q <= 34; q++) {
          const t = q / 34,
            angle = t * 10.6 + j
          const X = x + cos(angle) * t * extent,
            Y = y + sin(angle) * t * extent
          b.line(u, v, X, Y, extent * 0.154 + 1.6, p.wood, 0.92)
          b.line(u, v, X, Y, extent * 0.09 + 1.2, p.thread, 0.97)
          u = X
          v = Y
        }
      }
    }
    if (m.gild && m.leaves) {
      for (let j = 0; j < p.gild * 8 * p.density * 0.01; j++) {
        const { x, y, size } = clusters[j % clusters.length],
          X = x + r(-size, size),
          Y = y + r(-size, size)
        b.motion = (rootY - Y) * 0.021
        const s = r(1.2, p.leaf * 0.82)
        b.dab(X, Y, s, s * 0.8, r(-1, 1), mix(p.foil, 0xfff6ca, r(0, 0.76)), r(0.64, 1), j % 2)
        if (j % 9 === 0) b.dab(X, Y, s * 0.58, s * 0.54, 0, p.wood)
      }
    }
  }
}

function foliage(b: Brush, i: number, x: number, y: number, size: number, c: number, flex: number) {
  const { p } = b,
    r = b.fork(i * 2 + 932),
    len = p.height * r(0.65, 1.33) * (0.48 + (size / p.radius) * 0.76)
  const foot = x + r(-0.44, 0.44) * len,
    bend = x + r(-0.21, 0.21) * len
  const stem = tint(p.stem, r(-0.48, 0.12))
  b.pivot = x
  b.motion = flex
  b.curve(foot, y + len, bend, y + len * 0.45, x, y, clamp(size * 0.147, 0.9, 5), stem, 0.52, 10, 1, 0)
  for (let j = 0; j < p.leaves; j++) {
    const t = r(0.14, 0.9),
      s = 1 - t,
      atX = foot * t * t + 2 * t * s * bend + x * s * s,
      atY = y + (t * t + t * s * 0.9) * len
    const dir = j % 2 ? 1 : -1,
      angle = r(0.28, 1.3),
      dx = dir * cos(angle) * size * r(0.4, 1.65),
      dy = -sin(angle) * size * r(0.57, 1.58)
    const leaf = mix(stem, r() < 0.5 ? 0x8f9f3c : 0x28715a, r(0.08, 0.73)),
      length = Math.hypot(dx, dy)
    b.motion = flex * s
    b.dab(
      atX + dx * 0.5,
      atY + dy * 0.5,
      length * 0.54,
      length * r(0.064, 0.24),
      Math.atan2(dy, dx),
      leaf,
      0.94,
      2,
    )
    b.line(atX, atY, atX + dx, atY + dy, 0.74, tint(leaf, 0.38), 0.86)
    if (j === 1 && i % 4 === 0) {
      b.curve(atX, atY, atX + dx * 1.2, atY - size * 2, atX + dx * 1.6, atY - size * 1.8, 1.5, stem, 0.55, 6)
      b.dab(atX + dx * 1.6, atY - size * 1.8, size * 0.26, size * 0.16, 1.1, c)
    }
  }
}

function flower(b: Brush, i: number, x: number, y: number, s: number, t: number, base: number) {
  const { p, m } = b,
    r = b.fork(6000 + i)
  const pop = p.form === 0,
    ball = p.form === 2,
    blue = p.form === 3
  const start = r(0, tau),
    angle = r(-0.69, 0.69) * p.tilt * 0.01,
    flat = 1 - r(0.04, 0.98) * p.tilt * 0.009
  // Local flower coordinates are tilted on the paper. Petal lengths and the paint
  // itself are independent of perspective, even when the stem bends.
  function at(u: number, v: number): XY {
    return [x + s * (u * cos(angle) - v * flat * sin(angle)), y + s * (u * sin(angle) + v * flat * cos(angle))]
  }
  b.motion = (0.62 + t) * p.height * 0.071
  b.pivot = x
  if (pop || ball) b.dab(x, y, s * 0.85, s * 0.77 * flat, angle, tint(base, -0.42))
  if (ball) {
    for (let k = 0; k < p.petals * 6; k++) {
      const a = k * 2.39996 + start,
        h = Math.sqrt(k / (p.petals * 6)),
        rad = s * r(0.08, 0.24)
      const c = mix(tint(base, -0.25), p.light, r(0.02, 0.78) - sin(a) * 0.21)
      b.dab(...at(h * cos(a), h * sin(a)), rad, rad * 0.45, a + angle, c, 0.98, 2)
    }
  } else
    for (let j = 0; j < p.petals; j++) {
      const a = start + ((j + r(-0.14, 0.14)) * tau) / p.petals
      const rad = r(0.79, 1.15),
        d = pop ? 0.54 : 0.62
      const u = cos(a),
        v = sin(a)
      const [px, py] = at(d * u * rad, d * v * rad)
      const theta = angle + Math.atan2(v * flat, u)
      const ry = (pop ? r(0.39, 0.63) : blue ? 0.235 : r(0.089, 0.166)) * s
      const rx = rad * s * (pop ? 0.65 : 0.57) * Math.hypot(u, flat * v)
      const c = mix(base, p.light, r(0.01, 0.71) - v * 0.14)
      b.dab(px + 0.4, py + s * 0.046, rx * 1.04, ry, theta, tint(base, pop ? -0.53 : -0.35), 0.94, blue ? 2 : 0)
      b.dab(px, py, rx, ry * 0.91, theta, tint(c, r(-0.12, 0.12)), 1, blue ? 2 : 0)
      if (pop) {
        for (let k = 0; k < 9; k++) {
          const o = r(-0.69, 0.69) * ry,
            dist = rx * r(0.06, 0.8)
          b.dab(
            px + cos(theta) * dist - sin(theta) * o,
            py + sin(theta) * dist + cos(theta) * o,
            rx * r(0.12, 0.49),
            ry * r(0.054, 0.27),
            theta + r(-0.64, 0.64),
            mix(c, k % 3 ? p.light : 0x710e15, r(0.12, 0.7)),
            r(0.47, 0.94),
            k % 2,
          )
        }
        b.dab(...at(0.25 * u, 0.25 * v), s * 0.28, s * r(0.1, 0.2), theta, mix(p.ink, base, 0.37), 0.97)
      } else b.dab(px, py, rx * 0.81, ry * 0.31, theta, p.light, 0.86)
    }
  if (m.flecks) {
    const f = b.fork(93000 + i)
    for (let j = 0; j < p.flecks * (pop ? 0.84 : ball ? 0.67 : 0.16); j++) {
      const a = f(0, tau),
        dist = f(0.28, 1.11)
      b.dab(
        ...at(dist * cos(a), dist * sin(a)),
        s * f(0.04, 0.2),
        s * f(0.02, 0.076),
        a + angle + f(-0.8, 0.8),
        tint(base, f(-0.6, 0.53) * p.contrast * 0.01),
        f(0.42, 0.95),
        j % 3,
      )
    }
  }
  const heart = (ball ? 0.18 : blue ? 0.27 : pop ? 0.225 : 0.245) * s
  b.dab(x, y, heart, heart * flat, angle, p.ink)
  if (m.pollen) {
    for (let j = 0; j < p.pollen * 0.32; j++) {
      const a = j * 2.4,
        rad = r(0.18, pop ? 1.44 : 1)
      const dots = pop ? (j % 4 ? tint(p.ink, r(-0.3, 0.2)) : p.gold) : mix(p.ink, p.gold, r(0.18, 1))
      b.dab(
        ...at(((rad * heart) / s) * cos(a), ((rad * heart) / s) * sin(a)),
        heart * r(0.1, 0.27),
        heart * r(0.1, 0.22),
        a,
        dots,
      )
    }
    b.dab(x, y, heart * 0.39, heart * 0.34, angle, pop ? 0x5f5130 : p.gold)
  }
}
// One bloom, its head at the origin and its stem hanging below.
export const bloom: Painter = (b) => {
  const { p, m, r } = b
  const size = p.radius * (1 + r(-0.008, 0.008) * p.variance)
  const base = tint(p.base, r(-0.18, 0.08) * p.variance * 0.015)
  const t = 0.62
  b.landmark('bloom', 0, 0, size, base)
  if (m.stems) foliage(b, 0, 0, 0, size, base, (0.62 + t) * p.height * 0.071)
  flower(b, 0, 0, 0, size, t, base)
}
