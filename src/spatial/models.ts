import * as T from 'three'
import type { Layer } from '../model'
import { clamp, cos, sin, tau, mix, tint, random, hash } from '../paint/brush.ts'
import type { Layout } from './layout'
import { Starlings } from './starlings.ts'
import type { Flower } from './flock'

// The ground extends toward the camera as the painted y coordinate increases.
// Screen-space sizes stay in paper units, while the solid study uses world units.
const depth = (y: number) => (y - 700) * 1.65
type Point = [number, number, number]
const v = (a: Point) => new T.Vector3(...a)
const up = new T.Vector3(0, 1, 0)
const geometry = {
  box: new T.BoxGeometry(2, 2, 2),
  oval: new T.IcosahedronGeometry(1, 1),
  leaf: new T.OctahedronGeometry(1),
  bud: new T.IcosahedronGeometry(1, 0),
  stick: new T.CylinderGeometry(0.78, 1, 2, 6),
  cone: new T.ConeGeometry(1, 2, 6),
}
type Shape = keyof typeof geometry
interface Piece {
  matrix: T.Matrix4
  color: number
}
export function disposeShapes() {
  for (const g of Object.values(geometry)) g.dispose()
}
export class Model extends T.Group {
  blooms: Flower[] = []
  starlings?: Starlings
  pieces = new Map<Shape, Piece[]>()
  tick: ((t: number, strength: number) => void)[] = []
  private mat: T.MeshStandardMaterial
  constructor(layer: Layer) {
    super()
    this.name = layer.id
    const opacity = layer.p.opacity / 100
    this.mat = new T.MeshStandardMaterial({
      flatShading: true,
      roughness: 0.92,
      opacity,
      transparent: opacity < 1,
    })
  }
  addPart(type: Shape, pos: Point, size: Point, color: number, rotation: Point | T.Quaternion = [0, 0, 0]) {
    const q =
      rotation instanceof T.Quaternion ? rotation : new T.Quaternion().setFromEuler(new T.Euler(...rotation))
    const matrix = new T.Matrix4().compose(v(pos), q, v(size))
    if (!this.pieces.has(type)) this.pieces.set(type, [])
    this.pieces.get(type)!.push({ matrix, color })
  }
  stem(a: Point, b: Point, r: number, color: number, type: Shape = 'stick') {
    const d = v(b).sub(v(a))
    this.addPart(
      type,
      [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      [r, d.length() * 0.51, r],
      color,
      new T.Quaternion().setFromUnitVectors(up, d.normalize()),
    )
  }
  finish() {
    for (const [shape, pieces] of this.pieces) {
      const mesh = new T.InstancedMesh(geometry[shape], this.mat, pieces.length)
      pieces.forEach(({ matrix, color }, i) => {
        mesh.setMatrixAt(i, matrix)
        mesh.setColorAt(i, new T.Color(color))
      })
      mesh.castShadow = mesh.receiveShadow = true
      this.add(mesh)
    }
    this.pieces.clear()
    this.traverse((child) => (child.userData.layer = this.name))
  }
  dispose() {
    this.removeFromParent()
    this.traverse((child) => {
      if (child instanceof T.InstancedMesh) child.dispose()
      if (child instanceof T.Mesh) {
        if (!Object.values(geometry).includes(child.geometry)) child.geometry.dispose()
        if (child.material !== this.mat) child.material.dispose()
      }
    })
    this.mat.dispose()
  }
}
function terrain(model: Model, l: Layer, width: number, layout: Layout) {
  const p = l.p
  const rows = layout.ridges.length
  const isHill = l.kind === 'hills'
  const geo = new T.PlaneGeometry(1, 1, 164, isHill ? Math.max(1, rows * 12) : 104)
  const pos = geo.attributes.position,
    uv = geo.attributes.uv
  const colors = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    // Concentrate subdivisions near the edited patch and continue the terrain
    // beyond it until it fades into the horizon at oblique camera angles.
    const sx = pos.getX(i) * 2,
      x = sx * width + Math.pow(sx, 7) * 5100,
      u = x + width * 0.5,
      t = 1 - uv.getY(i)
    let z, y, c
    if (isHill) {
      const q = t * rows,
        k = Math.min(rows - 1, Math.floor(q)),
        ridge = layout.ridges[k]
      y = -8 + Math.sin((q - k) * Math.PI) * Math.max(4, (471 - ridge.yAt(u)) * 0.97)
      z = -580 - (1 - t) * (350 + rows * 150)
      c = ridge.col
    } else {
      const v = t * 2 - 1
      z = v * 1300 + Math.pow(v, 7) * 4900
      // A standalone meadow can stop at the same far edge as the painted field.
      if (p.extension < 100) {
        const far = depth(layout.rim!(clamp(u, 0, width)))
        const field = far + (1000 - far) * t
        z = field + (z - field) * (p.extension / 100)
      }
      const paperY = 700 + z / 1.65
      const outskirts = clamp(Math.max(Math.abs(x) - width * 0.5, Math.abs(z) - 840) / 650)
      y = -1 + outskirts * (sin(x * 0.005 + z * 0.006) * 27 + cos(z * 0.008 - x * 0.004) * 17)
      const h = layout.hue!(u, clamp(paperY, layout.rim!(u), 1000))
      c = mix(h, p.base, outskirts * 0.65)
    }
    pos.setXYZ(i, x, y, z)
    new T.Color(c).toArray(colors, i * 3)
  }
  geo.setAttribute('color', new T.BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  const mesh = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      side: T.DoubleSide,
      transparent: p.opacity < 100,
      opacity: p.opacity * 0.01,
    }),
  )
  mesh.receiveShadow = true
  model.add(mesh)
}

export function buildModel(l: Layer, layout: Layout, width: number, seed: number) {
  const model = new Model(l),
    p = l.p,
    m = l.mods,
    k = l.kind
  const r = random(hash(l.kind, seed + p.seed * 971)),
    half = width * 0.5
  const anchorX = (p.cx ?? 50) * width * 0.01 - half,
    anchorZ = depth((p.cy ?? 50) * 10)
  const part = model.addPart.bind(model),
    stem = model.stem.bind(model)
  const box = (x: number, y: number, z: number, a: number, b: number, c: number, col: number, angle = 0) =>
    part('box', [x, y, z], [a, b, c], col, [angle, 0, 0])
  const ball = (
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    c: number,
    col: number,
    rot: Point = [0, 0, 0],
  ) => part('oval', [x, y, z], [a, b, c], col, rot)
  if (k === 'meadow' || k === 'hills') terrain(model, l, width, layout)
  if (k === 'sky' && m.sun && p.sun > 0) {
    const sun = new T.Mesh(geometry.oval, new T.MeshBasicMaterial({ color: p.sunColor, fog: false }))
    sun.scale.setScalar(p.sun * 1.4)
    sun.position.set(anchorX * 1.65, 690 - p.cy * 13, -1710)
    model.add(sun)
  }
  if (k === 'hills' && m.hedges) {
    for (const ridge of layout.ridges)
      for (let i = 0; i < p.hedges; i++) {
        const x = r(-width, width),
          h = r(15, 32)
        const z =
          -580 -
          (1 - (layout.ridges.indexOf(ridge) + 0.5) / layout.ridges.length) * (350 + layout.ridges.length * 150)
        const y = -8 + 0.97 * Math.max(0, 471 - ridge.yAt(x + half))
        part('bud', [x, y - 6, z], [h * 0.61, h, h * 0.64], mix(p.dark, ridge.col, r(0.1, 0.47)))
      }
  }
  for (const cloud of layout.clouds) {
    const s = cloud.radius
    ball(
      (cloud.cx - half) * 1.55,
      630 - cloud.cy * 1.15,
      -1030 + sin(cloud.index * 3) * 320 + r(-32, 32),
      s * 1.47,
      s * 0.77,
      s,
      mix(p.white, p.shadow, r(0, 0.44)),
    )
  }
  if (layout.birds.length) model.starlings = new Starlings(model, l, layout, width)
  for (const [i, post] of layout.posts.entries()) {
    const x = post.x - half,
      z = depth(post.y) - 90
    box(x, p.length * 0.5, z, 2.8, p.length * 0.52, 2.8, p.wood)
    if (i && m.rails)
      for (let j = 1; j <= p.rails; j++) {
        const prev = layout.posts[i - 1],
          y = (p.length * j) / (p.rails + 0.7)
        stem([x, y, z], [prev.x - half, y, depth(prev.y) - 90], 2, p.wood, 'box')
      }
  }
  if (k === 'cottage') {
    const s = p.width / 238,
      X = anchorX,
      Z = anchorZ
    const block = (x: number, y: number, z: number, w: number, h: number, d: number, c: number, a = 0) =>
      box(X + x * s, y * s, Z + z * s, w * s, h * s, d * s, c, a)
    block(0, 39, 0, 108, 40, 57, p.wall)
    const slope = Math.atan2(p.rise, 60)
    for (const side of [-1, 1]) {
      block(0, 79 + p.rise * 0.5, side * 31, 118, 4, Math.hypot(60, p.rise) * 0.55, p.roof, side * slope)
    }
    // Triangular gables below the two sloping roof panels.
    for (const side of [-1, 1]) {
      const face = new T.BufferGeometry()
      const x = X + side * 108 * s
      face.setAttribute(
        'position',
        new T.Float32BufferAttribute(
          [x, 78 * s, Z - 57 * s, x, 78 * s, Z + 57 * s, x, (79 + p.rise) * s, Z],
          3,
        ),
      )
      face.computeVertexNormals()
      const wall = new T.Mesh(
        face,
        new T.MeshStandardMaterial({
          color: p.wall,
          side: T.DoubleSide,
          opacity: p.opacity / 100,
          transparent: p.opacity < 100,
        }),
      )
      model.add(wall)
    }
    block(-15, 18, 58, 11, 18, 2, p.door)
    block(-15, 1, 64, 15, 2, 7, 0xab936f)
    if (m.windows) {
      for (const side of [-1, 1]) {
        for (let i = 0; i < p.windows; i++)
          block(
            ((i - (p.windows - 1) * 0.5) * 148) / Math.max(p.windows - 1, 1),
            60,
            58 * side,
            9,
            10,
            1.6,
            p.glass,
          )
        for (const x of [-76, 57]) block(x, 22, side * 58, 10, 11, 1.6, p.glass)
        block(side * 109, 43, 0, 1.6, 12, 10, p.glass)
      }
    }
    if (m.chimneys)
      for (let i = 0; i < p.chimneys; i++) {
        const x = -84 + (i * 145) / Math.max(1, p.chimneys - 1)
        block(x, 78 + p.rise, 0, 8, 24, 9, p.wall)
        block(x, 102 + p.rise, 0, 10, 3, 11, 0x885346)
      }
    if (m.roses)
      for (let i = 0; i < p.roses; i++) {
        const h = r(4, 67)
        ball(
          X + (27 + r(-1, 1) * h * 0.34) * s,
          h * s,
          Z + 62 * s,
          4 * s,
          5 * s,
          4 * s,
          i % 3 ? 0x395524 : p.rose,
        )
      }
  }
  if (k === 'fox') {
    const s = p.length / 161,
      X = anchorX,
      Z = anchorZ
    const coat = (x: number, y: number, z: number, a: number, b: number, c: number, col: number, angle = 0) =>
      ball(X + x * s, y * s, Z + z * s, a * s, b * s, c * s, col, [0, 0, angle])
    coat(-9, 34, 0, 39, 14, 14, p.fur)
    coat(-41, 39, 0, 13, 18, 12, p.fur, 0.6)
    coat(-54, 47, 0, 16, 13, 13, p.fur)
    coat(-65, 43, 0, 12, 6, 7, p.cream)
    coat(-76, 44, 0, 3, 3, 3, p.dark)
    coat(-44, 31, 0, 8, 12, 10, p.cream, 0.42)
    for (const side of [-1, 1]) {
      part('cone', [X - 53 * s, 62 * s, Z + side * 8 * s], [6 * s, 10 * s, 6 * s], p.fur, [
        side * 0.26,
        0,
        -0.13,
      ])
      coat(-61, 50, side * 10, 2, 2, 2, p.dark)
      for (const leg of [-35, 18]) {
        const a = leg + side * (leg < 0 ? 6 : -7)
        stem([X + leg * s, 33 * s, Z + side * 7 * s], [X + a * s, 12 * s, Z + side * 8 * s], 5 * s, p.fur)
        stem([X + a * s, 14 * s, Z + side * 8 * s], [X + (a - 2) * s, s, Z + side * 8 * s], 3.5 * s, p.dark)
      }
    }
    for (let i = 0; m.tail && i < 14; i++) {
      const t = i / 13,
        d = s * (3 + 8 * sin(t * Math.PI))
      const tail = new T.Mesh(
        geometry.oval,
        new T.MeshStandardMaterial({
          color: t > 0.77 ? p.cream : p.fur,
          flatShading: true,
          opacity: p.opacity / 100,
          transparent: p.opacity < 100,
        }),
      )
      tail.scale.set(6 * s, d, d)
      tail.castShadow = true
      tail.position.set(X + (22 + t * p.tail * 0.61) * s, (38 - 17 * sin(t * 2.4) + p.curl * t) * s, Z)
      model.add(tail)
      model.tick.push((time, strength) => {
        tail.position.z = Z + t * t * sin(time * p.cycles) * s * p.twitch * 0.23 * strength
      })
    }
  }
  for (const tree of layout.trees) {
    const at = ([x, y, z]: Point): Point => [tree.rootX - half + x, y, depth(tree.rootY) + tree.depthOffset + z]
    if (m.branches) for (const limb of tree.limbs) stem(at(limb.a), at(limb.b), limb.radius, limb.color)
    const fir = p.species === 3
    if (m.leaves && p.density > 0)
      tree.sprays.forEach(({ center, radius, color, hang, angle }, i) => {
        const f = random(tree.seed + i * 7919)
        const [x, y, z] = at(center)
        const s = radius * Math.sqrt(p.density / 69) * 0.92
        const length = hang || s * (fir ? 0.54 : 0.86)
        // A shaded core keeps the crown readable at distance. Individual flattened
        // leaves break up its edge, particularly against the sky.
        part('bud', [x, y, z], [s, length, s * 0.93], tint(color, -0.12), [0, angle, f(-0.27, 0.27)])
        const count = Math.min(22, Math.ceil(p.density * (hang ? 0.075 : 0.135)))
        for (let j = 0; j < count; j++) {
          const a = j * 2.4 + angle,
            u = f(-0.91, 0.98),
            d = Math.sqrt(1 - u * u) * s * f(0.77, 1.22)
          const size = Math.min(radius * 0.75, p.leaf * f(0.74, 1.88))
          const gold = f(),
            shade = f(-0.24, 0.31) + u * 0.13
          const hue = m.gild && gold < p.gild * 0.002 ? p.foil : tint(color, shade)
          part(
            'leaf',
            [x + cos(a) * d, y + length * u, z + sin(a) * d],
            [size * (hang ? 0.42 : 1), size * 0.29, size * (fir ? 1.82 : 0.73)],
            hue,
            [f(-0.85, 0.85), -a, hang ? 1.44 : f(-0.96, 0.96)],
          )
        }
      })
    if (m.spirals) {
      const f = random(tree.seed)
      for (let j = 0; j < p.coils; j++) {
        const { center, radius } = tree.sprays[Math.floor(f(0, tree.sprays.length))]
        const [x, y, z] = at(center)
        let last: Point = [x, y, z + radius]
        for (let q = 1; q <= 24; q++) {
          const a = q * 0.46 + j,
            d = (p.loopSize * q) / 24
          const next: Point = [x + cos(a) * d, y + sin(a) * d, z + radius]
          stem(last, next, 1.2, p.thread)
          last = next
        }
      }
    }
  }
  for (const g of layout.grass) {
    const x = g.x - half,
      z = depth(g.y)
    stem([x, 0, z], [x + g.dx * 0.39, g.h * 0.36, z + g.dx * 0.17], g.weight * 0.9, g.col, 'cone')
    if (m.seeds && r() < p.seeds * 0.01)
      part('bud', [x + g.dx * 0.39, g.h * 0.36, z + g.dx * 0.17], [1.8, p.size * 0.073, 1.8], p.light)
  }
  for (const f of layout.blooms) {
    const small = k === 'wildflowers'
    const x = f.x - half,
      z = depth(f.y),
      s = f.size * (small ? 0.91 : 0.68)
    const height = small ? 7 + s * 3 : p.height * r(0.22, 0.46) + s * 0.55
    model.blooms.push({ center: new T.Vector3(x, height, z), radius: s, pigment: f.base })
    const dx = r(-0.2, 0.2) * height
    if (small || m.stems) stem([x + dx, 0, z], [x, height, z], small ? 0.64 : 1.38, p.stem ?? 0x496235)
    if (small) {
      part('bud', [x, height, z], [s, s * 0.81, s], f.base)
      continue
    }
    if (m.stems)
      for (let j = 0; j < p.leaves; j++) {
        const t = r(0.14, 0.78),
          a = j * 2.4
        part(
          'bud',
          [x + dx * (1 - t) + cos(a) * s * 0.6, height * t, z + sin(a) * s * 0.6],
          [s * 0.82, s * 0.16, s * 0.26],
          tint(p.stem, r(-0.06, 0.32)),
          [0, -a, 0.53],
        )
      }
    const tilt = p.tilt * 0.012 * r(0.4, 1.3)
    if (k === 'alliums') ball(x, height, z, s, s, s, f.base)
    for (let j = 0; j < p.petals; j++) {
      const angle = (j * tau) / p.petals,
        d = s * 0.58,
        dy = d * sin(angle) * sin(tilt)
      part(
        'bud',
        [x + d * cos(angle), height + dy, z - d * sin(angle) * cos(tilt)],
        [s * 0.66, s * 0.17, s * (k === 'poppies' ? 0.5 : 0.21)],
        mix(f.base, p.light, r(0.06, 0.48)),
        [tilt, angle, 0.22],
      )
    }
    ball(
      x,
      height + 1,
      z,
      s * 0.34,
      s * 0.31,
      s * 0.34,
      m.pollen ? mix(p.ink, p.gold, p.pollen * 0.004) : p.ink,
    )
  }
  model.finish()
  const pivot = new T.Vector3(anchorX, 0, anchorZ)
  model.scale.setScalar(p.scale * 0.01)
  model.rotation.y = (-p.rotation * Math.PI) / 180
  model.position.copy(pivot).sub(
    pivot
      .clone()
      .multiplyScalar(p.scale * 0.01)
      .applyQuaternion(model.quaternion),
  )
  model.position.x += width * p.x * 0.01
  model.position.z += p.y * 16.5
  return model
}
