import * as T from 'three'
import { clamp, cos, sin, tau } from '../paint/brush.ts'
import type { Layer } from '../model.ts'
import type { Layout } from './layout.ts'
import { Flock, type Flower } from './flock.ts'

// Local +Z points along the bill. Rings taper from a short fanned tail to
// the breast, crown and bill. The two wing sections meet at the wrist.
type Point = [number, number, number]
function surface(draw: (triangle: (a: Point, b: Point, c: Point, shade: number) => void) => void) {
  const xyz: number[] = [],
    colors: number[] = []
  draw((a, b, c, s) => {
    xyz.push(...a, ...b, ...c)
    for (let i = 0; i < 3; i++) colors.push(s, s, s)
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return g
}
function body() {
  return surface((tri) => {
    const rings = [
      [-10, 0, 2.65, 0.22],
      [-5, 0, 1.45, 0.65],
      [-1, 0, 2.7, 2.5],
      [2, 0.2, 2.6, 2.45],
      [4, 1.0, 2.05, 1.95],
      [5.6, 1.1, 1.52, 1.34],
      [6, 1, 0.78, 0.64],
      [9.5, 0.64, 0.02, 0.02],
    ]
    function point(k: number, j: number): Point {
      const [z, y, w, h] = rings[k],
        a = (j * tau) / 8
      return [w * cos(a), y + h * sin(a), z]
    }
    for (let k = 0; k < rings.length - 1; k++)
      for (let j = 0; j < 8; j++) {
        const shade = k === 0 || k === 6 ? 0.35 : j < 4 ? 1 : 0.72
        tri(point(k, j), point(k, j + 1), point(k + 1, j), shade)
        tri(point(k, j + 1), point(k + 1, j + 1), point(k + 1, j), shade)
      }
  })
}
const wrist = 8
function wing(side: number, outer: boolean) {
  return surface((tri) => {
    const leading: Point = [0, 0, outer ? 4 : 2.8]
    const ridge: Point = [0, 0.75, 0]
    const trailing: Point = [0, 0, outer ? -3.2 : -5]
    if (!outer) {
      const a: Point = [side * wrist, 0, 4],
        b: Point = [side * wrist, 0.75, 0],
        c: Point = [side * wrist, 0, -3.2]
      tri(leading, ridge, a, 1.14)
      tri(a, ridge, b, 1)
      tri(ridge, trailing, b, 0.86)
      tri(b, trailing, c, 0.69)
    } else {
      let tip: Point = [side * 11, -0.8, -3.4]
      tri(leading, ridge, tip, 0.96)
      for (let i = 0; i < 5; i++) {
        const k = i / 5
        const end: Point = [side * (10.7 - 7 * k), -0.8, -4.1 - k]
        const base: Point = [side * (8.8 - 11 * k), -0.61 + 0.76 * k, -3.2]
        tri(ridge, tip, end, 0.82 - 0.07 * i)
        tri(ridge, end, i === 4 ? trailing : base, 0.61 - 0.05 * i)
        tip = base
      }
    }
  })
}

interface Bed extends T.Group {
  blooms: Flower[]
}
export class Starlings {
  private flock?: Flock
  private beds: Bed[] = []
  private travel = -1
  private parts: T.InstancedMesh[]
  private plumage: T.Color[]
  private pigment: T.Color[] = []
  private layout: Layout
  private layer: Layer
  private width: number
  private group: T.Group
  private wind: (() => void)[] = []

  constructor(group: T.Group, layer: Layer, layout: Layout, width: number) {
    this.layout = layout
    this.layer = layer
    this.width = width
    this.group = group
    const opacity = layer.p.opacity / 100
    const material = new T.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      side: T.DoubleSide,
      roughness: 0.76,
      opacity,
      transparent: opacity < 1,
    })
    this.plumage = layout.birds.map((b) => new T.Color(b.col).multiplyScalar(0.37))
    this.parts = [body(), wing(-1, false), wing(-1, true), wing(1, false), wing(1, true)].map((g) => {
      const mesh = new T.InstancedMesh(g, material, layout.birds.length)
      mesh.castShadow = true
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      group.add(mesh)
      return mesh
    })
  }

  bind(beds: Bed[], travel: number) {
    if (
      this.flock &&
      this.travel === travel &&
      beds.length === this.beds.length &&
      beds.every((b, i) => b === this.beds[i])
    )
      return
    this.beds = beds
    this.travel = travel
    this.group.updateMatrix()
    const inverse = this.group.matrix.clone().invert()
    const direction = new T.Vector3(1, 0, 0).applyMatrix3(new T.Matrix3().setFromMatrix4(inverse))
    const flowers: Flower[] = []
    this.wind = []
    for (const bed of beds) {
      const rest = new T.Matrix4().compose(bed.position, bed.quaternion, bed.scale)
      const transform = new T.Matrix4().multiplyMatrices(inverse, rest)
      for (const f of bed.blooms) {
        const sway = new T.Vector3()
        flowers.push({
          ...f,
          radius: f.radius * bed.scale.x,
          center: f.center.clone().applyMatrix4(transform),
          sway,
        })
        this.wind.push(() =>
          sway.copy(direction).multiplyScalar(f.center.y * (bed.matrix.elements[4] - rest.elements[4])),
        )
      }
    }
    this.flock = new Flock(this.layout, this.layer, this.width, travel, flowers)
    this.pigment = this.flock.birds.map(({ flower }) => {
      const color = new T.Color(flower?.pigment ?? 0)
      return color.offsetHSL(0, 0.16, 0.06).multiplyScalar(1.25)
    })
  }

  draw(phase: number) {
    phase %= 1
    const flock = this.flock!
    for (const move of this.wind) move()
    const p = this.layer.p
    const center = new T.Vector3(),
      incoming = new T.Vector3(),
      outgoing = new T.Vector3()
    const right = new T.Vector3(),
      up = new T.Vector3(),
      forward = new T.Vector3()
    const frame = new T.Matrix4(),
      hinge = new T.Matrix4(),
      roll = new T.Matrix4()
    const color = new T.Color()
    this.layout.birds.forEach((b, i) => {
      flock.sample(i, phase, center)
      flock
        .sample(i, phase - 0.006, incoming)
        .sub(center)
        .negate()
      flock.sample(i, phase + 0.006, outgoing).sub(center)
      forward.addVectors(incoming, outgoing).normalize()
      if (forward.lengthSq() < 0.1) forward.z = 1
      right.set(forward.z, 0, -forward.x).normalize()
      if (right.lengthSq() < 0.1) right.set(1, 0, 0)
      up.crossVectors(forward, right)
      const bank = clamp(incoming.sub(outgoing).dot(right) * 0.14, -1.08, 1.08)
      const size = p.size * 0.007 + b.size * 0.55
      frame
        .makeBasis(right, up, forward)
        .multiply(roll.makeRotationZ(bank))
        .scale(up.setScalar(size))
        .setPosition(center)
      this.parts[0].setMatrixAt(i, frame)
      const t = tau * phase
      const beat = t * Math.round(p.beats * (1.85 + 0.17 * cos(b.phase))) + b.phase + sin(t * 5 + b.phase)
      const glide = clamp(0.74 + 0.52 * sin(7 * t + b.phase) + forward.y * 0.55, 0.08, 1)
      const stroke = 0.18 + 0.89 * glide * sin(beat)
      const flex = -0.19 - 0.56 * glide * cos(beat)
      for (let j = 0; j < 2; j++) {
        const side = j * 2 - 1
        hinge.copy(frame).multiply(roll.makeRotationZ(side * stroke))
        this.parts[1 + 2 * j].setMatrixAt(i, hinge)
        hinge.multiply(roll.makeTranslation(side * wrist, 0, 0)).multiply(roll.makeRotationZ(side * flex))
        this.parts[2 + 2 * j].setMatrixAt(i, hinge)
      }
      color.copy(this.plumage[i]).lerp(this.pigment[i], flock.pigment(i, phase))
      for (const mesh of this.parts) mesh.setColorAt(i, color)
    })
    for (const mesh of this.parts) {
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor!.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }
}
