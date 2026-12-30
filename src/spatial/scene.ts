import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { buildModel, disposeShapes, type Model } from './models'
import type { Layout } from './layout'
import type { Painting, Layer } from '../model'
import { sin, tau, clamp, mix } from '../paint/brush'

interface Item {
  layer: Layer
  layout: Layout
  model: Model
  origin: T.Vector3
}
export class SpatialScene {
  private flatten = { value: -1 }
  private scene = new T.Scene()
  private camera = new T.PerspectiveCamera(39, 1.5, 2, 10000)
  private controls: OrbitControls
  private items = new Map<string, Item>()
  private sun = new T.DirectionalLight(0xffefd3, 2.25)
  private paper = 0
  private ground = true
  private background = new T.Color()
  private motion!: Painting['motion']
  private ray = new T.Raycaster()
  private distance = 1
  private backdrop = new T.Mesh(
    new T.SphereGeometry(5500, 32, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { sky: { value: new T.Color() }, haze: { value: new T.Color() } },
      vertexShader: `varying float h;void main(){h=position.y/5500.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform vec3 sky,haze;varying float h;void main(){gl_FragColor=vec4(mix(haze,sky,smoothstep(-.088,.089,h)),1.);
    #include <colorspace_fragment>
    }`,
    }),
  )
  constructor(canvas: HTMLCanvasElement, onChange: () => void) {
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.addEventListener('change', onChange)
    this.controls.minDistance = 70
    this.controls.maxDistance = 3200
    this.controls.maxPolarAngle = Math.PI * 0.494
    this.controls.zoomSpeed = 1.25
    this.controls.screenSpacePanning = false
    this.sun.position.set(-760, 1230, 630)
    this.sun.castShadow = true
    Object.assign(this.sun.shadow.camera, {
      left: -1300,
      right: 1300,
      top: 1250,
      bottom: -1250,
      near: 5,
      far: 3800,
    })
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.normalBias = 1.1
    this.sun.shadow.bias = -0.00023
    this.scene.add(this.sun, new T.HemisphereLight(0xfff8ec, 0xb1b1bd, 1.7), this.backdrop)
    this.reset()
  }
  set enabled(on: boolean) {
    this.controls.enabled = on
  }
  reset() {
    this.controls.target.set(0, 88, -120)
    this.camera.position.set(490, 545, 1310).multiplyScalar(Math.max(1, 1.12 / this.camera.aspect))
    this.distance = this.controls.getDistance()
    this.controls.update()
  }
  zoom(factor: number) {
    const d = this.controls.getDistance()
    this.camera.position
      .sub(this.controls.target)
      .setLength(clamp(d / factor, 70, 3200))
      .add(this.controls.target)
    this.controls.update()
  }
  get zoomRatio() {
    return this.distance / this.controls.getDistance()
  }
  sync(world: Painting, visible: Map<string, Layout>) {
    this.paper = world.style.p.paper
    this.ground = world.style.mods.ground
    this.motion = world.motion
    if (this.camera.aspect !== world.aspect) {
      this.camera.aspect = world.aspect
      this.camera.updateProjectionMatrix()
      this.reset()
    }
    const sky = world.layers.find((l) => l.kind === 'sky' && visible.has(l.id))
    this.backdrop.visible = !!sky
    if (sky) {
      const haze = mix(0x292e35, sky.p.haze, sky.p.opacity * 0.01)
      this.backdrop.material.uniforms.sky.value.setHex(mix(0x292e35, sky.p.zenith, sky.p.opacity * 0.01))
      this.backdrop.material.uniforms.haze.value.setHex(haze)
      this.scene.fog = new T.Fog(haze, 1850, 3950)
    } else this.scene.fog = null
    for (const [id, item] of this.items)
      if (!visible.has(id)) {
        item.model.dispose()
        this.items.delete(id)
      }
    for (const layer of world.layers) {
      const layout = visible.get(layer.id)
      if (!layout) continue
      const old = this.items.get(layer.id)
      if (old?.layer === layer && old.layout === layout) continue
      old?.model.dispose()
      const model = buildModel(layer, layout, world.aspect * 1000, world.seed)
      // In the offscreen pass alpha stores the visible layer's brush table index.
      // Keep RGB opacity blending independent from that index.
      const slot = { value: 0 }
      model.userData.slot = slot
      model.traverse((obj) => {
        if (!(obj instanceof T.Mesh)) return
        const mat: T.Material = obj.material
        if (mat.transparent) {
          mat.blending = T.CustomBlending
          mat.blendAlpha = mat.opacity
          mat.blendSrc = T.ConstantAlphaFactor
          mat.blendDst = T.OneMinusConstantAlphaFactor
          mat.blendSrcAlpha = T.OneFactor
          mat.blendDstAlpha = T.ZeroFactor
        }
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.flatten = this.flatten
          shader.uniforms.slot = slot
          shader.fragmentShader =
            'uniform float flatten,slot;\n' +
            shader.fragmentShader
              .replace(
                '#include <opaque_fragment>',
                `if(flatten>=0.) outgoingLight=mix(outgoingLight,diffuseColor.rgb,flatten);
              #include <opaque_fragment>`,
              )
              .replace(
                '#include <dithering_fragment>',
                `#include <dithering_fragment>
              if(flatten>=0.) {
                gl_FragColor.a=slot/255.;
                #ifdef USE_FOG
                if(fogFactor>.94)gl_FragColor.a=1.;
                #endif
              }`,
              )
        }
      })
      this.scene.add(model)
      this.items.set(layer.id, { layer, layout, model, origin: model.position.clone() })
    }
    const beds = [...this.items.values()].filter(item => item.model.blooms.length)
    const large = beds.filter(item => item.layer.kind !== 'wildflowers')
    const flowers = (large.length ? large : beds).map(item => item.model)
    for (const { model } of this.items.values()) model.starlings?.bind(flowers, world.motion.p.flight)
    let index = 1
    for (const id of visible.keys()){
      const {model}=this.items.get(id)!
      // Resolve coplanar fragments consistently after hide/show and undo.
      model.renderOrder=100-index
      model.userData.slot.value=index++
    }
  }
  render(gpu: T.WebGLRenderer, phase: number, target: T.WebGLRenderTarget | null = null, flatten = -1) {
    this.flatten.value = flatten
    // The projection pass reserves alpha 255 for the sky or bare paper.
    if (target || this.ground || this.backdrop.visible) {
      this.scene.background = this.background.setHex(target ? this.paper : 0x292e35)
    } else {
      this.scene.background = null
      gpu.setClearColor(0, 0)
    }
    const t = phase * tau,
      mm = this.motion.mods,
      motion = this.motion.p
    for (const { layer, model, origin } of this.items.values()) {
      const { p, mods: m, kind } = layer
      model.position.copy(origin)
      let pose = t
      if (kind === 'clouds' && m.drift && mm.drift) {
        model.position.x += p.drift * motion.cloud * 0.01 * sin(t)
        model.position.y += p.lift * motion.cloud * 0.002 * Math.cos(t)
      }
      if (kind === 'fox' && (!mm.idle || !m.idle)) pose = 0
      for (const tick of model.tick) tick(pose, motion.idle * 0.01)
      if (m.wind) {
        const wind = mm.wind ? motion.strength * p.sway * 0.0001 : 0
        // Shear about ground level so the roots remain fixed while the tips move.
        model.updateMatrix()
        model.matrix.elements[4] +=
          wind * 0.067 * sin(motion.gusts * t + (p.phase * tau) / 360 + model.position.x / motion.wave)
        model.matrixAutoUpdate = false
      }
    }
    // Flower transforms, including wind, are ready before resolving the dives.
    for (const { model, layer } of this.items.values())
      model.starlings?.draw(mm.flight && layer.mods.flight ? phase : 0)
    this.backdrop.position.copy(this.camera.position)
    gpu.setRenderTarget(target)
    gpu.shadowMap.enabled = true
    gpu.shadowMap.type = T.PCFShadowMap
    gpu.render(this.scene, this.camera)
  }
  pick(x: number, y: number) {
    this.ray.setFromCamera(new T.Vector2(x * 2 - 1, 1 - y * 2), this.camera)
    const hits = this.ray.intersectObjects([...this.items.values()].map((i) => i.model))
    return hits[0]?.object.userData.layer as string | undefined
  }
  dispose() {
    this.controls.dispose()
    this.sun.shadow.dispose()
    for (const item of this.items.values()) item.model.dispose()
    this.backdrop.geometry.dispose()
    this.backdrop.material.dispose()
    disposeShapes()
  }
}
