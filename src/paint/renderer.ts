import { Projection } from './projection'
import * as T from 'three'
import { Layout } from '../spatial/layout'
import { SpatialScene } from '../spatial/scene'
export type ViewMode = '3D' | 'Strokes' | 'Final composite'
import { type Layer, type Painting } from '../model.ts'
import { painters } from '../world/index.ts'
import { Brush, random, stride, pi } from './brush.ts'
import { strokeVertex, strokeFragment, finishVertex, finishFragment } from './shaders.ts'

function fiberTexture() {
  const r = random(409),
    pixels = Uint8Array.from({ length: 256 * 256 * 4 }, () => r(0, 256))
  const t = new T.DataTexture(pixels, 256, 256, T.RGBAFormat)
  t.magFilter = t.minFilter = T.LinearFilter
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.needsUpdate = true
  return t
}
const uniform = (value: unknown) => ({ value })
const quad = () => new T.PlaneGeometry(2, 2)
function batch(b: Brush, fibers: T.Texture) {
  const g = new T.InstancedBufferGeometry(),
    plane = quad()
  g.index = plane.index
  g.setAttribute('position', plane.attributes.position)
  const buffer = new T.InstancedInterleavedBuffer(b.buffer.slice(0, b.n * stride), stride)
  for (const [i, name] of ['mark', 'ink', 'movement'].entries())
    g.setAttribute(name, new T.InterleavedBufferAttribute(buffer, 4, i * 4))
  g.instanceCount = b.n
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: T.DoubleSide,
    vertexShader: strokeVertex,
    fragmentShader: strokeFragment,
    uniforms: {
      paper: uniform(new T.Vector2(b.w, b.h)),
      anchor: uniform(new T.Vector2(...b.anchor)),
      offset: uniform(new T.Vector2()),
      scale: uniform(1),
      rotation: uniform(0),
      picking: uniform(0),
      inspection: uniform(0),
      brush: uniform(new T.Vector3()),
      fibers: uniform(fibers),
      brushScale: uniform(1),
      bristle: uniform(0),
      dry: uniform(0),
      mosaic: uniform(new T.Vector3()),
      foil: uniform(new T.Color()),
      phase: uniform(0),
      wind: uniform(new T.Vector4()),
      travel: uniform(new T.Vector4()),
      motionKind: uniform(0),
    },
  })
  mat.forceSinglePass = true
  const mesh = new T.Mesh(g, mat)
  mesh.frustumCulled = false
  let marks = 0
  for (let i = 0; i < b.n; i++) if (b.buffer[i * stride + 6] < 2.5) marks++
  mesh.userData.marks = marks
  return mesh
}
type Batch = ReturnType<typeof batch>
function release(m: Batch) {
  m.removeFromParent()
  m.geometry.dispose()
  m.material.dispose()
}
function geometryKey(l: Layer, world: Painting) {
  const {
    x,
    y,
    opacity,
    scale,
    rotation,
    strokeSize,
    stretch,
    turn,
    scatter,
    dryness,
    bristles,
    sway,
    phase,
    beats,
    bob,
    speed,
    drift,
    lift,
    twitch,
    cycles,
    ...geometry
  } = l.p
  const { local, wind, idle, flight, drift: drifting, ...effects } = l.mods
  return JSON.stringify([world.seed, world.aspect, l.kind, geometry, effects])
}
function update(mesh: Batch, l: Layer, w: Painting) {
  const { p, mods } = l,
    { p: style, mods: sm } = w.style,
    { p: motion, mods: mm } = w.motion
  const u = mesh.material.uniforms
  u.offset.value.set(p.x * 10 * w.aspect, p.y * 10)
  u.scale.value = p.scale * 0.01
  u.rotation.value = (p.rotation * pi) / 180
  u.brushScale.value = sm.brush ? style.scale * 0.01 : 1
  u.dry.value = sm.brush ? style.dry * 0.01 : 0
  u.bristle.value = sm.brush ? style.texture * 0.01 : 0
  u.mosaic.value.set(sm.mosaic ? style.tiles * 0.01 : 0, style.outline * 0.01, style.metal * 0.01)
  u.foil.value.setHex(style.foil, T.LinearSRGBColorSpace)
  if (mods.local) {
    u.brushScale.value = p.strokeSize * 0.01
    u.brush.value.set(p.stretch * 0.01, (p.turn * pi) / 180, p.scatter)
    u.dry.value = p.dryness * 0.01
    u.bristle.value = p.bristles * 0.01
  } else u.brush.value.set(1, 0, 0)
  u.motionKind.value = 0
  if (mods.wind && mm.wind) {
    u.motionKind.value = 1
    u.wind.value.set(motion.strength * p.sway * 0.0001, motion.gusts, (p.phase * pi) / 180, motion.wave)
  }
  if (mods.drift && mm.drift) {
    u.motionKind.value = 2
    u.travel.value.set(p.drift * motion.cloud * 0.01, p.lift * motion.cloud * 0.002, 0, 0)
  }
  if (mods.flight && mm.flight) {
    u.motionKind.value = 3
    u.travel.value.set(p.speed * motion.flight * 0.01, p.bob * 0.36, p.beats, 1)
  }
  if (mods.idle && mm.idle) {
    u.motionKind.value = 4
    u.travel.value.set(p.cycles, p.twitch * motion.idle * 0.001, 0, 0)
  }
}
export class StudioRenderer {
  private projected = new Projection()
  private flatten = -1
  private gpu: T.WebGLRenderer
  private paint = new T.Scene()
  private camera = new T.OrthographicCamera(0, 1500, 0, 1000, 0.1, 20)
  private target = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
  private scratch = this.target.clone()
  private composite = new T.Mesh(
    quad(),
    new T.ShaderMaterial({
      vertexShader: finishVertex,
      fragmentShader: `uniform sampler2D paint; uniform float opacity; varying vec2 vUv;
      void main(){gl_FragColor=texture2D(paint,vUv)*opacity;}`,
      uniforms: { paint: uniform(this.scratch.texture), opacity: uniform(1) },
      transparent: true,
      premultipliedAlpha: true,
      depthTest: false,
      depthWrite: false,
    }),
  )
  private order: { mesh: Batch; opacity: number; id: string }[] = []
  private fibers = fiberTexture()
  private finish = new T.Mesh(
    quad(),
    new T.ShaderMaterial({
      vertexShader: finishVertex,
      fragmentShader: finishFragment,
      uniforms: {
        image: uniform(this.target.texture),
        fibers: uniform(this.fibers),
        paper: uniform(new T.Vector2()),
        distortion: uniform(new T.Vector2()),
        linen: uniform(new T.Vector2()),
        grade: uniform(new T.Vector3()),
      },
      depthTest: false,
      depthWrite: false,
    }),
  )
  private layers = new Map<string, { mesh: Batch; key: string; layout: Layout }>()
  private mode: ViewMode = 'Final composite'
  spatial?: SpatialScene
  private invalidate: () => void
  private ground = new T.Color()
  private transparent = false
  marks = 0
  constructor(
    public canvas: HTMLCanvasElement,
    invalidate: () => void,
  ) {
    this.invalidate = invalidate
    this.gpu = new T.WebGLRenderer({ canvas, alpha: true, antialias: false, preserveDrawingBuffer: false })
    this.camera.position.z = 5
    this.finish.frustumCulled = false
  }
  resize(width: number, height: number) {
    if (
      this.canvas.width === width &&
      this.canvas.height === height &&
      this.target.width === width &&
      this.target.height === height
    )
      return
    this.gpu.setSize(width, height, false)
    this.target.setSize(width, height)
    this.scratch.setSize(width, height)
  }
  sync(w: Painting, solo: string | null, mode: ViewMode, strokeWidth: number) {
    this.mode = mode
    this.flatten = w.style.mods.projection ? w.style.p.flatness * 0.01 : -1
    const spatial = mode === '3D' || this.flatten >= 0
    if (spatial && !this.spatial) this.spatial = new SpatialScene(this.canvas, this.invalidate)
    if (this.spatial) this.spatial.enabled = mode === '3D'
    const layouts = new Map<string, Layout>()
    const width = w.aspect * 1000
    this.camera.right = width
    this.camera.updateProjectionMatrix()
    const live = new Set(w.layers.map((l) => l.id))
    for (const [id, { mesh }] of this.layers)
      if (!live.has(id)) {
        release(mesh)
        this.layers.delete(id)
      }
    this.marks = 0
    this.order = []
    w.layers.forEach((layer, i) => {
      const visible = (solo ? solo === layer.id : layer.on) && layer.p.opacity > 0
      let entry = this.layers.get(layer.id)
      if (!visible) {
        if (entry) entry.mesh.visible = false
        return
      }
      const key = geometryKey(layer, w)
      if (!entry || entry.key !== key) {
        if (entry) release(entry.mesh)
        const brush = new Brush(layer, w.seed, w.aspect)
        brush.layout = new Layout()
        painters[layer.kind](brush)
        entry = { mesh: batch(brush, this.fibers), key, layout: brush.layout }
        this.layers.set(layer.id, entry)
        this.paint.add(entry.mesh)
      }
      this.marks += entry.mesh.userData.marks
      entry.mesh.visible = true
      entry.mesh.renderOrder = w.layers.length - i
      update(entry.mesh, layer, w)
      layouts.set(layer.id, entry.layout)
      entry.mesh.material.uniforms.inspection.value = mode === 'Strokes' ? strokeWidth * 0.01 : 0
      this.order.unshift({ mesh: entry.mesh, opacity: layer.p.opacity * 0.01, id: layer.id })
    })
    if (spatial) this.spatial!.sync(w, layouts)
    if (this.flatten >= 0)
      this.marks = this.projected.sync(
        w,
        w.layers.filter((l) => layouts.has(l.id)),
        mode === 'Strokes' ? strokeWidth * 0.01 : 0,
        this.fibers,
      )
    const { p, mods: m } = w.style,
      u = this.finish.material.uniforms
    this.transparent = !m.ground
    this.ground.setHex(mode === 'Strokes' ? 0x24282b : p.paper, T.LinearSRGBColorSpace)
    u.paper.value.set(width, 1000)
    u.distortion.value.set(m.edge ? p.warp : 0, p.tooth)
    u.linen.value.set(m.grain ? p.grain * 0.01 : 0, p.weave)
    u.grade.value.set(
      m.color ? p.saturation * 0.01 : 1,
      m.color ? p.contrast * 0.01 : 1,
      m.color ? p.warmth * 0.01 : 0,
    )
  }
  render(phase: number) {
    if (this.mode === '3D') {
      this.spatial!.render(this.gpu, phase)
      return
    }
    if (this.flatten >= 0) {
      const source = this.projected.source

      this.spatial!.render(this.gpu, phase, source, this.flatten)
    }
    this.gpu.shadowMap.enabled = false
    for (const { mesh } of this.layers.values()) mesh.material.uniforms.phase.value = phase
    this.gpu.setRenderTarget(this.target)
    this.gpu.setClearColor(this.transparent ? 0 : this.ground, this.transparent ? 0 : 1)
    if (this.flatten >= 0) this.projected.draw(this.gpu, this.camera)
    else if (this.order.every((l) => l.opacity === 1)) {
      this.gpu.render(this.paint, this.camera)
    } else {
      // Stroke overlap should not make a translucent layer opaque. Isolate only
      // layers that require compositing and reuse one premultiplied scratch target.
      const g = this.gpu
      g.clear()
      g.autoClear = false
      for (const { mesh, opacity } of this.order) {
        if (opacity === 1) {
          g.render(mesh, this.camera)
          continue
        }
        g.setRenderTarget(this.scratch)
        g.setClearColor(0, 0)
        g.clear()
        g.render(mesh, this.camera)
        this.composite.material.uniforms.opacity.value = opacity
        g.setRenderTarget(this.target)
        g.render(this.composite, this.camera)
      }
      g.autoClear = true
    }
    this.gpu.setRenderTarget(null)
    if (this.mode === 'Strokes') {
      this.composite.material.uniforms.paint.value = this.target.texture
      this.composite.material.uniforms.opacity.value = 1
      this.gpu.render(this.composite, this.camera)
      this.composite.material.uniforms.paint.value = this.scratch.texture
    } else this.gpu.render(this.finish, this.camera)
  }
  // UI picking reuses deformed brush geometry. Scissor to the click so it
  // doesn't require a second full-frame pass while the animation is running.
  pick(x: number, y: number) {
    if (this.mode === '3D' || this.flatten >= 0) return this.spatial!.pick(x, y)
    const g = this.gpu,
      t = this.scratch,
      pixel = new Uint8Array(4)
    const ix = Math.floor(x * t.width),
      iy = t.height - 1 - Math.floor(y * t.height)
    this.order.forEach(({ mesh }, i) => (mesh.material.uniforms.picking.value = i + 1))
    t.scissor.set(ix, iy, 1, 1)
    t.scissorTest = true
    try {
      g.setRenderTarget(t)
      g.setClearColor(0, 0)
      g.render(this.paint, this.camera)
      g.readRenderTargetPixels(t, ix, iy, 1, 1, pixel)
      return this.order[pixel[0] - 1]?.id
    } finally {
      t.scissorTest = false
      g.setRenderTarget(null)
      this.order.forEach(({ mesh }) => (mesh.material.uniforms.picking.value = 0))
    }
  }
  async png(width: number, aspect: number, phase: number) {
    const { width: prev, height: h } = this.target
    try {
      this.resize(width, Math.round(width / aspect))
      this.render(phase)
      return await new Promise<Blob>((resolve, reject) =>
        this.canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(Error('Could not encode image'))),
          'image/png',
        ),
      )
    } finally {
      this.resize(prev, h)
      this.render(phase)
    }
  }
  destroy() {
    this.projected.dispose()
    this.spatial?.dispose()
    for (const { mesh } of this.layers.values()) release(mesh)
    this.composite.material.dispose()
    this.composite.geometry.dispose()
    this.scratch.dispose()
    this.target.dispose()
    this.fibers.dispose()
    this.finish.geometry.dispose()
    this.finish.material.dispose()
    this.gpu.dispose()
  }
}
