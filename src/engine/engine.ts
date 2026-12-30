// The painting engine. It knows marks and its own settings, nothing about objects,
// topics or scenes. Every frame it:
//   1. draws all marks flat into source buffers (color, still color, growth direction
//      and relief, light given off),
//   2. blurs them into scene-wide fields,
//   3. paints the scene with one brush, light and palette read from those fields,
//   4. finishes with broken edges, pigment grading, canvas grain and glow.
// It can also show the original instead: the marks as they arrive, flat and unpainted.
import * as T from 'three'
import { stride } from '../marks/brush.ts'
import { settings as fill, type Settings } from '../fields.ts'
import { engineSections } from './settings.ts'
import * as S from './shaders.ts'

export interface PaintItem {
  id: string
  marks: Float32Array
  count: number
  version: number
  matrix: { a: number; b: number; c: number; d: number; e: number; f: number }
  opacity: number
  moving: boolean
}
export interface PaintFrame {
  width: number
  height: number
  background: number | null
  items: PaintItem[]
  time: number
  duration: number
  wind?: { strength: number; gusts: number; wave: number }
}

// Part of the paper, in paper units.
export interface Crop {
  x: number
  y: number
  w: number
  h: number
}

const u = <V>(value: V) => ({ value })
const color = (hex: number) => new T.Vector3(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255)
const premultiplied = {
  blending: T.CustomBlending,
  blendEquation: T.AddEquation,
  blendSrc: T.OneFactor,
  blendDst: T.OneMinusSrcAlphaFactor,
  blendSrcAlpha: T.OneFactor,
  blendDstAlpha: T.OneMinusSrcAlphaFactor,
  transparent: true,
  depthTest: false,
  depthWrite: false,
  glslVersion: T.GLSL3,
} as const
const raw = (vertexShader: string, fragmentShader: string, uniforms: Record<string, { value: unknown }>, blend = true) =>
  new T.RawShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    side: T.DoubleSide,
    ...(blend ? premultiplied : { depthTest: false, depthWrite: false, glslVersion: T.GLSL3, blending: T.NoBlending }),
  })

function fiberTexture() {
  let seed = 409
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const pixels = Uint8Array.from({ length: 256 * 256 * 4 }, () => Math.floor(next() * 256))
  const t = new T.DataTexture(pixels, 256, 256, T.RGBAFormat)
  t.magFilter = t.minFilter = T.LinearFilter
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.needsUpdate = true
  return t
}
const target = (w: number, h: number, options: T.RenderTargetOptions = {}) =>
  new T.WebGLRenderTarget(w, h, {
    depthBuffer: false,
    type: T.HalfFloatType,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    ...options,
  })

interface ItemMesh {
  version: number
  geometry: T.InstancedBufferGeometry
  source: T.Mesh
  flat: T.Mesh
  paint: T.Mesh
  pick: T.Mesh
}

export class PaintEngine {
  readonly gpu: T.WebGLRenderer
  private camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private quad = new T.PlaneGeometry(2, 2)
  private fibers = fiberTexture()
  private items = new Map<string, ItemMesh>()
  private source = target(2, 2, { count: 4 })
  private small = { amb: target(2, 2), aux: target(2, 2), move: target(2, 2), glow: target(2, 2) }
  private blurred = { amb: target(2, 2), aux: target(2, 2), move: target(2, 2), glow: target(2, 2) }
  private temp = target(2, 2)
  private paintTarget = target(2, 2, { type: T.UnsignedByteType })
  private pickTarget = target(2, 2, { type: T.UnsignedByteType, minFilter: T.NearestFilter, magFilter: T.NearestFilter })
  private shared = {
    uPaper: u(new T.Vector2(1500, 1000)),
    uWindow: u(new T.Vector4(0, 0, 1500, 1000)),
    uWind: u(new T.Vector4()),
    tAmb: u(null as T.Texture | null),
    tAux: u(null as T.Texture | null),
    tMove: u(null as T.Texture | null),
    uReact: u(new T.Vector4()),
    uReach: u(70),
    uShadowLength: u(40),
    uSplit: u(0),
    uPull: u(0),
    uLight: u(new T.Vector3(0, 0, 1)),
    uLightColor: u(new T.Vector3(1, 1, 1)),
    uShadowColor: u(new T.Vector3(0.3, 0.3, 0.5)),
    uPalette: u(Array.from({ length: 6 }, () => new T.Vector3())),
    uBrush: u(new T.Vector4(1, 1, 0, 0)),
    uDry: u(0.5),
    uBristle: u(0.5),
    uMosaic: u(new T.Vector3()),
    uFoil: u(new T.Vector3(1, 0.8, 0.3)),
    tFibers: u(this.fibers),
  }
  private itemUniforms = {
    uM0: u(new T.Vector3(1, 0, 0)),
    uM1: u(new T.Vector3(0, 1, 0)),
    uOpacity: u(1),
    uMoving: u(0),
    uPick: u(0),
  }
  private sourceMaterial = raw(S.sourceVertex, S.sourceFragment, { ...this.shared, ...this.itemUniforms })
  private flatMaterial = raw(S.sourceVertex, S.flatFragment, { ...this.shared, ...this.itemUniforms })
  private pickMaterial = raw(S.sourceVertex, S.pickFragment, { ...this.shared, ...this.itemUniforms }, false)
  private markMaterial = raw(S.markVertex, S.markFragment, { ...this.shared, ...this.itemUniforms })
  private down = raw(S.quadVertex, S.downFragment, { tSrc: u(null), uTexel: u(new T.Vector2()), uChroma: u(0) }, false)
  private movingPass = raw(S.quadVertex, S.movingFragment, { tAll: u(null), tStatic: u(null), uTexel: u(new T.Vector2()) }, false)
  private blur = raw(S.quadVertex, S.blurFragment, { tSrc: u(null), uDir: u(new T.Vector2()), uSigma: u(4) }, false)
  private latticeUniforms = (tier: number) => ({
    ...this.shared,
    tStatic: u(null as T.Texture | null),
    tAll: u(null as T.Texture | null),
    tAuxSharp: u(null as T.Texture | null),
    uPitch: u(9),
    uCols: u(100),
    uTier: u(tier),
    uAlpha: u(0.5),
    uSeed: u(tier * 7919),
    uVariation: u(0.5),
    uDots: u(0.3),
    uSize: u(new T.Vector2(14, 7)),
  })
  private under = this.lattice(0)
  private over = this.lattice(1)
  private finish = new T.Mesh(
    this.quad,
    raw(
      S.quadVertex,
      S.finishFragment,
      {
        tPaint: u(this.paintTarget.texture),
        tFibers: u(this.fibers),
        tGlow: u(null),
        uPaper: u(new T.Vector2()),
        uShown: u(new T.Vector4(0, 0, 1, 1)),
        uPainted: u(new T.Vector4(0, 0, 1, 1)),
        uDistortion: u(new T.Vector2()),
        uLinen: u(new T.Vector2()),
        uGrade: u(new T.Vector3(1, 1, 0)),
        uGlow: u(0),
      },
      false,
    ),
  )
  private pass = new T.Mesh(this.quad, this.down)
  private blit = raw(
    S.quadVertex,
    `precision highp float; in vec2 vUv; uniform sampler2D tSrc; uniform float uMode; out vec4 o;
    void main(){ vec4 c=texture(tSrc,vUv); if(uMode==1.) c=vec4(c.rgb/max(c.a,.001),1.);
      else if(uMode==2.) c=vec4(c.xy*.5+.5,c.z,1.); else if(uMode==3.) c=vec4(c.rrr,1.); o=c; }`,
    { tSrc: u(null as T.Texture | null), uMode: u(0) },
    false,
  )
  // Show the marks as the objects give them, before any of the engine's own work.
  original = false
  // Show only this part of the paper. The whole scene is still worked out first, so the
  // part looks the same as it does in the full picture, only finer.
  crop: Crop | null = null
  // Show one of the engine's own buffers instead of the painting, for checking its work.
  debug: '' | 'all' | 'static' | 'aux' | 'ambient' | 'moving' | 'glow' | 'paint' = ''
  private settings: Settings = fill(engineSections)
  private paperSize = { w: 0, h: 0 }
  marks = 0

  constructor(canvas: HTMLCanvasElement, options: { preserve?: boolean } = {}) {
    this.gpu = new T.WebGLRenderer({
      canvas,
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      preserveDrawingBuffer: !!options.preserve,
    })
    this.gpu.autoClear = false
    this.gpu.outputColorSpace = T.LinearSRGBColorSpace
    for (const m of [this.finish, this.pass, this.under, this.over]) m.frustumCulled = false
    this.paintTarget.texture.generateMipmaps = false
  }
  private lattice(tier: number) {
    const g = new T.InstancedBufferGeometry()
    g.index = this.quad.index
    g.setAttribute('position', this.quad.attributes.position)
    g.instanceCount = 0
    const m = new T.Mesh(g, raw(S.latticeVertex, S.latticeFragment, this.latticeUniforms(tier)))
    m.frustumCulled = false
    return m
  }
  setSettings(s: Settings) {
    this.settings = fill(engineSections, s)
  }
  private applySettings(frame: PaintFrame) {
    const { p, mods: m } = this.settings
    const sh = this.shared
    const react = m.react ? p.react / 100 : 0
    sh.uReact.value.set((react * p.bleed) / 100, (react * p.bend) / 100, m.light ? (react * p.shade) / 100 : 0, (react * p.stir) / 100)
    sh.uReach.value = p.reach
    const from = (p.lightAngle * Math.PI) / 180,
      elevation = ((10 + p.lightHeight * 0.7) * Math.PI) / 180
    sh.uLight.value.set(Math.cos(from) * Math.cos(elevation), -Math.sin(from) * Math.cos(elevation), Math.sin(elevation))
    sh.uShadowLength.value = p.reach * (1.25 - p.lightHeight / 100)
    sh.uSplit.value = m.light ? p.split / 100 : 0
    sh.uLightColor.value.copy(color(p.lightColor))
    sh.uShadowColor.value.copy(color(p.shadowColor))
    sh.uPull.value = m.palette ? p.pull / 100 : 0
    ;['c1', 'c2', 'c3', 'c4', 'c5', 'c6'].forEach((k, i) => sh.uPalette.value[i].copy(color(p[k])))
    sh.uBrush.value.set(p.size / 100, p.length / 100, p.scatter, 0)
    sh.uDry.value = p.dry / 100
    sh.uBristle.value = p.bristles / 100
    sh.uMosaic.value.set(m.mosaic ? p.tiles / 100 : 0, p.outline / 100, p.metal / 100)
    sh.uFoil.value.copy(color(p.foil))
    const wind = frame.wind
    sh.uWind.value.set(
      wind ? wind.strength * 0.0065 : 0,
      wind?.gusts ?? 5,
      wind?.wave ?? 270,
      (2 * Math.PI * frame.time) / Math.max(0.01, frame.duration),
    )
    const lattice = (mesh: T.Mesh, on: boolean, amount: number, pitch: number, size: [number, number], scale: number) => {
      const lu = (mesh.material as T.RawShaderMaterial).uniforms
      const step = pitch * Math.sqrt(scale)
      const cols = Math.ceil(frame.width / step) + 1,
        rows = Math.ceil(frame.height / step) + 1
      ;(mesh.geometry as T.InstancedBufferGeometry).instanceCount = on && amount > 0 ? cols * rows : 0
      lu.uPitch.value = step
      lu.uCols.value = cols
      lu.uAlpha.value = amount
      lu.uSize.value.set(size[0] * scale, size[1] * scale)
      lu.uVariation.value = p.variation / 100
      lu.uDots.value = p.dots / 100
    }
    lattice(this.under, m.under, (p.under / 100) * 0.62, 8.5, [13, 6.5], p.underSize / 100)
    lattice(this.over, m.over, (p.over / 100) * 0.9, 3.4, [4.2, 1.35], p.overSize / 100)
    const fu = (this.finish.material as T.RawShaderMaterial).uniforms
    fu.uPaper.value.set(frame.width, frame.height)
    fu.uDistortion.value.set(m.edge ? p.warp : 0, p.tooth)
    fu.uLinen.value.set(m.grain ? p.grain / 100 : 0, p.weave)
    fu.uGrade.value.set(m.color ? p.saturation / 100 : 1, m.color ? p.contrast / 100 : 1, m.color ? p.warmth / 100 : 0)
    fu.uGlow.value = m.glow ? p.glow / 100 : 0
  }
  private sizeTargets(width: number, height: number) {
    if (this.paperSize.w === width && this.paperSize.h === height) return
    this.paperSize = { w: width, h: height }
    const sw = Math.round(width / 2),
      sh = Math.round(height / 2)
    this.source.setSize(sw, sh)
    this.pickTarget.setSize(sw, sh)
    const fw = Math.max(8, Math.round(width / 8)),
      fh = Math.max(8, Math.round(height / 8))
    for (const t of [...Object.values(this.small), ...Object.values(this.blurred), this.temp]) t.setSize(fw, fh)
    this.shared.uPaper.value.set(width, height)
  }
  private sync(items: PaintItem[]) {
    const live = new Set<string>()
    for (const item of items) {
      live.add(item.id)
      let mesh = this.items.get(item.id)
      if (mesh && mesh.version === item.version) continue
      if (mesh) mesh.geometry.dispose()
      const g = new T.InstancedBufferGeometry()
      // Own copies: disposing this geometry must not delete buffers the lattice still uses.
      g.index = this.quad.index!.clone()
      g.setAttribute('position', this.quad.attributes.position.clone())
      const buffer = new T.InstancedInterleavedBuffer(item.marks.subarray(0, item.count * stride), stride)
      g.setAttribute('aA', new T.InterleavedBufferAttribute(buffer, 4, 0))
      g.setAttribute('aB', new T.InterleavedBufferAttribute(buffer, 4, 4))
      g.setAttribute('aC', new T.InterleavedBufferAttribute(buffer, 4, 8))
      g.instanceCount = item.count
      const make = (m: T.Material) => {
        const x = new T.Mesh(g, m)
        x.frustumCulled = false
        return x
      }
      mesh = {
        version: item.version,
        geometry: g,
        source: make(this.sourceMaterial),
        flat: make(this.flatMaterial),
        paint: make(this.markMaterial),
        pick: make(this.pickMaterial),
      }
      this.items.set(item.id, mesh)
    }
    for (const [id, mesh] of this.items)
      if (!live.has(id)) {
        mesh.geometry.dispose()
        this.items.delete(id)
      }
  }
  private setItem(item: PaintItem, material: T.RawShaderMaterial, pick = 0) {
    const iu = this.itemUniforms,
      M = item.matrix
    iu.uM0.value.set(M.a, M.c, M.e)
    iu.uM1.value.set(M.b, M.d, M.f)
    iu.uOpacity.value = item.opacity
    iu.uMoving.value = item.moving ? 1 : 0
    iu.uPick.value = pick
    material.uniformsNeedUpdate = true
  }
  // Draw this part of the paper into whatever is painted next.
  private aim(part: Crop) {
    this.shared.uWindow.value.set(part.x, part.y, part.w, part.h)
  }
  private clearTo(background: number | null) {
    if (background === null) this.gpu.setClearColor(0, 0)
    else this.gpu.setClearColor(new T.Color().setHex(background, T.LinearSRGBColorSpace), 1)
    this.gpu.clear()
  }
  private draw(mesh: T.Object3D, to: T.WebGLRenderTarget | null) {
    this.gpu.setRenderTarget(to)
    this.gpu.render(mesh, this.camera)
  }
  private fullscreen(material: T.RawShaderMaterial, to: T.WebGLRenderTarget) {
    this.pass.material = material
    material.uniformsNeedUpdate = true
    this.draw(this.pass, to)
  }
  private blurInto(src: T.WebGLRenderTarget, dst: T.WebGLRenderTarget, sigma: number) {
    const b = this.blur.uniforms
    b.uSigma.value = Math.max(0.6, sigma)
    b.tSrc.value = src.texture
    b.uDir.value.set(1 / src.width, 0)
    this.fullscreen(this.blur, this.temp)
    b.tSrc.value = this.temp.texture
    b.uDir.value.set(0, 1 / src.height)
    this.fullscreen(this.blur, dst)
  }
  render(frame: PaintFrame, pixelWidth: number, pixelHeight: number) {
    const g = this.gpu
    this.sizeTargets(frame.width, frame.height)
    this.applySettings(frame)
    this.sync(frame.items)
    const visible = frame.items.filter((i) => i.opacity > 0 && i.count > 0)
    this.marks = visible.reduce((s, i) => s + i.count, 0)
    const paper: Crop = { x: 0, y: 0, w: frame.width, h: frame.height }
    const shown = this.crop ?? paper
    if (this.original) {
      g.setRenderTarget(null)
      g.setSize(pixelWidth, pixelHeight, false)
      this.clearTo(frame.background)
      this.aim(shown)
      for (const item of visible) {
        this.setItem(item, this.flatMaterial)
        this.draw(this.items.get(item.id)!.flat, null)
      }
      return
    }
    // 1. Source.
    this.aim(paper)
    g.setRenderTarget(this.source)
    g.setClearColor(0, 0)
    g.clear()
    for (const item of visible) {
      this.setItem(item, this.sourceMaterial)
      this.draw(this.items.get(item.id)!.source, this.source)
    }
    // 2. Fields, at an eighth of the paper.
    const [all, still, aux, glow] = this.source.textures
    const texel = new T.Vector2(1 / this.source.width, 1 / this.source.height)
    const d = this.down.uniforms
    d.uTexel.value.copy(texel)
    d.tSrc.value = all
    d.uChroma.value = 1
    this.fullscreen(this.down, this.small.amb)
    d.uChroma.value = 0
    d.tSrc.value = aux
    this.fullscreen(this.down, this.small.aux)
    d.tSrc.value = glow
    this.fullscreen(this.down, this.small.glow)
    const mu = this.movingPass.uniforms
    mu.tAll.value = all
    mu.tStatic.value = still
    mu.uTexel.value.copy(texel)
    this.fullscreen(this.movingPass, this.small.move)
    const { p } = this.settings
    this.blurInto(this.small.amb, this.blurred.amb, p.reach / 8)
    this.blurInto(this.small.aux, this.blurred.aux, Math.max(1.4, p.reach / 22))
    this.blurInto(this.small.move, this.blurred.move, Math.max(2, p.reach / 14))
    this.blurInto(this.small.glow, this.blurred.glow, p.glowSize / 8)
    this.shared.tAmb.value = this.blurred.amb.texture
    this.shared.tAux.value = this.blurred.aux.texture
    this.shared.tMove.value = this.blurred.move.texture
    // 3. Paint.
    const painted = this.crop ? this.withMargin(this.crop, frame, pixelWidth / shown.w) : paper
    const paintWidth = Math.round((pixelWidth * painted.w) / shown.w),
      paintHeight = Math.round((pixelHeight * painted.h) / shown.h)
    if (this.paintTarget.width !== paintWidth || this.paintTarget.height !== paintHeight) this.paintTarget.setSize(paintWidth, paintHeight)
    this.aim(painted)
    g.setRenderTarget(this.paintTarget)
    this.clearTo(frame.background)
    for (const lattice of [this.under, this.over]) {
      const lu = (lattice.material as T.RawShaderMaterial).uniforms
      lu.tStatic.value = still
      lu.tAll.value = all
      lu.tAuxSharp.value = aux
    }
    ;(this.under.material as T.RawShaderMaterial).uniformsNeedUpdate = true
    this.draw(this.under, this.paintTarget)
    for (const item of visible) {
      this.setItem(item, this.markMaterial)
      this.draw(this.items.get(item.id)!.paint, this.paintTarget)
    }
    ;(this.over.material as T.RawShaderMaterial).uniformsNeedUpdate = true
    this.draw(this.over, this.paintTarget)
    // 4. Finish onto the canvas.
    const fu = (this.finish.material as T.RawShaderMaterial).uniforms
    fu.tGlow.value = this.blurred.glow.texture
    for (const [uniform, part] of [[fu.uShown, shown], [fu.uPainted, painted]] as const)
      uniform.value.set(part.x / frame.width, 1 - (part.y + part.h) / frame.height, part.w / frame.width, part.h / frame.height)
    ;(this.finish.material as T.RawShaderMaterial).uniformsNeedUpdate = true
    g.setRenderTarget(null)
    g.setSize(pixelWidth, pixelHeight, false)
    g.setViewport(0, 0, pixelWidth, pixelHeight)
    g.setClearColor(0, 0)
    g.clear()
    if (this.debug) {
      const view = {
        all: [all, 1],
        static: [still, 1],
        aux: [aux, 2],
        ambient: [this.blurred.amb.texture, 1],
        moving: [this.blurred.move.texture, 3],
        glow: [this.blurred.glow.texture, 0],
        paint: [this.paintTarget.texture, 0],
      }[this.debug] as [T.Texture, number]
      this.blit.uniforms.tSrc.value = view[0]
      this.blit.uniforms.uMode.value = view[1]
      this.pass.material = this.blit
      this.blit.uniformsNeedUpdate = true
      g.render(this.pass, this.camera)
      return
    }
    g.render(this.finish, this.camera)
  }
  // Broken edges reach a little past the part shown, so paint that much more of the paper,
  // in whole pixels so that nothing blurs.
  private withMargin(part: Crop, frame: PaintFrame, scale: number): Crop {
    const { p, mods } = this.settings
    const margin = Math.ceil((mods.edge ? p.warp * 2 + 1 : 1) * scale) / scale
    const x = Math.max(0, part.x - margin),
      y = Math.max(0, part.y - margin)
    return { x, y, w: Math.min(frame.width, part.x + part.w + margin) - x, h: Math.min(frame.height, part.y + part.h + margin) - y }
  }
  // Which item shows at a point on the paper, front first.
  pick(frame: PaintFrame, x: number, y: number): string | null {
    const g = this.gpu,
      t = this.pickTarget
    this.sizeTargets(frame.width, frame.height)
    this.sync(frame.items)
    const part = this.crop ?? { x: 0, y: 0, w: frame.width, h: frame.height }
    this.aim(part)
    const ix = Math.floor(((x - part.x) / part.w) * t.width),
      iy = Math.floor((1 - (y - part.y) / part.h) * t.height)
    if (ix < 0 || iy < 0 || ix >= t.width || iy >= t.height) return null
    const pixel = new Uint8Array(4)
    t.scissor.set(ix, iy, 1, 1)
    t.scissorTest = true
    try {
      g.setRenderTarget(t)
      g.setClearColor(0, 0)
      g.clear()
      frame.items.forEach((item, i) => {
        if (item.opacity <= 0 || !item.count) return
        this.setItem(item, this.pickMaterial, i + 1)
        this.draw(this.items.get(item.id)!.pick, t)
      })
      g.readRenderTargetPixels(t, ix, iy, 1, 1, pixel)
    } finally {
      t.scissorTest = false
      g.setRenderTarget(null)
    }
    const index = pixel[0] + pixel[1] * 256 - 1
    return pixel[3] && index >= 0 ? (frame.items[index]?.id ?? null) : null
  }
  dispose() {
    for (const m of this.items.values()) m.geometry.dispose()
    this.items.clear()
    for (const t of [this.source, this.temp, this.paintTarget, this.pickTarget, ...Object.values(this.small), ...Object.values(this.blurred)])
      t.dispose()
    for (const m of [this.sourceMaterial, this.flatMaterial, this.pickMaterial, this.markMaterial, this.down, this.movingPass, this.blur])
      m.dispose()
    ;(this.under.material as T.Material).dispose()
    ;(this.over.material as T.Material).dispose()
    ;(this.finish.material as T.Material).dispose()
    this.under.geometry.dispose()
    this.over.geometry.dispose()
    this.quad.dispose()
    this.fibers.dispose()
    this.gpu.dispose()
  }
}
