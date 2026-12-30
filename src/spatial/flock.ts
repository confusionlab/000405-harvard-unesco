import { CatmullRomCurve3, Vector3 } from 'three'
import type { Layer } from '../model.ts'
import { clamp, sin } from '../paint/brush.ts'
import type { Layout } from './layout.ts'

export interface Flower {
  center: Vector3
  pigment: number
  // World-space radius, independent of the scale of the bird layer.
  radius: number
  // Wind displacement in the flock's coordinate system at the current frame.
  sway?: Vector3
}

const seconds = 24
const hz = 16
const frames = seconds * hz
const overlap = 2 * hz
const smooth = (v: number) => {
  const x = clamp(v)
  return x * x * (3 - 2 * x)
}

// The guide supplies the long-range migration through the shot. Birds follow
// its velocity loosely, with independent inertia and local flock interactions.
function route(b: Layout['birds'][number], p: Layer['p'], width: number, travel: number, flowers: Flower[]) {
  const x = width * (p.cx / 100 - 0.5)
  const u = (b.x - x - width / 2) / width
  const h = 510 - p.cy * 10
  const lag = 4.25 * u + 0.13 * sin(b.phase)
  const reach = (p.speed * travel) / 12100
  const lane = sin(b.phase * 3.2 + b.angle)
  const air = (dx: number, dy: number, dz: number) =>
    new Vector3(
      x + dx * reach + b.angle * 85,
      h + (dy * p.bob) / 60 + (p.cy * 10 - b.y) * 0.78,
      -90 + dz * Math.abs(reach) + lane * 76,
    )
  const aim = new Vector3(x + 125 + b.angle * 355, 78, 362 + lane * 138)
  let flower: Flower | undefined
  let best = Infinity
  for (const f of flowers) {
    const score = f.center.distanceToSquared(aim) - 70 * Math.min(f.radius, 32)
    if (score < best) {
      best = score
      flower = f
    }
  }
  const contact = flower?.center.clone() ?? air(125, -85, 285)
  if (flower) contact.y -= Math.min(7, flower.radius * 0.42) * (100 / p.scale)
  const path = new CatmullRomCurve3(
    [
      air(-125, 45, -125),
      air(255, -8, -180),
      air(366, 79, 80),
      air(-65, 30, 195),
      air(-335, -58, 265),
      contact,
      air(472, 14, 565),
      air(200, 78, 488),
      air(-215, 8, 393),
      air(-415, 50, 133),
      air(-210, -55, -195),
      air(-455, 5, -265),
    ],
    true,
    'catmullrom',
  )
  const hit = 10 + lag
  const guide = (time: number, out: Vector3) => {
    path.getPoint(((time - lag + seconds) % seconds) / seconds, out)
    // Ease into a horizontal pass through the head of the flower.
    if (flower) {
      const dt = time - hit
      const weight = 1 - smooth(Math.abs(dt) / 1.65)
      out.y += weight * (contact.y + 113 * dt * dt - out.y)
    }
    return out
  }
  const position = guide(-4, new Vector3())
  const velocity = guide(-4 + 1 / hz, new Vector3())
    .sub(position)
    .multiplyScalar(hz)
  return {
    guide,
    hit,
    flower,
    position,
    velocity,
    next: new Vector3(),
    desired: position.clone(),
    radius: 15 + 9 * b.size,
  }
}
type Bird = ReturnType<typeof route>

// Search outward along sorted X, stopping once neither side can improve the
// seven nearest neighbours. The neighbourhood changes as birds trade places.
function steer(sorted: Bird[], index: number, force: Vector3, near: Bird[], dist: number[]) {
  const bird = sorted[index]
  let left = index - 1,
    right = index + 1,
    n = 0
  while (left >= 0 || right < sorted.length) {
    const dl = left < 0 ? Infinity : bird.position.x - sorted[left].position.x
    const dr = right >= sorted.length ? Infinity : sorted[right].position.x - bird.position.x
    const limit = n < 7 ? 125 ** 2 : dist[6]
    if (Math.min(dl, dr) ** 2 >= limit) break
    const other = dl < dr ? sorted[left--] : sorted[right++]
    const d = bird.position.distanceToSquared(other.position)
    if (d >= limit) continue
    let k = Math.min(n, 6)
    while (k > 0 && dist[k - 1] > d) {
      dist[k] = dist[k - 1]
      near[k] = near[k - 1]
      k--
    }
    dist[k] = d
    near[k] = other
    n = Math.min(7, n + 1)
  }
  force.setScalar(0)
  for (let j = 0; j < n; j++) {
    const other = near[j]
    const gap = Math.max(0.01, Math.sqrt(dist[j]))
    const space = (bird.radius + other.radius) * 0.68
    const separation = (230 * Math.max(0, 1 - gap / space)) / gap
    const cohesion = 1.7 / n
    const alignment = 2.4 / n
    force
      .addScaledVector(other.position, cohesion - separation)
      .addScaledVector(bird.position, separation - cohesion)
      .addScaledVector(other.velocity, alignment)
      .addScaledVector(bird.velocity, -alignment)
  }
  return force.clampLength(0, 360)
}

// Cache fixed simulation steps on demand. Scrubbing, offline exports and
// playback at different frame rates all sample the same periodic trajectory.
export class Flock {
  readonly birds: Bird[]
  private sorted: Bird[]
  private step = -4 * hz
  private samples: Float32Array
  private near: Bird[] = []
  private distances: number[] = []
  private force = new Vector3()
  private goal = new Vector3()
  private delta = new Vector3()
  constructor(layout: Layout, layer: Layer, width: number, travel: number, flowers: Flower[]) {
    this.birds = layout.birds.map((b) => route(b, layer.p, width, travel, flowers))
    this.sorted = [...this.birds]
    this.samples = new Float32Array((frames + overlap) * 3 * this.birds.length)
  }

  private advance() {
    const time = ++this.step / hz
    this.sorted.sort((a, b) => a.position.x - b.position.x)
    // Use the same snapshot for every bird, then integrate all velocities.
    this.sorted.forEach((b, i) => {
      const accel = steer(this.sorted, i, this.force, this.near, this.distances)
      const goal = b.guide(time, this.goal)
      const correction = this.delta.subVectors(goal, b.desired).multiplyScalar(hz)
      accel
        .addScaledVector(correction, 3.6)
        .addScaledVector(b.velocity, -3.6)
        .addScaledVector(b.desired, 4.2)
        .addScaledVector(b.position, -4.2)
      b.desired.copy(goal)
      b.next.copy(b.velocity).addScaledVector(accel.clampLength(0, 550), 1 / hz)
    })
    this.birds.forEach((b, i) => {
      b.velocity.copy(b.next)
      b.position.addScaledVector(b.velocity, 1 / hz)
      b.position.y = Math.max(2, b.position.y)
      if (this.step < -overlap) return
      const offset = ((this.step + overlap) * this.birds.length + i) * 3
      // Blend the free flight into a precise contact pass. Keep this
      // constraint out of the integrator to avoid impulse-like corrections.
      const lock = b.flower ? 1 - smooth((Math.abs(time - b.hit) - 0.12) / 1.9) : 0
      const point = this.delta.copy(b.position).lerp(b.desired, lock)
      // Crossfade the pre-roll and the return flight across the loop seam.
      if (this.step >= frames - overlap) {
        const start = offset - frames * this.birds.length * 3
        this.goal
          .fromArray(this.samples, start)
          .lerp(point, smooth((frames - this.step) / overlap))
          .toArray(this.samples, offset)
      } else point.toArray(this.samples, offset)
    })
  }

  sample(i: number, phase: number, out: Vector3) {
    // The short look-behind for banking can read the cached pre-roll.
    const frame = phase < 0 && phase >= -0.01 ? phase * frames : (phase - Math.floor(phase)) * frames
    const k = Math.floor(frame)
    while (this.step < Math.min(k + 1, frames - 1)) this.advance()
    const a = ((k + overlap) * this.birds.length + i) * 3
    const b = ((((k + 1) % frames) + overlap) * this.birds.length + i) * 3
    out.fromArray(this.samples, a).lerp(this.goal.fromArray(this.samples, b), frame - k)
    const { flower, hit } = this.birds[i]
    if (flower?.sway) out.addScaledVector(flower.sway, 1 - smooth(Math.abs(phase * seconds - hit) / 1.5))
    return out
  }

  pigment(i: number, phase: number) {
    const { flower, hit } = this.birds[i]
    const time = (phase % 1) * seconds
    const elapsed = time - hit
    return flower ? smooth(elapsed / 0.23) * (1 - smooth((time - 20 + (10 - hit) * 0.4) / 2.45)) : 0
  }
}
