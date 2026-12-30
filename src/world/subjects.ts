import { type Painter, type XY, tint, mix, sin, cos, clamp, pi } from '../paint/brush.ts'

export const fence: Painter = (b) => {
  const { p, r, w } = b
  let last: XY = [0, 0]
  for (let i = 0; i <= p.posts; i++) {
    const x = ((i - 0.2) * w) / (p.posts - 0.4),
      y = p.line * 10 + sin(x * 0.007) * 10 + sin(x * 0.019) * 5 - (x / w - 0.5) * 18
    const dx = r(-4, 4)
    b.layout?.posts.push({ x, y, dx })
    b.line(x, y, x + dx, y - p.length * r(0.9, 1.21), r(2.6, 5.1), tint(p.wood, r(-0.23, 0.25)))
    b.line(x - 1.4, y - 1, x - 1.4 + dx, y - p.length, 0.92, 0xffdda6, 0.87)
    if (i && b.m.rails)
      for (let j = 1; j <= p.rails; j++) {
        const offset = (j * p.length) / (p.rails + 0.7)
        b.line(last[0], last[1] - offset, x + dx, y - offset, r(1.4, 3.3), p.wood)
      }
    last = [x + dx, y]
  }
}

export const cottage: Painter = (b) => {
  const { p, m, r } = b,
    [x, y] = b.anchor,
    k = p.width / 238
  const at = (u: number, v: number): XY => [x + u * k, y + v * k]
  const paint = (pts: XY[], color: number) =>
    b.poly(
      pts.map((pt) => at(...pt)),
      color,
      1.8 * k,
    )
  const line = (a: number, d: number, e: number, f: number, size: number, c: number, alpha = 1) =>
    b.line(...at(a, d), ...at(e, f), size * k, c, alpha)
  const h = 76 + p.rise
  if (m.chimneys)
    for (let i = 0; i < p.chimneys; i++) {
      const u = -99 + i * (136 / Math.max(p.chimneys - 1, 1))
      line(u, -92, u - 1, -h - 15, 16, p.wall)
      line(u + 6, -94, u + 6, -h - 15, 4, tint(p.wall, -0.34))
      for (let j = 0; j < 2; j++) line(u + j * 9 - 5, -h - 15, u + j * 9 - 5, -h - 24, 5, 0x8e5440)
      line(u - 10, -h - 16, u + 10, -h - 16, 3, 0x71534b)
    }
  paint(
    [
      [-118, 1],
      [-115, -83],
      [66, -h + 5],
      [67, -3],
    ],
    p.wall,
  )
  paint(
    [
      [59, -2],
      [60, -h + 4],
      [120, -84],
      [119, -2],
    ],
    tint(p.wall, -0.14),
  )
  paint(
    [
      [-121, -79],
      [-105, -h],
      [62, -h - 1],
      [77, -81],
    ],
    p.roof,
  )
  paint(
    [
      [58, -80],
      [63, -h],
      [113, -80],
    ],
    tint(p.wall, -0.11),
  )
  line(63, -h, 124, -81, 7, p.roof)
  line(65, -h + 2, 122, -80, 2.5, 0x282635)
  line(-118, -79, 59, -81, 3.3, tint(p.roof, -0.35))
  line(-111, -h + 1, 64, -h - 1, 2.5, 0x947560)
  if (m.flecks) {
    for (let i = 0; i < p.flecks * 5; i++) {
      const v = r(-h + 4, -82),
        u = r(-110 + (-v - 89) * 0.2, 57)
      line(
        u,
        v,
        u + r(1, 10),
        v + r(-1, 1),
        r(0.7, 2.4),
        tint(p.roof, r(-0.61, 0.47) * p.contrast * 0.01),
        0.72,
      )
    }
    for (let i = 0; i < p.flecks * 2.8; i++) {
      const u = r(-114, 114),
        v = r(-74, -4)
      line(u, v, u + r(1, 7), v + 1, r(1, 5), tint(p.wall, r(-0.37, 0.5) * p.contrast * 0.01), 0.57)
    }
  }
  line(-20, -1, -20, -35, 22, tint(p.door, -0.35))
  line(-21, -1, -21, -34, 17, p.door)
  line(-34, -36, -6, -36, 3, 0x824534)
  line(-36, -2, -5, -2, 3, 0xb49a78)
  for (let i = 0; i < 4; i++) line(-28 + i * 4, -30, -28 + i * 4, -4, 1.4, tint(p.door, 0.34), 0.64)
  b.dab(...at(-15, -16), 2 * k, 2 * k, 0, 0xffd276)
  if (m.windows) {
    function windowAt(u: number, v: number, z = 1) {
      line(u, v - 9 * z, u, v + 9 * z, 16 * z, p.glass)
      for (const dx of [-1, 1]) line(u + 10 * dx * z, v - 9 * z, u + 10 * dx * z, v + 10 * z, 3 * z, p.door)
      line(u, v - 10 * z, u, v + 9 * z, 1.6 * z, p.wall)
      line(u - 8 * z, v, u + 8 * z, v, 1.5 * z, p.wall)
      line(u - 11 * z, v + 10 * z, u + 11 * z, v + 10 * z, 2 * z, p.roof)
    }
    for (let i = 0; i < p.windows; i++)
      windowAt(-30 + ((i - (p.windows - 1) * 0.5) * 139) / Math.max(1, p.windows - 1), -65, 0.84)
    windowAt(-88, -24)
    windowAt(30, -24)
    windowAt(94, -36, 0.79)
  }
  if (m.roses) {
    const f = b.fork(312)
    for (let i = 0; i < 13; i++) {
      const dx = f(-27, 34),
        dy = f(-73, -29)
      b.curve(...at(53, 0), ...at(48, -24), ...at(51 + dx, dy), 2 * k, 0x4d4930, 0.32)
      for (let j = 0; j < p.roses * 0.29; j++) {
        const t = f(0.3, 1)
        b.dab(
          ...at(52 + dx * t + f(-6, 6), dy * t + f(-6, 6)),
          f(1, 4) * k,
          f(1, 2.6) * k,
          f(-2, 2),
          f() < 0.64 ? 0x476032 : tint(p.rose, f(-0.25, 0.36)),
        )
      }
    }
  }
  const f = b.fork(993)
  for (let j = 0; j < 145; j++)
    b.dab(
      ...at(f(-127, 127), f(-3, 6)),
      f(1, 4) * k,
      f(1, 6) * k,
      f(-1, 1),
      tint(0x99942f, f(-0.53, 0.37)),
      0.86,
      2,
    )
}

export const fox: Painter = (b) => {
  const { p, m, r } = b,
    [x, y] = b.anchor,
    k = p.length / 161
  const at = (u: number, v: number): XY => [x + (u - 80) * k, y + (v - 57) * k]
  const fill = (points: XY[], color: number) =>
    b.poly(
      points.map((pt) => at(...pt)),
      color,
      1.26 * k,
    )
  const stroke = (a: number, d: number, e: number, f: number, s: number, c: number) =>
    b.line(...at(a, d), ...at(e, f), s * k, c)
  const { dark, fur, cream } = p
  b.dab(...at(74, 58), 65 * k, 5 * k, -0.03, 0x343c1b, 0.26)
  if (m.tail) {
    for (let j = 0; j < 48; j++) {
      const t = j / 47,
        X = 86 + t * 78 * p.tail * 0.01,
        Y = 21 + 20 * sin(t * 2.51) - p.curl * t
      const rad = k * (3 + 10 * sin(pi * t) ** 0.72)
      b.motion = t * t
      b.pivot = 0
      const c = t > 0.78 ? cream : tint(fur, -0.21)
      b.dab(...at(X, Y), rad * 0.73, rad, -0.26 + 0.73 * t, c)
      b.dab(...at(X, Y - (rad / k) * 0.42), rad * 0.78, rad * 0.43, -0.23 + 0.83 * t, tint(c, 0.16))
    }
    b.motion = 0
  }
  fill(
    [
      [36, 26],
      [43, 29],
      [30, 50],
      [23, 58],
      [15, 58],
      [22, 53],
      [27, 46],
    ],
    dark,
  )
  fill(
    [
      [83, 24],
      [91, 26],
      [87, 43],
      [78, 59],
      [68, 60],
      [73, 55],
      [79, 41],
    ],
    dark,
  )
  fill(
    [
      [17, 18],
      [27, 12],
      [42, 16],
      [74, 12],
      [92, 14],
      [102, 21],
      [104, 29],
      [111, 46],
      [125, 52],
      [126, 56],
      [116, 56],
      [102, 48],
      [90, 36],
      [69, 35],
      [53, 40],
      [46, 50],
      [44, 65],
      [35, 65],
      [38, 59],
      [37, 40],
      [25, 34],
    ],
    fur,
  )
  fill(
    [
      [96, 39],
      [102, 36],
      [111, 46],
      [125, 52],
      [126, 56],
      [116, 56],
      [102, 48],
    ],
    dark,
  )
  fill(
    [
      [37, 48],
      [46, 45],
      [44, 64],
      [34, 65],
      [38, 59],
    ],
    dark,
  )
  fill(
    [
      [0, 21],
      [13, 14],
      [12, -3],
      [24, 10],
      [34, -4],
      [32, 15],
      [44, 21],
      [34, 35],
      [17, 26],
    ],
    fur,
  )
  fill(
    [
      [1, 21],
      [15, 21],
      [26, 18],
      [23, 25],
      [36, 33],
      [37, 42],
      [27, 36],
      [15, 27],
    ],
    cream,
  )
  fill(
    [
      [14, 0],
      [21, 11],
      [15, 12],
    ],
    dark,
  )
  fill(
    [
      [27, 10],
      [34, -3],
      [31, 11],
    ],
    dark,
  )
  if (m.flecks)
    for (let i = 0; i < p.flecks * 2.2; i++) {
      const a = r(33, 95),
        d = r(16, 33)
      stroke(a, d, a + r(2, 8), d + r(-2, 3), r(0.65, 2), tint(fur, r(-0.42, 0.4) * p.contrast * 0.01))
    }
  stroke(35, 16, 74, 13, 1.8, tint(fur, 0.42))
  stroke(75, 13, 92, 15, 1.8, tint(fur, 0.4))
  b.dab(...at(15, 16), 2.1 * k, 1.56 * k, -0.14, 0x23191c)
  b.dab(...at(1, 21), 3 * k, 2 * k, 0.1, 0x221922)
}

export const birds: Painter = (b) => {
  const { p, w } = b
  for (let i = 0; i < p.count; i++) {
    const r = b.fork(i),
      t = r(-1, 1),
      a = r(-0.55, 0.48),
      size = p.size * 0.01 * (i === 0 ? 1.86 : r(0.28, 1.12))
    const x = w * (p.cx * 0.01 + t * p.spread * 0.0082),
      y = p.cy * 10 + p.arc * sin(4 * t + 1) + r(-68, 67)
    const lift = r(-1.3, 0.16),
      col = tint(p.dark, r(-0.32, 0.18))
    b.pivot = r(-pi, pi)
    b.layout?.birds.push({ x, y, size, col, phase: b.pivot, angle: a })
    const at = (u: number, v: number): XY => [
      x + size * (u * cos(a) - v * sin(a)),
      y + size * (u * sin(a) + v * cos(a)),
    ]
    b.dab(x, y, size * 5, size * 2.4, a - 0.29, col)
    b.dab(...at(4, -1.2), 2.3 * size, 1.86 * size, a, col)
    b.line(...at(-3, 1), ...at(-8, 4), size * 2.5, col)
    for (const dir of [-1, 1]) {
      for (let j = 0; j < 8; j++) {
        const q = (j + 0.5) / 8,
          dx = dir * (q * 18),
          dy = lift * q * 8 - 5 * sin(q * 2.9)
        b.motion = q * dir * 0.49
        b.flap = q * 9
        b.dab(
          ...at(dx, dy),
          size * 2.7,
          size * (1 - q) * 3.6,
          a + dir * Math.atan2(lift * 8 - 14 * cos(q * 2.9), 18),
          col,
          0.99,
          2,
        )
      }
      b.flap = 0
      b.motion = 0
    }
  }
}
