import {riderRig} from './rider-rig.js'
import {gameSound} from './sound.js'
import {fillSpine} from './spine.mjs'
import {RideCamera,views} from './camera.js'
import {Ride,maxSpeed} from './ride.mjs'
import {terrain,field,relief,bake} from './desert.js'
import {decode} from './bytes.js'
import {unpack} from './pack.mjs'
import {vertexNormals} from './normals.js'
import * as T from 'three'
import { createSplash } from './splash.js'
import {createFoes} from './foes.js'
import {createHud} from './hud.js'
import {Mission,Progress} from './missions.mjs'

const canvas=document.querySelector('canvas')
const mobile=document.documentElement.classList.contains('touchscreen')
const portrait=matchMedia('(orientation:portrait)')
const blocked=()=>mobile&&portrait.matches
// Laptops with a touchscreen keep their window. Phones and tablets play full screen.
const handheld=mobile&&matchMedia('(pointer:coarse)').matches
const page=document.documentElement
// iPads can fill the screen, but swiping down leaves it, which would end a camera
// drag. They have no orientation lock either, so its presence rules them out.
const canFill=handheld&&document.fullscreenEnabled&&!!screen.orientation?.lock
// Browsers only allow this on a finished tap, never on touch down.
async function fillScreen(){
 if(!canFill||document.fullscreenElement)return
 try{
  await page.requestFullscreen({navigationUI:'hide'})
  await screen.orientation.lock('landscape')
 }catch{} // Refused, or no orientation lock: keep playing as is
}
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
const profile=new Float32Array(112*4)
const uniforms={
 field:{value:field},origin:{value:new T.Vector2()},turn:{value:0},impact:{value:0},lift:{value:0},clock:{value:0},heights:{value:profile},sun:{value:sun},
 occlusion:{value:depth.depthTexture},
 lightVP:{value:new T.Matrix4().multiplyMatrices(light.projectionMatrix,light.matrixWorldInverse)}
}
const casters=new T.Scene()
// Nothing in either scene has a transform of its own.
scene.matrixWorldAutoUpdate=casters.matrixWorldAutoUpdate=false
// Every material starts compiling here. The geometry is built afterwards, while
// the graphics driver works in the background.
const pending=[]
function add(build,vertexShader,fragmentShader,casts=false,order=0){
 const passes=[[scene,new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,side:T.DoubleSide})]]
 if(casts)passes.push([casters,new T.ShaderMaterial({uniforms,vertexShader,fragmentShader:'void main(){gl_FragColor=vec4(1.);}',side:T.DoubleSide,colorWrite:false})])
 for(const [parent,material] of passes){
  renderer.setRenderTarget(parent===casters?depth:null)
  renderer.compile(new T.Mesh(new T.BufferGeometry(),material),cam,parent)
 }
 pending.push(()=>{
  // Pieces share the materials and have bounds of their own for culling.
  // With multisampling, some drivers leave stray samples of the clear color
  // along an edge that is finished by a later draw. Draw each surface whole
  // there, over the sky. Phones and the shadow map do not multisample.
  const {whole,pieces}=build()
  for(const [parent,material] of passes){
   const split=pieces&&(mobile||parent===casters)
   for(const g of split?pieces:[whole]){
    const mesh=new T.Mesh(g,material)
    mesh.renderOrder=order
    mesh.frustumCulled=!!split;parent.add(mesh)
   }
  }
 })
}
// Share the vertices of a mesh between pieces that can be culled separately.
function slice(g,index){
 const piece=new T.BufferGeometry()
 for(const name in g.attributes)piece.setAttribute(name,g.attributes[name])
 piece.setIndex(new T.BufferAttribute(index,1))
 piece.boundingSphere=new T.Sphere()
 return piece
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
// Roll across a ring before pitching and yawing it along the spine.
mat2 bankAt(float s){
 float u=clamp(s*2.+1.,0.,110.99);
 float a=mix(heights[int(u)].w,heights[int(u)+1].w,fract(u));
 return mat2(cos(a),-sin(a),sin(a),cos(a));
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
 if(w<=0.)return 1.;
 q.z-=.00026;
 float lit=0.;
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)lit+=texture(occlusion,q+vec3(float(i),float(j),0.)*.00069);
 return mix(1.,lit/9.,w);
}
`
const project='gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);'
add(()=>({whole:new T.SphereGeometry(295,48,32)}),common+`void main(){p=position+cameraPosition;${project}}`,common+`void main(){
 vec3 d=normalize(p-cameraPosition);
 vec2 u=d.xz/max(.035,d.y)*vec2(1.8,5.);
 float wisps=noise(u)*.5+noise(u*2.1)*.3+noise(u*5.)*.2;
 gl_FragColor=vec4(sky(d)+smoothstep(.45,.85,wisps)*smoothstep(.01,.24,d.y)*.024,1.);
}`,false,mobile?1:0) // Without multisampling, shade only the sky that shows.

// Dense mesh nearby and progressively larger cells towards the horizon.
function buildGround(){
 const segments=mobile?240:400,tile=mobile?segments/8:segments,cols=segments+1
 const line=Float32Array.from({length:cols},(_,i)=>{
  const u=Math.fround(i*2/segments-1)
  return u*(38+165*u**4)
 })
 const xyz=new Float32Array(cols*cols*3)
 for(let i=0,z=0;z<cols;z++)for(let x=0;x<cols;x++,i+=3){xyz[i]=line[x];xyz[i+2]=line[z]}
 const ground=new T.BufferGeometry(),tiles=[]
 // Tiles behind or beside the camera skip the vertex shader altogether.
 ground.setAttribute('position',new T.BufferAttribute(xyz,3))
 for(let z=0;z<segments;z+=tile)for(let x=0;x<segments;x+=tile){
  const index=new (cols*cols>65535?Uint32Array:Uint16Array)(tile*tile*6)
  for(let k=0,j=z;j<z+tile;j++)for(let i=x;i<x+tile;i++){
   const a=j*cols+i,b=a+cols
   index[k++]=a;index[k++]=b;index[k++]=a+1;index[k++]=b;index[k++]=b+1;index[k++]=a+1
  }
  const piece=slice(ground,index)
  // Dune heights plus the raised horizon, bow wave and trench.
  piece.boundingSphere.setFromPoints([
   new T.Vector3(line[x],relief[0]-1,line[z]),
   new T.Vector3(line[x+tile],relief[1]+16,line[z+tile])
  ])
  tiles.push(piece)
 }
 return {whole:tiles[0],pieces:mobile&&tiles}
}
add(buildGround,common+`
varying float lightMask;
void main(){
 p=position;
 vec2 q=p.xz+origin;
 vec4 terrain=texture2D(field,(q+.25)/256.);
 p.y=terrain.r;lightMask=terrain.a;
 // Distant tiers are outside the playable near field and fade into the dust.
 float farField=smoothstep(78.,179.,length(p.xz));
 if(farField>0.)p.y+=farField*(4.+7.*noise(q*.017)+3.*noise(q*.042));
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
 float speckle=noise(q*2.);
 float maskBow=(1.-smoothstep(.2,3.2,level(0.)-p.y))*smoothstep(-1.5,.1,-w.y);
 if(maskBow>0.){
  vec2 bow=vec2(w.x,-w.y+1.28);
  float slope=length(bow)-3.06+.29*speckle;
  n.xz+=bearing(0.)*normalize(bow+.001)*maskBow*exp(-slope*slope*1.62)*slope*1.7;
 }
 n=normalize(n);
 float light=dot(n,sun);
 // Below -.1 every term using the mask is zero.
 float mask=lightMask>0.&&light>-.1?lightMask*visibility(n):0.;
 float contact=smoothstep(-.75,.3,w.y)*(1.-smoothstep(2.1,4.5,length(vec2(w.x,level(w.y)-p.y))));
 vec3 base=mix(vec3(.208,.164,.143),vec3(.276,.221,.183),patchiness);
 vec3 c=base+vec3(.84,.666,.436)*pow(max(.0,light),.59)*mask;
 c=mix(c,c*vec3(.9,1.,1.16),pavement*.76);
 float grazing=pow(1.-clamp(dot(n,normalize(cameraPosition-p)),0.,1.),4.);
 c+=vec3(.175,.125,.069)*grazing*mask*smoothstep(-.1,.48,light);
 c+=.018*speckle+.013*ripples*textureStrength;
 c*=1.-.5*contact;
 c+=.029*(grit-.5)+.086*step(.997,grit)*max(light,0.)*mask;
 gl_FragColor=vec4(haze(c),1.);
}`)

const segmentsOfWorm=[]
let wormData
// Decoded once, for the player's worm and the rival.
const worm=()=>wormData??=unpack(decode(MODELS.worm),new Int16Array(MODELS.wormLength),3)
function addWorm(rows,cols,count,type,offset){
 add(()=>{
  const wormData=worm()
  const g=new T.BufferGeometry(),size=rows*cols*count
  const xyz=new Float32Array(size*3),idx=new (size>65535?Uint32Array:Uint16Array)((rows-1)*cols*count*6)
  for(let i=0;i<xyz.length;i++)xyz[i]=wormData[offset+i]/(i%3===2?560:6500)
  for(let i=0,k=0;i<size;i++){
   if(Math.floor(i/cols)%rows===rows-1)continue
   const j=(i+1)%cols?i+1:i+1-cols
   idx[k++]=i;idx[k++]=j;idx[k++]=i+cols;idx[k++]=j;idx[k++]=j+cols;idx[k++]=i+cols
  }
  g.setAttribute('position',new T.BufferAttribute(xyz,3))
  g.setAttribute('normal',new T.BufferAttribute(vertexNormals(xyz,idx),3))
  g.setIndex(new T.BufferAttribute(idx,1))
  let pieces
  if(type===0){
   // Cut the body into short tubes. boundWorm() moves their bounds every frame.
   const bands=5,band=(rows-1)/bands
   pieces=Array.from({length:bands},(_,b)=>{
    const piece=slice(g,idx.slice(b*band*cols*6,(b+1)*band*cols*6))
    let from=Infinity,to=-Infinity,radius=0
    for(let i=b*band*cols*3;i<((b+1)*band+1)*cols*3;i+=3){
     from=Math.min(from,xyz[i+2]);to=Math.max(to,xyz[i+2])
     radius=Math.max(radius,Math.hypot(xyz[i],xyz[i+1]))
    }
    segmentsOfWorm.push({sphere:piece.boundingSphere,from,to,radius})
    return piece
   })
  }
  return {whole:g,pieces}
 },common+`
  varying vec3 local;
  void main(){
   local=position;
   float s=position.z;
   mat2 rot=frame(s),roll=bankAt(s);
   vec2 ring=roll*position.xy;
   p=vec3(ring.x,level(s),0.);
   p.yz+=rot*vec2(ring.y,0.);
   v=vec3(roll*normal.xy,-normal.z);v.yz=rot*v.yz;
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
   float facing=dot(n,sun);
   float light=facing>0.?facing*visibility(n):0.;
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
addWorm(436,160,1,0,0)
addWorm(81,160,1,1,436*160*3)
addWorm(3,3,4368,2,(436+81)*160*3)
// The shader hangs each ring on the interpolated spine and only rotates it, so
// the spine points around a tube plus its widest ring always enclose it.
function boundWorm(){
 for(const {sphere,from,to,radius} of segmentsOfWorm){
  const a=T.MathUtils.clamp(Math.floor(from*2+1),0,111),b=T.MathUtils.clamp(Math.ceil(to*2+1),0,111)
  const mid=(a+b>>1)*4
  sphere.center.fromArray(profile,mid)
  let reach=0
  for(let i=a*4;i<=b*4;i+=4)reach=Math.max(reach,Math.hypot(profile[i]-profile[mid],profile[i+1]-profile[mid+1],profile[i+2]-profile[mid+2]))
  sphere.radius=reach+radius+.05
 }
}

// Place the boots and hooks on the curved surface. Blend inertial movement
// from the planted feet to the shoulders and animate the two scarf layers.
const rig=riderRig(MODELS.riderCount)
uniforms.pose={value:rig.bones}
uniforms.hookWeight={value:0}
uniforms.hookSide={value:0}
function buildRider(){
 const g=new T.BufferGeometry(),count=MODELS.riderCount
 const raw=unpack(decode(MODELS.position),new Int16Array(count*3),3)
 const index=unpack(decode(MODELS.index),new Uint32Array(MODELS.riderIndices),3)
 const xyz=new Float32Array(raw.length)
 for(let i=0;i<raw.length;i++)xyz[i]=raw[i]/11000
 g.setAttribute('position',new T.BufferAttribute(xyz,3))
 g.setAttribute('tint',new T.BufferAttribute(unpack(decode(MODELS.tint),new Uint8Array(count*4),4),4))
 g.setAttribute('normal',new T.BufferAttribute(vertexNormals(xyz,index),3))
 g.setIndex(new T.BufferAttribute(index,1))
 g.setAttribute('joint',new T.BufferAttribute(rig.ids,1))
 return {whole:g}
}
add(buildRider,common+`
 attribute vec4 tint;
 attribute float joint;
 uniform mat4 pose[17];
 uniform float hookWeight,hookSide;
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
  vec3 posedNormal=normal;
  if(hookWeight>0.){
   mat4 bone=pose[int(joint)];
   vec3 pulled=(bone*vec4(position,1.)).xyz;
   if(tint.w==1.){
    float tail=max(0.,-position.z-.19);
    // The loose end trails in the slipstream independently of the torso.
    vec3 neck=vec3(.02,1.14,-.29);
    vec3 flow=vec3(.095*sin(5.*tail-8.*clock)-.35*hookSide,.03+.065*sin(7.*tail-11.*clock)-.17*max(turn,0.),-.78);
    vec3 fold=position-neck-tail*vec3(.175,-.22,-1.);
    vec3 cloth=(bone*vec4(neck,1.)).xyz+tail*flow+fold*vec3(.62,.62,.72);
    pulled=mix(pulled,cloth,smoothstep(.0,.27,tail));
   }
   q=mix(q,pulled,hookWeight);
   posedNormal=mix(normal,mat3(bone)*normal,hookWeight);
  }
  q*=.9;
  float anchor=smoothstep(.5,.87,abs(mix(q.x,.9*position.x,hookWeight)));
  q.y+=mix(3.052+.061*q.x,2.837-.067*q.x,anchor);
  mat2 roll=bankAt(s);
  q.xy=roll*q.xy;
  posedNormal.xy=roll*posedNormal.xy;
  p=vec3(q.x,level(s),-s);
  p.yz+=frame(s)*q.yz;
  float seat=s-q.z;
  vec2 fixedPoint=vec2(level(seat),-seat)+frame(seat)*vec2(q.y,0.);
  p.yz=mix(fixedPoint,p.yz,smoothstep(.08,.78,local.y));
  v=posedNormal;v.yz=frame(s)*v.yz;
  mat2 yaw=bearing(s);
  p.xz=centerAt(s).xz+yaw*vec2(p.x,p.z+s);
  if(hookWeight>0.&&local.y<.78){
   vec2 contact=centerAt(seat).xz+bearing(seat)*vec2(q.x,fixedPoint.y+seat);
   p.xz=mix(p.xz,contact,hookWeight*(1.-smoothstep(.08,.78,local.y)));
  }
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

renderer.setRenderTarget(null)
const updateSplash=createSplash(scene,field,renderer,mobile)
updateSplash.uniforms.sun.value=sun
const foes=createFoes(scene,{uniforms,common,shade,mobile,worm})
renderer.compile(scene,cam)
bake()
for(const build of pending)build()
foes.prepare()
const ride=new Ride(terrain)
const $=selector=>document.querySelector(selector)
const pause=$('#pause'),buttons=[...document.querySelectorAll('nav button')]
const cameraRig=new RideCamera()
const sound=gameSound()
let mode=0,orbit=0,zoom=1,playing=true,last=performance.now(),dirty=true
let started=false
// level is null in a free ride. Restarting builds a new mission.
let level=null,mission=null,menu=true,jolt=0
const progress=new Progress(()=>localStorage)
const calm=matchMedia('(prefers-reduced-motion:reduce)')
const pointers=new Map()
const controls=[...document.querySelectorAll('[data-control]')]
// Latch a short key or finger tap until at least one simulation update.
const pressed=new Set(),touches=new Map(),taps=new Set()
const bindings={KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right',KeyW:'gas',ArrowUp:'gas',KeyS:'brake',ArrowDown:'brake',Space:'rise',ShiftLeft:'dive',ShiftRight:'dive'}
let pendingHook=0,lastArrow='',lastTap=-Infinity
function input(){
 const held=new Set([...Array.from(pressed,code=>bindings[code]),...touches.values(),...taps])
 taps.clear()
 const state={hook:pendingHook}
 pendingHook=0
 for(const name of Object.values(bindings))state[name]=held.has(name)
 return state
}
function choose(i){
 mode=i;orbit=0;zoom=1;cameraRig.reset();dirty=true
 buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)))
 $('#view span').textContent=views[i].name
}
function clearInput(){
 pendingHook=0;lastArrow=''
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
 sound.reset();ride.reset();choose(0);started=false;menu=false;jolt=0
 mission=level===null?null:new Mission(level,{terrain})
 foes.reset();hud.ride(mission);play(true)
 document.body.classList.remove('riding')
}
function enter(next){
 if(next!==null&&progress.status(next)!=='open')return
 level=next;reset()
}
// Freeze the ride behind a full menu, where P and Escape do nothing.
function leave(){
 play(false);menu=true
 document.body.classList.remove('paused')
}
function title(){
 const from=level
 sound.reset();ride.reset();choose(0);leave()
 mission=level=null;started=false
 foes.reset();hud.ride(null);hud.title(from??0)
}
const hud=createHud({progress,start:enter,restart(){fillScreen();reset()},title})
// Sound and screen effects for what just happened in the mission, by event
// type. The level's stage in foes.js adds sand and debris.
const cues={
 rise:['dive',.5,.8],score:['impact',1,.72],miss:['call',.6,.7],hurt:['impact',1.1,.55],
 won:['call',.9,1],lost:['dive',1,.6],
 arrive:['launch',.45,1.35],swoop:['launch',.6,1.15],fire:['launch',.75,1.7],blast:['impact',1.05,.82],crash:['impact',.9,.62],
 rear:['call',1,.62],ridge:['dive',.6,.6],turn:['call',.55,.8],slam:['impact',1,.5],throe:['impact',.7,.6],fall:['impact',1.1,.45]
}
function react(event){
 const {type}=event
 foes.event(mission,event)
 if(cues[type])sound.shot(...cues[type])
 // Save at once, in case the player leaves before the results appear.
 if(type==='won')progress.record(mission)
 if(type==='score')jolt=.7
 if(type==='hurt')jolt=1
 if(type==='score'||type==='miss'||type==='hurt')hud.flash(type)
}
function begin(){
 sound.unlock()
 if(!started){started=true;document.body.classList.add('riding')}
}
buttons.forEach((b,i)=>b.onclick=()=>choose(i))
$('#view').onclick=()=>choose((mode+1)%views.length)
pause.onclick=()=>{if(!menu)play(!playing)}
$('#resume').onclick=()=>{fillScreen();play(true)}
$('#reset').onclick=()=>{fillScreen();reset()}
$('#fill').onclick=fillScreen
$('#fill').hidden=!canFill
// iPhones and iPads get full screen from the Home Screen. Only they define standalone.
$('#install').hidden=canFill||!handheld||navigator.standalone!==false
document.addEventListener('fullscreenchange',()=>{
 if(!document.fullscreenElement&&playing&&(started||mission))play(false)
})
$('#help').onclick=()=>play(false)
window.addEventListener('keydown',e=>{
 if(blocked()||e.altKey||e.ctrlKey||e.metaKey)return
 if((e.code==='KeyQ'||e.code==='KeyE')&&playing&&!e.repeat){
  pendingHook=e.code==='KeyQ'?1:-1;begin();return
 }
 if(e.code==='KeyM'&&!e.repeat){sound.toggle();return}
 if(e.target.matches('input[type=range]')&&!playing&&e.code.startsWith('Arrow'))return
 if(e.code in bindings){
  if(!playing&&e.target.matches('button'))return
  e.preventDefault()
  if(!playing)return
  if(!e.repeat)taps.add(bindings[e.code])
  pressed.add(e.code);begin()
 }else if(!e.repeat){
  if((e.code==='KeyP'||e.code==='Escape')&&!menu)play(!playing)
  if(e.code==='KeyC'&&!menu)choose((mode+1)%views.length)
  // Restart from the results too, but not from the title.
  if(e.code==='KeyR'&&!document.body.classList.contains('titled'))reset()
 }
})
window.addEventListener('keyup',e=>pressed.delete(e.code))
window.addEventListener('blur',()=>{if(playing&&(started||mission||document.querySelector("#sound").dataset.status))play(false)})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing&&(started||mission||document.querySelector("#sound").dataset.status))play(false)})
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
  const action=b.dataset.control
  if(action==='left'||action==='right'){
   if(action===lastArrow&&e.timeStamp-lastTap<340&&!ride.hook.side){
    pendingHook=action==='left'?1:-1
    lastArrow=''
   }else{lastArrow=action;lastTap=e.timeStamp}
  }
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
$('.touch').addEventListener('touchend',e=>{
 if(!playing||!started||blocked())return
 sound.unlock()
 // Wait for the last finger, since the resize could cancel a held control.
 if(!e.touches.length)fillScreen()
},{passive:true})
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
 hud.resize(canvas.clientWidth,canvas.clientHeight)
}
if(mobile)portrait.addEventListener('change',()=>{
 if(blocked()){
  if(playing&&(started||mission))play(false)
  else clearInput()
 }else{
  last=performance.now()
  resize()
 }
})
new ResizeObserver(resize).observe(canvas);resize()

// Touch the page only when a reading changes, sparing layout and paint.
const readings={}
for(const id of ['speed','meter','distance','heading','dial','state'])readings[id]={el:$('#'+id),value:null}
function show(id,value){
 const reading=readings[id]
 if(reading.value===value)return
 reading.value=value
 if(id==='meter'||id==='dial')reading.el.style.transform=value
 else reading.el.textContent=value
}
const shadowTarget=new T.Vector3()
function draw(dt){
 rig.update(ride.hook,ride.bank)
 uniforms.hookWeight.value=ride.hook.weight
 uniforms.hookSide.value=-ride.hook.side
 fillSpine(ride,profile);boundWorm()
 uniforms.origin.value.set(ride.x,ride.z)
 uniforms.turn.value=ride.steer;uniforms.impact.value=ride.impact||0;uniforms.lift.value=ride.lift;uniforms.clock.value=ride.time
 updateSplash(ride,profile)
 const target=shadowTarget.fromArray(profile,88)
 light.position.copy(sun).multiplyScalar(50).add(target)
 light.lookAt(target);light.updateMatrixWorld()
 uniforms.lightVP.value.multiplyMatrices(light.projectionMatrix,light.matrixWorldInverse)
 cameraRig.update(cam,ride,profile,mode,orbit,zoom,dt)
 const targets=foes.update(mission,ride,playing?dt:0)
 if(jolt>.01&&!calm.matches){
  // Only ever upwards, since the camera already keeps close to the sand.
  cam.position.y+=.22*jolt*(1+Math.sin(ride.time*43));cam.rotateZ(.012*jolt*Math.sin(ride.time*37))
 }
 renderer.setRenderTarget(depth);renderer.render(casters,light)
 renderer.setRenderTarget(null);renderer.render(scene,cam)
 if(mission)hud.update(mission,targets,cam)
 const speed=Math.round(ride.speed*3.6)
 show('speed',String(speed).padStart(2,'0'))
 show('meter','scaleX('+ride.speed/maxSpeed+')')
 show('distance',ride.distance<1000?Math.floor(ride.distance)+' m':(ride.distance/1000).toFixed(2)+' km')
 const deg=(Math.round(-ride.heading*180/Math.PI)%360+360)%360
 show('heading',['N','NE','E','SE','S','SW','W','NW'][Math.round(deg/45)%8]+'  '+String(deg).padStart(3,'0')+'°')
 show('dial','rotate('+ride.heading+'rad)')
 show('state',ride.hook.side?(ride.hook.side>0?'Hook left':'Hook right'):ride.lift<-.34?'Diving':ride.impact>.25?'Landing':ride.airborne?'Airborne':ride.lift>.34?'Breaching':speed?'Riding':'At rest')
}
// Nothing can be drawn until the browser restores a lost context.
let lost=false
canvas.addEventListener('webglcontextlost',()=>{lost=true;if(!menu&&playing)play(false)})
canvas.addEventListener('webglcontextrestored',()=>{lost=false;dirty=true})
let loading=true
renderer.setAnimationLoop(now=>{
 // Lift the loading screen once the first frame has been drawn
 if(loading){
  foes.warm(ride,()=>draw(0));renderer.getContext().finish()
  loading=false;requestAnimationFrame(()=>window.splashScreen?.done())
 }
 if(blocked()||lost)return
 const dt=Math.max(0,Math.min(.08,(now-last)/1000));last=now
 if(playing&&dt>0){
  if(mission){
   mission.advance(dt,ride,input())
   for(const event of mission.drain())react(event)
   jolt*=Math.exp(-5*dt)
   if(mission.done){
    leave();hud.results(mission)
   }
  }else ride.advance(dt,input())
  sound.update(ride,mode)
  if(!pointers.size&&ride.speed>0)orbit=T.MathUtils.damp(orbit,0,3.6,dt)
 }
 if(dirty||playing){dirty=false;draw(dt);sound.warm()}
})
title()
// The browser tests define this before the page loads. Nothing else does.
window.duneTest?.({ride,get mission(){return mission}})
