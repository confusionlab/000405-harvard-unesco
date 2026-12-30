// Project the center once. Add the rotated brush footprint in paper pixels after
// projection. No lights, face normals, perspective foreshortening or billboard UVs.
export const strokeVertex = /* glsl */ `
attribute vec4 mark, ink, movement;
uniform vec2 paper, offset, anchor;
uniform float scale, phase, brushScale, rotation, inspection;
uniform vec3 brush;
uniform vec4 wind, travel;
uniform float motionKind;
varying vec2 vUV;
varying vec4 vInk;
varying vec3 vTip;
varying float vSmall;
void main(){
  vec2 pos=mark.xy;
  float theta=ink.x;
  float t=6.283185307*phase;
  float power=movement.x;
  float pivot=movement.y;
  if(motionKind==1.){
    float q=wind.z+pivot/wind.w;
    float sway=sin(t*wind.y+q)+.34*sin(t*(wind.y+2.)+q*2.2);
    pos.x+=power*wind.x*sway;
    theta+=power*.002*wind.x*sway;
  } else if(motionKind==2.){
    pos+=travel.xy*vec2(sin(t),cos(t+pivot));
  } else if(motionKind==3.){
    pos+=vec2(travel.x*sin(t+pivot*.24),travel.y*sin(t*2.+pivot));
    float flap=sin(t*travel.z+pivot);
    pos.y+=movement.z*flap*travel.w;
    theta+=power*flap*travel.w;
  } else if(motionKind==4.){
    pos.y+=power*travel.y*sin(travel.x*t+pivot);
  }
  vec2 cs=vec2(cos(rotation),sin(rotation));
  pos=anchor+mat2(cs.x,cs.y,-cs.y,cs.x)*(pos-anchor)*scale+offset;
  theta+=rotation;
  float salt=fract(mark.x*.127+mark.y*.033+ink.x);
  if(ink.z<2.5){
    pos+=brush.z*(fract(vec2(salt,salt*23.56))-.5)*2.;
    theta+=brush.y;
  }
  vec4 center=projectionMatrix*modelViewMatrix*vec4(pos,0.,1.);
  vec2 local=position.xy*1.18;
  float isFill=step(2.5,ink.z);
  vec2 footprint=mark.zw*scale;
  // Keep solid underpainting continuous while changing brush size.
  footprint*=mix(mix(vec2(1.),vec2(brushScale),vec2(1.-step(.5,ink.z)*.78,1.)),vec2(1.),isFill);
  if(ink.z<2.5)footprint.x*=brush.x;
  if(inspection>0.){
    // Suppress the broad underpainting passes to reveal individual marks.
    if(isFill>.5){gl_Position=vec4(2.,2.,2.,1.);return;}
    footprint*=vec2(.93,inspection);
    footprint.y=max(.62,footprint.y);
  }
  vec2 d=local*footprint;
  d=mat2(cos(theta),sin(theta),-sin(theta),cos(theta))*d;
  gl_Position=center+vec4(2.*d.x/paper.x,-2.*d.y/paper.y,0.,0.);
  float c=ink.w;
  vInk=vec4(floor(c/65536.),mod(floor(c/256.),256.),mod(c,256.),255.*ink.y)/255.;
  vTip=vec3(ink.z,salt,min(1.,min(footprint.x,footprint.y)*.32));
  vSmall=smoothstep(1.4,3.8,min(mark.z,mark.w))*(1.-smoothstep(12.,22.,max(mark.z,mark.w)));
  vUV=local;
}`
export const strokeFragment = /* glsl */ `
uniform sampler2D fibers;
uniform float dry, bristle, picking, inspection;
uniform vec3 mosaic, foil;
varying float vSmall;
varying vec2 vUV;
varying vec4 vInk;
varying vec3 vTip;
void main(){
  vec2 st=vUV;
  vec2 q=st*vec2(4.,13.)+vTip.y*237.1;
  vec3 tooth=texture2D(fibers,q/256.).rgb-.5;
  vec2 p=abs(st);
  float d=length(st);
  if(vTip.x>.5&&vTip.x<1.5) d=max(p.x,p.y)+.055*min(p.x,p.y);
  else if(vTip.x>1.5&&vTip.x<2.5) d=p.x*p.x+p.y;
  else if(vTip.x>2.5) d=max(p.x,p.y);
  if(inspection>0.){
    if(d>1.)discard;
    gl_FragColor=picking>0.?vec4(picking/255.,0.,0.,1.):vec4(vInk.rgb,.58+.42*vInk.a);
    return;
  }
  float hair=texture2D(fibers,(q*vec2(.39,2.7))/256.).g-.5;
  // Only small dabs become tesserae. Broad washes keep their original edges.
  float tile=vSmall*step(vTip.y, mosaic.x)*step(.001,mosaic.x);
  d=mix(d,max(p.x,p.y),tile);
  float edge=1.-smoothstep(.86,1.06,d+dry*(.34*tooth.r+.20*hair));
  float impasto=(tooth.g*.18+hair*.32+tooth.b*.08)*bristle*vTip.z;
  float a=vInk.a*edge*(1.-dry*max(0.,hair-.14)*.7);
  if(picking>0.){
    if(a<.28)discard;
    gl_FragColor=vec4(picking/255.,0.,0.,1.);
    return;
  }
  vec3 rgb=vInk.rgb;
  if(mosaic.x>0.){
    float gilded=step(1.-mosaic.z*.44,fract(vTip.y*37.5));
    vec3 leaf=foil*(.78+.33*fract(vTip.y*5.)+.25*tooth.g);
    rgb=mix(rgb,leaf,tile*gilded);
    float rim=smoothstep(.62,.86,d)*tile*mosaic.y;
    rgb=mix(rgb,vec3(.105,.074,.053),rim);
  }
  gl_FragColor=vec4(rgb*(1.+impasto)+impasto*.12,a);
}`
export const finishVertex = /* glsl */ `
varying vec2 vUv;
void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`
export const finishFragment = /* glsl */ `
uniform sampler2D image, fibers;
uniform vec2 paper, distortion, linen;
uniform vec3 grade;
varying vec2 vUv;
void main(){
  vec2 px=vUv*paper;
  vec2 f=px/max(.1,distortion.y);
  vec2 uv=vUv+distortion.x*((texture2D(fibers,f/256.).rg-.5)*1.35+
      (texture2D(fibers,f/777.).gb-.5)*1.8+(texture2D(fibers,f/90.).rg-.5)*.85)/paper;
  // Grade straight color, then restore premultiplied coverage for the canvas.
  vec4 pixel=texture2D(image,uv);
  vec3 col=pixel.rgb/max(pixel.a,1./255.);
  float l=dot(col,vec3(.29,.59,.12));
  col=mix(vec3(l),col,grade.x);
  col=(col-.5)*grade.y+.5+grade.z*vec3(.5,.08,-.65);
  vec2 tp=px/linen.y;
  vec3 grain=texture2D(fibers,tp/256.).rgb-.5;
  vec3 speck=texture2D(fibers,tp/535.).rgb-.5;
  float relief=sin(tp.x*3.3+speck.r)*sin(tp.y*3.2+speck.g);
  float chalk=(grain.r*.32+speck.b*.14+relief*.07);
  col+=linen.x*(chalk*(.76+col*.3)+grain.gbr*.066);
  col=mix(col,vec3(.99,.93,.75),linen.x*.46*smoothstep(.47,.73,grain.b+speck.g));
  gl_FragColor=vec4(clamp(col,0.,1.)*pixel.a,pixel.a);
}`
