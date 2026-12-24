import {gameSound} from './sound.js'
import {fillSpine} from './spine.mjs'
import {RideCamera,views} from './camera.js'
import {Ride,maxSpeed} from './ride.mjs'
import {terrain,field} from './desert.js'
import * as T from 'three'
import { createSplash } from './splash.js'

const canvas=document.querySelector('canvas')
const mobile=document.documentElement.classList.contains('touchscreen')
const portrait=matchMedia('(orientation:portrait)')
const blocked=()=>mobile&&portrait.matches
const renderer=new T.WebGLRenderer({canvas,antialias:!mobile,powerPreference:'high-performance'})
const scene=new T.Scene(),cam=new T.PerspectiveCamera(39,1,.05,390)
const sun=new T.Vector3(-.86,.297,.421).normalize()
const shadowSize=mobile?1024:1536
const depth=new T.WebGLRenderTarget(shadowSize,shadowSize)
depth.depthTexture=new T.DepthTexture(shadowSize,shadowSize)
depth.depthTexture.compareFunction=T.LessEqualCompare
depth.depthTexture.magFilter=depth.depthTexture.minFilter=T.LinearFilter
const light=new T.OrthographicCamera(-20,20,20,-20,1,100)
light.position.copy(sun).multiplyScalar(50).add(new T.Vector3(0,0,-13))
light.lookAt(0,0,-13)
light.updateMatrixWorld()
const ride=new Ride(terrain)
const profile=new Float32Array(112*4)
const uniforms={
 field:{value:field},origin:{value:new T.Vector2()},turn:{value:0},impact:{value:0},lift:{value:0},clock:{value:0},heights:{value:profile},sun:{value:sun},
 occlusion:{value:depth.depthTexture},
 lightVP:{value:new T.Matrix4().multiplyMatrices(light.projectionMatrix,light.matrixWorldInverse)}
}
const casters=new T.Scene()
function add(g,vertexShader,fragmentShader,casts=false){
 const mesh=new T.Mesh(g,new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,side:T.DoubleSide}))
 mesh.frustumCulled=false;scene.add(mesh)
 if(casts){
  const shadow=new T.Mesh(g,new T.ShaderMaterial({uniforms,vertexShader,fragmentShader:'void main(){gl_FragColor=vec4(1.);}',side:T.DoubleSide,colorWrite:false}))
  shadow.frustumCulled=false;casters.add(shadow)
 }
 return mesh
}
const common=`
uniform float clock,turn,impact,lift;
uniform vec2 origin;
uniform sampler2D field;
uniform vec3 sun;
uniform vec4 heights[112];
varying vec3 p,v;
float hash(vec2 q){
 vec3 a=fract(q.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);
}
float noise(vec2 q){
 vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
vec3 centerAt(float s){
 float u=clamp(s*2.+1.,0.,110.99);
 return mix(heights[int(u)],heights[int(u)+1],fract(u)).xyz;
}
float level(float s){return centerAt(s).y;}
mat2 bearing(float s){
 vec2 f=normalize(centerAt(s-.5).xz-centerAt(s+.5).xz);
 return mat2(f.y,-f.x,f.x,f.y);
}
vec2 wake(vec2 xz){
 float s=length(xz);
 if(s>40.)return vec2(50.,50.);
 vec3 m=centerAt(s);
 vec2 d=xz-m.xz;
 vec2 f=bearing(s)[1];
 return vec2(dot(d,vec2(f.y,-f.x)),s-dot(d,f));
}
mat2 frame(float s){
 float m=level(s+.5)-level(s-.5);
 return mat2(1.,m,-m,1.)*inversesqrt(1.+m*m);
}
vec3 sky(vec3 d){
 float l=max(0.,dot(d,sun));
 vec3 c=mix(vec3(.925,.836,.712),vec3(.494,.533,.544),1.-exp(-max(d.y,0.)*3.6));
 return c+vec3(.105,.098,.075)*pow(l,6.)+vec3(.19,.164,.092)*pow(l,220.);
}
vec3 haze(vec3 c){
 vec3 d=p-cameraPosition;
 float r=length(d);
 float sunward=max(0.,dot(d/r,sun));
 float scattering=1.-exp(-pow(r*.0075,1.53));
 vec3 air=mix(vec3(.755,.662,.536),sky(d/r),smoothstep(75.,178.,r));
 return mix(c,air,min(1.,scattering*(1.+.28*sunward)+.07*smoothstep(155.,193.,r)));
}
`
const shade=`
uniform highp sampler2DShadow occlusion;
uniform mat4 lightVP;
float visibility(vec3 n){
 vec3 q=(lightVP*vec4(p+n*.026,1.)).xyz*.5+.5;
 vec2 edge=abs(q.xy-.5);
 float w=1.-smoothstep(.46,.498,max(edge.x,edge.y));
 q.z-=.00026;
 float lit=0.;
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)lit+=texture(occlusion,q+vec3(float(i),float(j),0.)*.00069);
 return mix(1.,lit/9.,w);
}
`
const project='gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);'
add(new T.SphereGeometry(295,48,32),common+`void main(){p=position+cameraPosition;${project}}`,common+`void main(){
 vec3 d=normalize(p-cameraPosition);
 vec2 u=d.xz/max(.035,d.y)*vec2(1.8,5.);
 float wisps=noise(u)*.5+noise(u*2.1)*.3+noise(u*5.)*.2;
 gl_FragColor=vec4(sky(d)+smoothstep(.45,.85,wisps)*smoothstep(.01,.24,d.y)*.024,1.);
}`)

// Dense mesh nearby and progressively larger cells towards the horizon.
const segments=mobile?240:400
const ground=new T.PlaneGeometry(2,2,segments,segments)
ground.rotateX(-Math.PI/2)
const pos=ground.attributes.position
const spread=u=>u*(38+165*u**4)
for(let i=0;i<pos.count;i++)pos.setXYZ(i,spread(pos.getX(i)),0,spread(pos.getZ(i)))
add(ground,common+`
varying float lightMask;
void main(){
 p=position;
 vec2 q=p.xz+origin;
 vec4 terrain=texture2D(field,(q+.25)/256.);
 p.y=terrain.r;lightMask=terrain.a;
 // Distant tiers are outside the playable near field and fade into the dust.
 float farField=smoothstep(78.,179.,length(p.xz));
 p.y+=farField*(4.+7.*noise(q*.017)+3.*noise(q*.042));
 v=normalize(vec3(terrain.g,1.,terrain.b));
 if(dot(p.xz,p.xz)<1800.){
 vec2 w=wake(p.xz);
 float s=w.y;
 float buried=1.-smoothstep(1.5,3.4,abs(level(s)-p.y));
 float trench=buried*smoothstep(-1.,2.,s)*(1.-smoothstep(20.,32.,s));
 float rim=abs(w.x)-3.;
 float plow=1.-smoothstep(.2,3.2,level(0.)-p.y);
 vec2 bow=vec2(w.x,-s+1.28);
 float ridge=length(bow)-3.06+.29*noise(q*2.);
 float mound=exp(-ridge*ridge*1.62)*plow*smoothstep(-1.5,.1,-s);
 p.y+=mound*(.34+.26*noise(q*4.)+.65*impact);
 p.y+=trench*(.49*exp(-rim*rim*1.4)-.46*exp(-w.x*w.x*.17));
 }
 ${project}
}`,common+shade+`
varying float lightMask;
void main(){
 vec2 q=p.xz+origin;
 float dist=length(cameraPosition-p);
 float patchiness=noise(q*.104)*.68+noise(q*.042)*.32;
 // Wind crosses the ridgelines. Ripples fork on the exposed slope
 // and disappear on smooth leeward slip faces and harder valley floors.
 vec2 warped=q+vec2(.36*patchiness,.13*noise(q*1.9));
 float wave=dot(warped,vec2(25.,5.))+3.6*noise(q*1.08);
 float split=noise(q*vec2(.47,1.63));
 float ripples=mix(sin(wave),sin(wave*1.13+2.*split),smoothstep(.32,.7,split));
 ripples=(ripples+.27*sin(2.*wave+.5))*exp(-.3*fwidth(wave));
 float grit=hash(gl_FragCoord.xy);
 float lee=smoothstep(.17,.5,v.x);
 float pavement=1.-smoothstep(-3.,-.64,p.y);
 float textureStrength=(1.-.92*lee)*(1.-.82*pavement);
 vec3 n=normalize(v+vec3(.163,0.,.032)*ripples*textureStrength);
 vec2 w=wake(p.xz);
 vec2 bow=vec2(w.x,-w.y+1.28);
 float slope=length(bow)-3.06+.29*noise(q*2.);
 float maskBow=(1.-smoothstep(.2,3.2,level(0.)-p.y))*smoothstep(-1.5,.1,-w.y);
 n.xz+=bearing(0.)*normalize(bow+.001)*maskBow*exp(-slope*slope*1.62)*slope*1.7;
 n=normalize(n);
 float light=dot(n,sun);
 float mask=lightMask*visibility(n);
 float contact=smoothstep(-.75,.3,w.y)*(1.-smoothstep(2.1,4.5,length(vec2(w.x,level(w.y)-p.y))));
 vec3 base=mix(vec3(.208,.164,.143),vec3(.276,.221,.183),patchiness);
 vec3 c=base+vec3(.84,.666,.436)*pow(max(.0,light),.59)*mask;
 c=mix(c,c*vec3(.9,1.,1.16),pavement*.76);
 float grazing=pow(1.-clamp(dot(n,normalize(cameraPosition-p)),0.,1.),4.);
 c+=vec3(.175,.125,.069)*grazing*mask*smoothstep(-.1,.48,light);
 c+=.018*noise(q*2.)+.013*ripples*textureStrength;
 c*=1.-.5*contact;
 c+=.029*(grit-.5)+.086*step(.997,grit)*max(light,0.)*mask;
 gl_FragColor=vec4(haze(c),1.);
}`)

const decode=data=>Uint8Array.from(atob(data),c=>c.charCodeAt(0)).buffer
function addWorm(){
 const raw=new Int16Array(decode('WORM_BYTES'))
 let offset=0
 function part(rows,cols,count,type){
  const g=new T.BufferGeometry(),idx=[],size=rows*cols*count
  const xyz=Float32Array.from(raw.subarray(offset,offset+size*3),(n,i)=>n/(i%3===2?560:6500));offset+=size*3
  for(let i=0;i<size;i++){
   if(Math.floor(i/cols)%rows===rows-1)continue
   let j=(i+1)%cols?i+1:i+1-cols
   idx.push(i,j,i+cols,j,j+cols,i+cols)
  }
  g.setAttribute('position',new T.BufferAttribute(xyz,3));g.setIndex(idx);g.computeVertexNormals()
  add(g,common+`
  varying vec3 local;
  void main(){
   local=position;
   float s=position.z;
   mat2 rot=frame(s);
   p=vec3(position.x,level(s),0.);
   p.yz+=rot*vec2(position.y,0.);
   v=vec3(normal.xy,-normal.z);v.yz=rot*v.yz;
   mat2 yaw=bearing(s);
   p.xz=centerAt(s).xz+yaw*p.xz;
   v.xz=yaw*v.xz;
   ${project}
  }`,common+shade+`
  varying vec3 local;
  void main(){
   vec3 n=normalize(v);
   vec3 eye=normalize(cameraPosition-p);
   if(dot(n,eye)<0.)n=-n;
   vec2 uv=vec2(atan(local.y,local.x)*3.,local.z);
   float mottling=noise(uv*2.)*.42+noise(uv*8.)*.32+noise(uv*37.)*.26;
   float ring=local.z*1.24+.12*sin(uv.x*1.667+local.z*.48)+.16*mottling;
   float fold=smoothstep(.0,.17,abs(fract(ring)-.13));
   float fine=noise(uv*103.);
   float scale=noise(uv*vec2(8.,18.)+mottling*.55);
   vec3 grain=vec3(noise(uv*32.),noise(uv*71.),fine)-.5;
   n=normalize(n+.48*grain);
   float vis=visibility(n);
   float light=max(0.,dot(n,sun))*vis;
   vec3 c=mix(vec3(.239,.181,.136),vec3(.668,.553,.427),smoothstep(.1,.9,mottling));
   c*=mix(1.,.64+.36*fold,smoothstep(.0,1.2,local.z));
   c*=.46+.16*n.y+.84*light+.09*max(0.,dot(n,vec3(.73,.45,.5)));
   c+=vec3(.38,.25,.137)*pow(1.-max(0.,dot(n,eye)),3.)*(.13+light);
   float caught=smoothstep(.3,.85,n.y)*smoothstep(.19,.72,mottling);
   c=mix(c,vec3(.78,.638,.448)*(.39+.84*light),caught*.43);
   c+=.071*(fine-.5)+.049*(scale-.5);
   c*=.78+.22*smoothstep(.19,.55,scale);
   if(${type}==1)c*=exp(-max(0.,local.z-.28)*1.46);
   if(${type}==2)c=vec3(.94,.718,.46)*(.38+max(0.,dot(n,sun))*.63)*(.64+mottling)*exp(-local.z*.65);
   c*=.6+.4*smoothstep(-.7,1.6,p.y-texture2D(field,(origin+p.xz+.25)/256.).r);
   gl_FragColor=vec4(haze(c),1.);
  }`,type!==2)
 }
 part(436,160,1,0);part(81,160,1,1);part(3,3,4368,2)
}
addWorm()

// Place the boots and hooks on the curved surface. Blend inertial movement
// from the planted feet to the shoulders and animate the two scarf layers.
function addRider(){
 const data=decode('RIDER_BYTES'),count=new Uint32Array(data,0,1)[0]
 const g=new T.BufferGeometry()
 const xyz=Float32Array.from(new Int16Array(data,4,count*3),n=>n/11000)
 g.setAttribute('position',new T.BufferAttribute(xyz,3))
 g.setAttribute('tint',new T.BufferAttribute(new Uint8Array(data,4+6*count,count*4),4))
 g.setIndex(new T.BufferAttribute(new Uint32Array(data,4+10*count),1))
 g.computeVertexNormals()
 add(g,common+`
 attribute vec4 tint;
 varying vec4 albedo;
 varying vec3 local;
 void main(){
  albedo=vec4(tint.rgb/255.,tint.w);local=position;
  vec3 q=position;
  float s=2.15;
  float heave=.5+.5*sin(4.*clock+.36*sin(7.*clock));
  float pull=turn*1.7+.5*sin(2.48*clock+.46*sin(clock*1.17));
  float grip=smoothstep(.18,.47,abs(q.x))*smoothstep(.5,.99,q.y)*smoothstep(.14,.32,q.z);
  q.z+=grip*sign(q.x)*.094*pull;
  q.y-=grip*.056*sign(q.x)*pull;
  float load=.25+.23*cos(clock*1.57-1.8);
  float brace=clamp(.24*abs(turn)+.41*max(-lift,0.)+.82*impact+.2*abs(frame(s)[0].y),0.,1.);
  float flex=smoothstep(.04,.89,q.y);
  float pitch=frame(s)[0].y;
  q.y-=(.038*heave+.095*load+.155*brace)*flex;
  q.z+=flex*(.04*heave-.73*pitch*q.y+.044*q.y-.155*max(lift,0.)+.18*brace);
  q.x+=flex*(turn*.285+.088*sin(clock*2.48)+.021*sin(clock*6.2));
  if(tint.w==1.){
   float u=max(0.,-position.z-.19);
   q.x+=u*(-turn*.23+.115*sin(5.*u-7.*clock)+.16);
   q.y+=u*(.092*sin(7.*u-10.*clock+position.x*2.)+.038*sin(14.*u-17.*clock)+.075);
   q.z-=.21*u;
   q.y+=u*max(.0,pitch)*.65;
  }
  q*=.9;
  float anchor=smoothstep(.5,.87,abs(q.x));
  q.y+=mix(3.052+.061*q.x,2.837-.067*q.x,anchor);
  p=vec3(q.x,level(s),-s);
  p.yz+=frame(s)*q.yz;
  float seat=s-q.z;
  vec2 fixedPoint=vec2(level(seat),-seat)+frame(seat)*vec2(q.y,0.);
  p.yz=mix(fixedPoint,p.yz,smoothstep(.08,.78,local.y));
  v=normal;v.yz=frame(s)*v.yz;
  mat2 yaw=bearing(s);
  p.xz=centerAt(s).xz+yaw*vec2(p.x,p.z+s);
  v.xz=yaw*v.xz;
  ${project}
 }`,common+shade+`
 varying vec4 albedo;
 varying vec3 local;
 void main(){
  vec3 n=normalize(v),eye=normalize(cameraPosition-p);
  vec3 fabric=normalize(cross(dFdx(p),dFdy(p)));
  if(albedo.a>.5 && albedo.a<1.5)n=fabric;
  if(dot(n,eye)<0.)n=-n;
  float vis=visibility(n);
  float diffuse=max(dot(n,sun),0.)*vis;
  float spec=pow(max(0.,dot(n,normalize(eye+sun))),24.)*vis;
  vec3 c=albedo.rgb*(.56+.18*n.y+diffuse*1.12+.18*noise(local.xy*165.)+.18*max(0.,dot(n,vec3(.46,.3,.78))));
  if(albedo.a>.5 && albedo.a<1.5)c+=albedo.rgb*vec3(.35,.283,.193);
  c+=vec3(1.,.76,.51)*(spec*(albedo.a==2.?.76:.115)+.24*pow(1.-max(dot(eye,n),0.),4.)*(.2+vis));
  gl_FragColor=vec4(haze(c),1.);
 }`,true)
}
addRider()

const updateSplash=createSplash(T,scene,field,renderer,mobile)
updateSplash.uniforms.sun.value=sun
const $=selector=>document.querySelector(selector)
const pause=$('#pause'),buttons=[...document.querySelectorAll('nav button')]
const cameraRig=new RideCamera()
const sound=gameSound()
let mode=0,orbit=0,zoom=1,playing=true,last=performance.now(),dirty=true
let started=false
const pointers=new Map()
const controls=[...document.querySelectorAll('[data-control]')]
// Latch a short key or finger tap until at least one simulation update.
const pressed=new Set(),touches=new Map(),taps=new Set()
const bindings={KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right',KeyW:'gas',ArrowUp:'gas',KeyS:'brake',ArrowDown:'brake',Space:'rise',ShiftLeft:'dive',ShiftRight:'dive'}
function input(){
 const held=new Set([...Array.from(pressed,code=>bindings[code]),...touches.values(),...taps])
 taps.clear()
 const state={}
 for(const name of Object.values(bindings))state[name]=held.has(name)
 return state
}
function choose(i){
 mode=i;orbit=0;zoom=1;cameraRig.reset();dirty=true
 buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)))
 $('#view span').textContent=views[i].name
}
function clearInput(){
 pressed.clear();touches.clear();taps.clear();pointers.clear()
 for(const button of controls)button.classList.remove('held')
}
function play(active){
 sound.pause(!active)
 playing=active;last=performance.now();clearInput()
 document.body.classList.toggle('paused',!playing)
 pause.setAttribute('aria-label',playing?'Pause':'Resume')
 pause.querySelector('path').setAttribute('d',playing?'M2 1h3v12H2zm7 0h3v12H9z':'M2 1L13 7L2 13Z')
}
function reset(){
 sound.reset();ride.reset();choose(0);play(true);started=false
 document.body.classList.remove('riding')
}
function begin(){
 sound.unlock()
 if(!started){started=true;document.body.classList.add('riding')}
}
buttons.forEach((b,i)=>b.onclick=()=>choose(i))
$('#view').onclick=()=>choose((mode+1)%views.length)
pause.onclick=()=>play(!playing)
$('#resume').onclick=()=>play(true)
$('#reset').onclick=reset
$('#help').onclick=()=>play(false)
window.addEventListener('keydown',e=>{
 if(blocked()||e.altKey||e.ctrlKey||e.metaKey)return
 if(e.code==='KeyM'&&!e.repeat){sound.toggle();return}
 if(e.target.matches('input[type=range]')&&!playing&&e.code.startsWith('Arrow'))return
 if(e.code in bindings){
  if(!playing&&e.target.matches('button'))return
  e.preventDefault()
  if(!playing)return
  if(!e.repeat)taps.add(bindings[e.code])
  pressed.add(e.code);begin()
 }else if(!e.repeat){
  if(e.code==='KeyP'||e.code==='Escape')play(!playing)
  if(e.code==='KeyC')choose((mode+1)%views.length)
  if(e.code==='KeyR')reset()
 }
})
window.addEventListener('keyup',e=>pressed.delete(e.code))
window.addEventListener('blur',()=>{if(playing&&(started||document.querySelector("#sound").dataset.status))play(false)})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing&&(started||document.querySelector("#sound").dataset.status))play(false)})
function hold(id,button){
 const action=button?.dataset.control
 if(touches.get(id)===action)return
 if(action){
  taps.add(action);touches.set(id,action)
 }else touches.delete(id)
 const held=new Set(touches.values())
 for(const b of controls)b.classList.toggle('held',held.has(b.dataset.control))
}
for(const b of controls){
 b.onpointerdown=e=>{
  if(!playing||blocked())return
  e.preventDefault();b.setPointerCapture(e.pointerId)
  hold(e.pointerId,b);begin()
 }
 // Keep the current action across the gap between adjacent buttons.
 b.onpointermove=e=>{
  if(!touches.has(e.pointerId))return
  const next=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-control]')
  if(next?.parentElement===b.parentElement)hold(e.pointerId,next)
 }
 b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>hold(e.pointerId,null)
}
// Some mobile browsers only grant audio playback on touch release.
$('.touch').addEventListener('touchend',()=>{if(playing&&started&&!blocked())sound.unlock()},{passive:true})
const magnify=factor=>{zoom=T.MathUtils.clamp(zoom*factor,.76,1.7);dirty=true}
canvas.onpointerdown=e=>{
 if(!playing||blocked()||pointers.size>=2)return
 canvas.setPointerCapture(e.pointerId)
 pointers.set(e.pointerId,e)
}
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>pointers.delete(e.pointerId)
canvas.onpointermove=e=>{
 const prev=pointers.get(e.pointerId)
 if(!prev)return
 if(pointers.size===2){
  const other=[...pointers.values()].find(p=>p!==prev)
  const span=p=>Math.max(8,Math.hypot(p.clientX-other.clientX,p.clientY-other.clientY))
  magnify(span(prev)/span(e))
 }else orbit-=(e.clientX-prev.clientX)*.007
 pointers.set(e.pointerId,e);dirty=true
}
canvas.onwheel=e=>{e.preventDefault();magnify(Math.exp(e.deltaY*.0008))}
function resize(){
 if(blocked()||!canvas.clientHeight||!canvas.clientWidth)return
 dirty=true;cam.aspect=canvas.clientWidth/canvas.clientHeight
 const budget=mobile?Math.sqrt(800000/(canvas.clientWidth*canvas.clientHeight)):Infinity
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.5,1920/canvas.clientWidth,budget))
 renderer.setSize(canvas.clientWidth,canvas.clientHeight,false)
}
if(mobile)portrait.addEventListener('change',()=>{
 if(blocked()){
  if(playing&&started)play(false)
  else clearInput()
 }else{
  last=performance.now()
  resize()
 }
})
new ResizeObserver(resize).observe(canvas);resize()

const shadowTarget=new T.Vector3()
function draw(dt){
 fillSpine(ride,profile)
 uniforms.origin.value.set(ride.x,ride.z)
 uniforms.turn.value=ride.steer;uniforms.impact.value=ride.impact||0;uniforms.lift.value=ride.lift;uniforms.clock.value=ride.time
 updateSplash(ride,profile)
 const target=shadowTarget.fromArray(profile,88)
 light.position.copy(sun).multiplyScalar(50).add(target)
 light.lookAt(target);light.updateMatrixWorld()
 uniforms.lightVP.value.multiplyMatrices(light.projectionMatrix,light.matrixWorldInverse)
 cameraRig.update(cam,ride,profile,mode,orbit,zoom,dt)
 renderer.setRenderTarget(depth);renderer.render(casters,light)
 renderer.setRenderTarget(null);renderer.render(scene,cam)
 const speed=Math.round(ride.speed*3.6)
 $('#speed').textContent=String(speed).padStart(2,'0')
 $('#meter').style.transform='scaleX('+ride.speed/maxSpeed+')'
 $('#distance').textContent=ride.distance<1000?Math.floor(ride.distance)+' m':(ride.distance/1000).toFixed(2)+' km'
 const deg=(Math.round(-ride.heading*180/Math.PI)%360+360)%360
 $('#heading').textContent=['N','NE','E','SE','S','SW','W','NW'][Math.round(deg/45)%8]+'  '+String(deg).padStart(3,'0')+'°'
 $('#dial').style.transform='rotate('+ride.heading+'rad)'
 $('#state').textContent=ride.lift<-.34?'Diving':ride.impact>.25?'Landing':ride.airborne?'Airborne':ride.lift>.34?'Breaching':speed?'Riding':'At rest'
}
renderer.setAnimationLoop(now=>{
 if(blocked())return
 const dt=Math.max(0,Math.min(.08,(now-last)/1000));last=now
 if(playing&&dt>0){
  ride.advance(dt,input())
  sound.update(ride,mode)
  if(!pointers.size&&ride.speed>0)orbit=T.MathUtils.damp(orbit,0,3.6,dt)
 }
 if(dirty||playing){dirty=false;draw(dt)}
})
