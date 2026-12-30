// GLSL for the painting engine. Paper units: the painting is uPaper.x by uPaper.y
// (1000 high), y points down. Field textures are sampled through paperUv().
const header = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
`
const common = /* glsl */ `
uniform vec2 uPaper;
// The part of the paper being drawn: x, y, width, height.
uniform vec4 uWindow;
vec2 paperUv(vec2 p){return vec2(p.x/uPaper.x,1.-p.y/uPaper.y);}
vec4 clipOf(vec2 p){vec2 q=(p-uWindow.xy)/uWindow.zw;return vec4(q.x*2.-1.,1.-q.y*2.,0.,1.);}
float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
vec3 unpack(float c){return vec3(floor(c/65536.),mod(floor(c/256.),256.),mod(c,256.))/255.;}
float tipDistance(vec2 st,float tip){
  vec2 p=abs(st);
  float d=length(st);
  if(tip>.5&&tip<1.5)d=max(p.x,p.y)+.055*min(p.x,p.y);
  else if(tip>1.5&&tip<2.5)d=p.x*p.x+p.y;
  else if(tip>2.5)d=max(p.x,p.y);
  return d;
}
vec4 hash4(float n){
  vec4 a=fract(n*vec4(.1031,.1030,.0973,.1099));
  a+=dot(a,a.wzxy+33.33);
  return fract((a.xxyz+a.yzzw)*a.zywx);
}
float mixAngle(float a,float b,float w){
  vec2 v=mix(vec2(cos(2.*a),sin(2.*a)),vec2(cos(2.*b),sin(2.*b)),clamp(w,0.,1.));
  return .5*atan(v.y,v.x);
}
`
// Marks move with the wind in their own frame, then the item places them on the paper.
const placeMark = /* glsl */ `
in vec3 position;
in vec4 aA,aB,aC;
uniform vec3 uM0,uM1;
uniform vec4 uWind;
float markScale(){return sqrt(abs(uM0.x*uM1.y-uM0.y*uM1.x));}
vec2 sway(inout float theta){
  vec2 pos=aA.xy;
  float flex=aC.x;
  if(uWind.x>0.&&flex>0.){
    float q=aC.y/uWind.z;
    float s=sin(uWind.w*uWind.y+q)+.34*sin(uWind.w*(uWind.y+2.)+q*2.2);
    pos.x+=flex*uWind.x*s;
    theta+=flex*.002*uWind.x*s;
  }
  return pos;
}
vec2 toPaper(vec2 p){return vec2(dot(uM0,vec3(p,1.)),dot(uM1,vec3(p,1.)));}
float toPaperAngle(float theta){
  vec2 d=mat2(uM0.x,uM1.x,uM0.y,uM1.y)*vec2(cos(theta),sin(theta));
  return atan(d.y,d.x);
}
`

// ---------- 1. Source: what every object gives, as flat shapes ----------
export const sourceVertex = header + common + placeMark + /* glsl */ `
out vec2 vUV;
out vec4 vColor;
out vec2 vOrient;
out float vTip,vEmit,vRelief;
void main(){
  float theta=aB.x;
  vec2 pos=sway(theta);
  vec2 world=toPaper(pos);
  float ang=toPaperAngle(theta);
  vec2 local=position.xy*1.15;
  vec2 d=local*aA.zw*markScale();
  d=mat2(cos(ang),sin(ang),-sin(ang),cos(ang))*d;
  gl_Position=clipOf(world+d);
  vColor=vec4(unpack(aB.w),aB.y);
  vUV=local;
  vTip=aB.z;
  vEmit=aC.z;
  vRelief=aC.w;
  vOrient=vec2(cos(2.*ang),sin(2.*ang));
}`
export const sourceFragment = header + common + /* glsl */ `
in vec2 vUV;
in vec4 vColor;
in vec2 vOrient;
in float vTip,vEmit,vRelief;
uniform float uOpacity,uMoving,uPick;
layout(location=0) out vec4 oAll;
layout(location=1) out vec4 oStatic;
layout(location=2) out vec4 oAux;
layout(location=3) out vec4 oGlow;
void main(){
  float d=tipDistance(vUV,vTip);
  float a=vColor.a*uOpacity*(1.-smoothstep(.84,1.02,d));
  if(a<.004)discard;
  vec3 rgb=vColor.rgb;
  oAll=vec4(rgb*a,a);
  oStatic=uMoving>.5?vec4(0.):vec4(rgb*a,a);
  oAux=vec4(vOrient*a*(1.-uMoving),vRelief*a,a);
  oGlow=vec4(rgb*vEmit*a,a);
}`
// The same flat shapes straight to the screen, before any painting. Small marks get
// an edge at least a pixel wide so they stay smooth.
export const flatFragment = header + common + /* glsl */ `
in vec2 vUV;
in vec4 vColor;
in float vTip;
uniform float uOpacity;
out vec4 o;
void main(){
  float d=tipDistance(vUV,vTip);
  float a=vColor.a*uOpacity*(1.-smoothstep(min(.84,1.02-1.5*fwidth(d)),1.02,d));
  if(a<.004)discard;
  o=vec4(vColor.rgb*a,a);
}`
export const pickFragment = header + common + /* glsl */ `
in vec2 vUV;
in vec4 vColor;
in vec2 vOrient;
in float vTip,vEmit,vRelief;
uniform float uOpacity,uPick;
out vec4 o;
void main(){
  float d=tipDistance(vUV,vTip);
  if(d>.95||vColor.a*max(uOpacity,.35)<.25)discard;
  o=vec4(mod(uPick,256.)/255.,floor(uPick/256.)/255.,0.,1.);
}`

// ---------- 2. Fields: the painting as a whole, blurred ----------
export const quadVertex = header + /* glsl */ `
in vec3 position;
out vec2 vUv;
void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`
// uChroma > 0 lets saturated color count for more, so a red field outshines the grass.
export const downFragment = header + /* glsl */ `
in vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uChroma;
out vec4 o;
vec4 tap(vec2 d){
  vec4 s=texture(tSrc,vUv+uTexel*d);
  vec3 c=s.rgb/max(s.a,.001);
  float chroma=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));
  return s*(1.+uChroma*chroma*chroma*6.);
}
void main(){
  o=.25*(tap(vec2(-1.,-1.))+tap(vec2(1.,-1.))+tap(vec2(-1.,1.))+tap(vec2(1.,1.)));
}`
// Where moving things are: the difference between everything and the still parts.
export const movingFragment = header + /* glsl */ `
in vec2 vUv;
uniform sampler2D tAll,tStatic;
uniform vec2 uTexel;
out vec4 o;
float diff(vec2 uv){
  vec4 a=texture(tAll,uv),s=texture(tStatic,uv);
  vec3 d=abs(a.rgb-s.rgb);
  return clamp(max(d.r,max(d.g,d.b))*3.+abs(a.a-s.a)*3.,0.,1.);
}
void main(){
  float m=.25*(diff(vUv+uTexel*vec2(-1.,-1.))+diff(vUv+uTexel*vec2(1.,-1.))+diff(vUv+uTexel*vec2(-1.,1.))+diff(vUv+uTexel*vec2(1.,1.)));
  o=vec4(m,0.,0.,1.);
}`
export const blurFragment = header + /* glsl */ `
in vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 uDir;
uniform float uSigma;
out vec4 o;
void main(){
  float step=max(1.,uSigma/7.);
  vec4 sum=texture(tSrc,vUv);
  float total=1.;
  for(int i=1;i<=22;i++){
    float x=float(i)*step;
    float w=exp(-.5*x*x/(uSigma*uSigma));
    if(w<.003)break;
    sum+=w*(texture(tSrc,vUv+uDir*x)+texture(tSrc,vUv-uDir*x));
    total+=2.*w;
  }
  o=sum/total;
}`

// ---------- 3. Paint: one brush, light and palette for the whole scene ----------
const pigment = /* glsl */ `
uniform sampler2D tAmb,tAux,tMove;
uniform vec4 uReact;
uniform float uReach,uShadowLength,uSplit,uPull;
uniform vec3 uLight,uLightColor,uShadowColor;
uniform vec3 uPalette[6];
float height(vec2 p){return texture(tAux,paperUv(p)).z;}
vec2 heightSlope(vec2 p){
  float e=uReach*.35;
  return vec2(height(p+vec2(e,0.))-height(p-vec2(e,0.)),height(p+vec2(0.,e))-height(p-vec2(0.,e)));
}
float moving(vec2 p){return texture(tMove,paperUv(p)).r;}
vec2 movingSlope(vec2 p){
  float e=uReach*.5;
  return vec2(moving(p+vec2(e,0.))-moving(p-vec2(e,0.)),moving(p+vec2(0.,e))-moving(p-vec2(0.,e)));
}
vec3 pigment(vec3 c,vec2 p,float relief,float emit){
  vec3 own=c;
  // Reflected color: everything nearby lights this mark with its own color.
  vec4 amb=texture(tAmb,paperUv(p));
  vec3 ac=amb.rgb/max(amb.a,.001);
  vec3 tint=clamp(1.+(ac/max(luma(ac),.05)-1.)*1.35,.15,2.8);
  float k=uReact.x*min(amb.a,1.);
  // Pale surfaces show reflected color most, as a white wall does.
  c=mix(c,c*tint,k*mix(.75,1.,luma(own)));
  c+=(ac-c)*k*.18*(1.-luma(own));
  // Light and shade from what stands out of the painting.
  float h=height(p);
  vec2 g=heightSlope(p)*2.4;
  vec3 n=normalize(vec3(-g,1.));
  float lit=dot(n,uLight)-uLight.z;
  // Only things standing on the ground take shade; the sky (relief 0) never does.
  float ground=smoothstep(.01,.035,relief);
  float shade=ground*clamp((height(p+normalize(uLight.xy+1e-5)*uShadowLength)-max(h,relief*.8))*2.2,0.,1.);
  vec3 warm=uLightColor/max(luma(uLightColor),.05);
  vec3 cool=uShadowColor/max(luma(uShadowColor),.05);
  c*=1.+uReact.z*lit*1.3*smoothstep(.0,.03,relief);
  c=mix(c,c*mix(vec3(1.),cool,.4)*.8,uReact.z*shade);
  c=mix(c,c*mix(cool,warm,smoothstep(.12,.78,luma(c))),uSplit*.4);
  // One palette: colors lean toward the nearest of its pigments.
  if(uPull>0.){
    vec3 cn=c/max(luma(c),.04);
    vec3 target=vec3(0.);
    float total=0.;
    for(int i=0;i<6;i++){
      vec3 pn=uPalette[i]/max(luma(uPalette[i]),.04);
      vec3 dd=cn-pn;
      float w=exp(-dot(dd,dd)*2.5);
      target+=w*pn;
      total+=w;
    }
    c=mix(c,target/max(total,1e-4)*luma(c),uPull);
  }
  return mix(max(c,0.),own,emit);
}
`
const brushFragment = /* glsl */ `
uniform sampler2D tFibers;
uniform vec3 uMosaic,uFoil;
in vec2 vUV;
in vec4 vInk;
in vec4 vTip;
out vec4 o;
void main(){
  vec2 st=vUV;
  vec2 q=st*vec2(4.,13.)+vTip.y*237.1;
  vec3 tooth=texture(tFibers,q/256.).rgb-.5;
  vec2 p=abs(st);
  float d=tipDistance(st,vTip.x);
  float hair=texture(tFibers,(q*vec2(.39,2.7))/256.).g-.5;
  float tile=vTip.w*step(vTip.y,uMosaic.x)*step(.001,uMosaic.x);
  d=mix(d,max(p.x,p.y),tile);
  float edge=1.-smoothstep(.86,1.06,d+uDry*(.34*tooth.r+.20*hair));
  float impasto=(tooth.g*.18+hair*.32+tooth.b*.08)*uBristle*vTip.z;
  float a=abs(vInk.a)*edge*(1.-uDry*max(0.,hair-.14)*.7);
  if(a<.003)discard;
  vec3 rgb=vInk.rgb;
  if(uMosaic.x>0.){
    float gilded=step(1.-uMosaic.z*.44,fract(vTip.y*37.5));
    vec3 leaf=uFoil*(.78+.33*fract(vTip.y*5.)+.25*tooth.g);
    rgb=mix(rgb,leaf,tile*gilded);
    rgb=mix(rgb,vec3(.105,.074,.053),smoothstep(.62,.86,d)*tile*uMosaic.y);
  }
  rgb=rgb*(1.+impasto)+impasto*.12;
  o=vec4(rgb*a,a);
}`

export const markVertex = header + common + placeMark + pigment + /* glsl */ `
uniform float uOpacity,uMoving;
uniform vec4 uBrush;
out vec2 vUV;
out vec4 vInk;
out vec4 vTip;
void main(){
  float theta=aB.x;
  vec2 pos=sway(theta);
  vec2 world=toPaper(pos);
  float ang=toPaperAngle(theta);
  float s=markScale();
  float flex=aC.x*s;
  float tip=aB.z;
  if(flex>0.){
    // Flexible marks bend around taller things nearby and lean away from them.
    vec2 g=heightSlope(world);
    float gl=length(g);
    if(gl>1e-4){
      vec2 dir=g/gl;
      float taller=clamp((height(world+dir*uReach*.5)-aC.w*.6)*2.,0.,1.);
      float m=clamp(gl*2.2,0.,1.)*taller*uReact.y;
      world-=dir*m*min(flex*1.6,16.);
      ang=mixAngle(ang,atan(dir.x,-dir.y),m*clamp(flex*.35,0.,.85));
    }
    // Moving things stir them as they pass.
    vec2 gm=movingSlope(world);
    float ml=length(gm);
    if(ml>1e-4)world-=gm/ml*clamp(ml*3.,0.,1.)*uReact.w*min(flex*2.2,22.);
  }
  float salt=fract(aA.x*.127+aA.y*.033+aB.x);
  if(tip<2.5){
    world+=uBrush.z*(fract(vec2(salt,salt*23.56))-.5)*2.;
  }
  vec2 local=position.xy*1.18;
  vec2 footprint=aA.zw*s;
  float isFill=step(2.5,tip);
  footprint*=mix(mix(vec2(1.),vec2(uBrush.x),vec2(1.-step(.5,tip)*.78,1.)),vec2(1.),isFill);
  if(tip<2.5)footprint.x*=uBrush.y;
  vec2 d=mat2(cos(ang),sin(ang),-sin(ang),cos(ang))*(local*footprint);
  gl_Position=clipOf(world+d);
  vec3 c=pigment(unpack(aB.w),world,aC.w,aC.z);
  vInk=vec4(c,aB.y*uOpacity);
  vUV=local;
  float small=smoothstep(1.4,3.8,min(aA.z,aA.w)*s)*(1.-smoothstep(12.,22.,max(aA.z,aA.w)*s));
  vTip=vec4(tip,salt,min(1.,min(footprint.x,footprint.y)*.32),small);
}`
export const markFragment = header + common + `uniform float uDry,uBristle;\n` + brushFragment

// The shared brushwork: a fixed lattice on the paper takes its color from the still
// parts of the painting and its direction from how things grow, curving along edges
// and around whatever stands out. The lattice never moves, so the strokes stay calm.
export const latticeVertex = header + common + pigment + /* glsl */ `
in vec3 position;
uniform sampler2D tStatic,tAll,tAuxSharp;
uniform float uPitch,uCols,uTier,uAlpha,uSeed,uVariation,uDots;
uniform vec2 uSize;
uniform vec4 uBrush;
uniform vec3 uFoil;
out vec2 vUV;
out vec4 vInk;
out vec4 vTip;
vec4 still(vec2 p){
  return .25*(texture(tStatic,paperUv(p+vec2(-1.2,-1.2)))+texture(tStatic,paperUv(p+vec2(1.2,-1.2)))
    +texture(tStatic,paperUv(p+vec2(-1.2,1.2)))+texture(tStatic,paperUv(p+vec2(1.2,1.2))));
}
float stillLuma(vec2 p){vec4 c=texture(tStatic,paperUv(p));return luma(c.rgb/max(c.a,.01))*c.a;}
void main(){
  float i=float(gl_InstanceID);
  vec4 r=hash4(i+uSeed),s=hash4(i+uSeed+3247.);
  vec2 xy=(vec2(mod(i,uCols),floor(i/uCols))+.5+(r.xy-.5)*1.45)*uPitch;
  vec4 src=still(xy);
  if(src.a<.03||xy.y>uPaper.y+uPitch){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 c=src.rgb/src.a;
  // Thin, partly covered things (twigs, stalks) keep their own marks: no halo around them.
  float a=uAlpha*smoothstep(.12,.72,src.a);
  if(uTier>.5){
    vec4 all=texture(tAll,paperUv(xy)),st=texture(tStatic,paperUv(xy));
    vec3 dd=abs(all.rgb-st.rgb);
    a*=1.-clamp(max(dd.r,max(dd.g,dd.b))*5.+abs(all.a-st.a)*5.,0.,1.);
  }
  if(a<.01){gl_Position=vec4(2.,2.,2.,1.);return;}
  // Direction: how the objects grow, then along color edges, then around tall things.
  vec4 aux=texture(tAux,paperUv(xy));
  float flow=.34*sin(xy.x*.024+sin(xy.y*.037)*2.)+.19*cos(xy.y*.07+xy.x*.013);
  float ang=flow+(s.x-.5)*.7;
  if(length(aux.xy)>.08*max(aux.w,.01))ang=mixAngle(ang,.5*atan(aux.y,aux.x),.8)+(s.x-.5)*.35;
  float e=2.6;
  vec2 gl=vec2(stillLuma(xy+vec2(e,0.))-stillLuma(xy-vec2(e,0.)),stillLuma(xy+vec2(0.,e))-stillLuma(xy-vec2(0.,e)));
  ang=mixAngle(ang,atan(gl.x,-gl.y),smoothstep(.05,.18,length(gl))*.85);
  vec2 gh=heightSlope(xy);
  float m=clamp(length(gh)*2.6,0.,1.);
  if(m>.001)ang=mixAngle(ang,atan(gh.x,-gh.y),m*uReact.y*1.1);
  // Color: the same pigment, light and palette as the marks.
  float value=(s.y-.5)*uVariation*.3;
  c+=value*vec3(1.1,1.,.76)+(s.z-.5)*uVariation*vec3(.17,.065,-.13);
  vec2 size=uSize*mix(.62,1.34,r.w);
  bool dotMark=uTier>.5&&r.z<uDots*.3*smoothstep(.02,.08,aux.z/max(aux.w,.01));
  float tip=r.z>.6?2.:0.;
  if(dotMark){
    size=vec2(2.6*(.36+s.x));
    if(s.y>.8)c=mix(c,uFoil,.55);
    else if(s.y<.14)c=mix(c,vec3(.99,.95,.74),.7);
    tip=0.;
    a=min(1.,a*1.6);
  }
  vec4 under=texture(tAuxSharp,paperUv(xy));
  c=pigment(c,xy,under.z/max(under.w,.01),0.);
  size*=vec2(uBrush.x*uBrush.y,uBrush.x);
  vec2 local=position.xy*1.18;
  vec2 d=mat2(cos(ang),sin(ang),-sin(ang),cos(ang))*(local*size);
  gl_Position=clipOf(xy+d);
  vInk=vec4(c,a);
  vUV=local;
  vTip=vec4(tip,s.w,1.,uTier>.5?1.:0.);
}`
export const latticeFragment = header + common + `uniform float uDry,uBristle;\n` + brushFragment

// ---------- 4. Finish: broken edges, pigment, canvas grain and glow ----------
export const finishFragment = header + /* glsl */ `
in vec2 vUv;
uniform sampler2D tPaint,tFibers,tGlow;
uniform vec2 uPaper,uDistortion,uLinen;
// The part shown and the part painted, as fractions of the paper with y up.
uniform vec4 uShown,uPainted;
uniform vec3 uGrade;
uniform float uGlow;
out vec4 o;
float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
void main(){
  vec2 at=uShown.xy+vUv*uShown.zw;
  vec2 px=at*uPaper;
  vec2 f=px/max(.1,uDistortion.y);
  vec2 uv=at+uDistortion.x*((texture(tFibers,f/256.).rg-.5)*1.35+
      (texture(tFibers,f/777.).gb-.5)*1.8+(texture(tFibers,f/90.).rg-.5)*.85)/uPaper;
  vec4 pixel=texture(tPaint,(uv-uPainted.xy)/uPainted.zw);
  vec3 col=pixel.rgb/max(pixel.a,1./255.);
  float l=luma(col);
  col=mix(vec3(l),col,uGrade.x);
  col=(col-.5)*uGrade.y+.5+uGrade.z*vec3(.5,.08,-.65);
  vec2 tp=px/uLinen.y;
  vec3 grain=texture(tFibers,tp/256.).rgb-.5;
  vec3 speck=texture(tFibers,tp/535.).rgb-.5;
  float relief=sin(tp.x*3.3+speck.r)*sin(tp.y*3.2+speck.g);
  float chalk=(grain.r*.32+speck.b*.14+relief*.07);
  col+=uLinen.x*(chalk*(.76+col*.3)+grain.gbr*.066);
  col=mix(col,vec3(.99,.93,.75),uLinen.x*.46*smoothstep(.47,.73,grain.b+speck.g));
  vec4 g=texture(tGlow,at);
  vec3 glow=g.rgb*uGlow;
  col=clamp(col,0.,1.);
  col=col+glow*(1.-col);
  float a=clamp(pixel.a+luma(glow)*(1.-pixel.a)*1.6,0.,1.);
  o=vec4(clamp(col,0.,1.)*a,a);
}`
