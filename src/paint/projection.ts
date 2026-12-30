import * as T from 'three'
import type { Layer, Painting } from '../model'
import { finishVertex, strokeFragment } from './shaders'

// A fixed paper lattice keeps the brushwork stable across playback and PNG sizes.
// The camera supplies pigment and brush identity at each jittered stamp center.
const vertex = /* glsl */ `
#include <colorspace_pars_fragment>
uniform sampler2D source,settingsMap;
uniform vec2 paper;
uniform float inspection,variation,dots,seed;
uniform vec3 foil;
varying vec2 vUV,tools;
varying vec4 vInk;
varying vec3 vTip;
varying float vSmall,ring;
vec4 hash4(float n){
  vec4 a=fract((n+seed)*vec4(.1031,.1030,.0973,.1099));
  a+=dot(a,a.wzxy+33.33);
  return fract((a.xxyz+a.yzzw)*a.zywx);
}
vec3 pigment(vec2 uv){return sRGBTransferOETF(texture2D(source,uv)).rgb;}
void main(){
  float i=float(gl_InstanceID);
  vec4 r=hash4(i),s=hash4(i+3247.);
  float broad=ceil(paper.x/9.)*112.;
  float middle=ceil(paper.x/4.)*250.;
  bool wash=i<broad, detail=i>=broad+middle;
  float pitch=wash?9.:detail?3.2:4.;
  float cols=ceil(paper.x/pitch);
  float j=i-(wash?0.:detail?broad+middle:broad);
  vec2 xy=(vec2(mod(j,cols),floor(j/cols))+.5+(r.xy-.5)*1.45)*pitch;
  vec2 uv=xy/paper;
  vec4 src=texture2D(source,uv);
  int id=int(src.a*255.+.5);
  if(id==255&&texelFetch(settingsMap,ivec2(id,1),0).w==0.){gl_Position=vec4(2.);return;}
  vec4 b=texelFetch(settingsMap,ivec2(id,0),0);
  vec4 opt=texelFetch(settingsMap,ivec2(id,1),0);
  tools=opt.xy;
  float kind=opt.z;
  bool sky=kind==1., grass=kind==2., crown=kind==3., fine=kind==4.;
  vec3 c=sRGBTransferOETF(src).rgb;
  vec2 dx=vec2(2.4,0.)/paper,dy=vec2(0.,2.4)/paper;
  vec3 luma=vec3(.29,.57,.14);
  vec2 g=vec2(dot(pigment(uv+dx)-pigment(uv-dx),luma),dot(pigment(uv+dy)-pigment(uv-dy),luma));
  float flow=.34*sin(xy.x*.024+sin(xy.y*.037)*2.)+.19*cos(xy.y*.07+xy.x*.013);
  float angle=(grass?1.55:sky?0.:crown?s.w*3.14:.25)+flow+(s.x-.5)*(sky?.38:1.);
  if(length(g)>.085)angle=atan(g.x,-g.y)+(s.x-.5)*.65;
  vec2 size=wash?vec2(14.,7.):detail?vec2(3.5,1.14):vec2(7.,2.4);
  if(sky)size*=vec2(1.55,1.1);
  if(fine)size*=.72;
  if(grass)size*=vec2(1.19,.84);
  if(crown)size*=vec2(.75,1.2);
  float a=wash?.46:detail?.78:.71;
  float value=(s.y-.5)*variation*(sky?.20:crown?.61:.35);
  c+=value*vec3(1.1,1.,.76)+(s.z-.5)*variation*vec3(.17,.065,-.13);
  bool dotMark=detail&&r.z<dots*(sky?0.:crown?.94:grass?.14:fine?.015:.27);
  ring=0.;
  if(dotMark){
    size=vec2((crown?3.7:2.65)*(.36+s.x));
    if(s.y>.76)c=mix(c,foil,.73);
    else if(s.y<.16)c=mix(c,vec3(.99,.95,.74),.81);
    if(s.w>.79)ring=1.;
    a=.96;
  }
  size*=mix(.62,1.34,r.w)*b.x;
  size.x*=b.y;
  angle-=b.z;
  xy+=(s.xy-.5)*2.*b.w;
  if(inspection>0.)size.y=max(.5,size.y*inspection);
  vec2 local=position.xy*1.18;
  vec2 d=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*(local*size);
  gl_Position=vec4((xy+d)/paper*2.-1.,0.,1.);
  vInk=vec4(c,a);
  vUV=local;
  vTip=vec3(dotMark?0.:r.z>.6?2.:0.,s.w,1.);
  vSmall=sky||wash||fine?0.:detail?1.:.38;
}`
const fragment = strokeFragment
  .replace(
    'uniform float dry, bristle, picking, inspection;',
    `
varying vec2 tools;
varying float ring;
#define dry tools.x
#define bristle tools.y
uniform float picking,inspection;`,
  )
  .replace(
    'vec3 rgb=vInk.rgb;',
    `
vec3 rgb=mix(vInk.rgb,vInk.rgb*.31,ring*(1.-smoothstep(.32,.49,d)));`,
  )

export class Projection {
  source = new T.WebGLRenderTarget(1, 1, { minFilter: T.NearestFilter, magFilter: T.NearestFilter })
  private table = new T.DataTexture(new Float32Array(256 * 8), 256, 2, T.RGBAFormat, T.FloatType)
  private geo = new T.InstancedBufferGeometry()
  private uniforms = {
    source: { value: this.source.texture },
    clearPaper: { value: false },
    settingsMap: { value: this.table },
    paper: { value: new T.Vector2() },
    inspection: { value: 0 },
    variation: { value: 0 },
    dots: { value: 0 },
    seed: { value: 0 },
    foil: { value: new T.Color() },
    mosaic: { value: new T.Vector3() },
    fibers: { value: null as T.Texture | null },
    picking: { value: 0 },
  }
  private stamps = new T.Mesh(
    this.geo,
    new T.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  )
  private base = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: finishVertex,
      depthTest: false,
      depthWrite: false,
      fragmentShader: `uniform sampler2D source; uniform bool clearPaper; varying vec2 vUv;
    void main(){
      vec4 sampleColor = texture2D(source,vUv);
      if(clearPaper && sampleColor.a == 1.) discard;
      gl_FragColor=vec4(sRGBTransferOETF(sampleColor).rgb,1.);
    }`,
    }),
  )
  constructor() {
    this.geo.index = this.base.geometry.index
    this.geo.setAttribute('position', this.base.geometry.attributes.position)
    this.stamps.frustumCulled = this.base.frustumCulled = false
  }
  sync(w: Painting, layers: Layer[], inspection: number, fibers: T.Texture) {
    const u = this.uniforms,
      { p, mods: m } = w.style,
      width = w.aspect * 1000
    u.clearPaper.value = !m.ground && !layers.some((l) => l.kind === 'sky')
    u.paper.value.set(width, 1000)
    u.fibers.value = fibers
    u.inspection.value = inspection
    u.variation.value = p.variation * 0.01
    u.dots.value = p.dots * 0.01
    u.seed.value = w.seed % 997
    u.foil.value.setHex(p.foil, T.LinearSRGBColorSpace)
    u.mosaic.value.set(m.mosaic ? p.tiles * 0.01 : 0, p.outline * 0.01, p.metal * 0.01)
    const data = this.table.image.data as unknown as Float32Array
    function set(i: number, l?: Layer) {
      const local = l?.mods.local ? l.p : null,
        k = l?.kind ?? 'sky'
      const kind = ['sky', 'clouds'].includes(k)
        ? 1
        : ['meadow', 'grass', 'wildflowers'].includes(k)
          ? 2
          : k === 'trees'
            ? 3
            : ['fox', 'cottage', 'birds', 'fence'].includes(k)
              ? 4
              : 0
      data.set(
        local
          ? [local.strokeSize * 0.01, local.stretch * 0.01, (local.turn * Math.PI) / 180, local.scatter]
          : [m.brush ? p.scale * 0.01 : 1, 1, 0, 0],
        4 * i,
      )
      data.set(
        [
          local ? local.dryness * 0.01 : m.brush ? p.dry * 0.01 : 0,
          local ? local.bristles * 0.01 : m.brush ? p.texture * 0.01 : 0,
          kind,
          l ? 1 : 0,
        ],
        1024 + 4 * i,
      )
    }
    set(
      255,
      layers.find((l) => l.kind === 'sky'),
    )
    layers.forEach((l, i) => set(i + 1, l))
    this.table.needsUpdate = true
    this.source.setSize(Math.round(width * 1.6), 1600)
    return (this.geo.instanceCount =
      Math.ceil(width / 9) * 112 + Math.ceil(width / 4) * 250 + Math.ceil(width / 3.2) * 313)
  }
  draw(g: T.WebGLRenderer, c: T.Camera) {
    g.clear()
    g.autoClear = false
    if (!this.uniforms.inspection.value) g.render(this.base, c)
    g.render(this.stamps, c)
    g.autoClear = true
  }
  dispose() {
    this.source.dispose()
    this.geo.dispose()
    this.base.geometry.dispose()
    this.base.material.dispose()
    this.stamps.material.dispose()
    this.table.dispose()
  }
}
