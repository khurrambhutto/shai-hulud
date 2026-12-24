// Rows store past world-space spine positions. Once ejected, the sand
// travels independently of the rider's subsequent steering or braking.
import * as T from 'three'
const LOOP=240,N=81,ROWS=52,STEP=.125
const shared=`
precision highp int;
uniform float clock;
uniform sampler2D ground,body;
uniform vec3 sun;
uniform float rowPhase;
uniform vec3 hookTrail;
uniform vec2 origin,velocity;
uvec3 pcg(uvec3 v){
 v=v*1664525u+1013904223u;
 v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;
 v^=v>>16u;
 v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;
 return v;
}
vec3 rnd(float a,float b,float c){return vec3(pcg(uvec3(a,b,c))>>8u)/16777216.;}
vec4 spine(float s,float age){
 float u=clamp(s*2.,0.,${N-1}.-.001);
 float v=clamp(1.+age/${STEP}-rowPhase,0.,${ROWS-1}.-.001);
 if(age<rowPhase*${STEP})v=age/max(.00001,rowPhase*${STEP});
 ivec2 i=ivec2(u,v);
 vec2 f=fract(vec2(u,v));
 vec4 q=mix(mix(texelFetch(body,i,0),texelFetch(body,i+ivec2(1,0),0),f.x),
  mix(texelFetch(body,i+ivec2(0,1),0),texelFetch(body,i+ivec2(1,1),0),f.x),f.y);
 q.xz-=origin;
 return q;
}
float radius(float s){return mix(3.1,2.4,clamp(s/30.,0.,1.));}
float dune(vec2 p){return texture2D(ground,(p+origin+.25)/256.).r;}
vec3 haze(vec3 c,vec3 p){
 vec3 d=p-cameraPosition;float dist=length(d);
 float l=max(0.,dot(d/dist,sun));
 return mix(c,vec3(.895,.818,.688)+vec3(.2,.15,.08)*pow(l,9.),1.-exp(-pow(dist*.009,1.65)));
}
// 1 in sunlight, lower where the body stands between p and the sun
float sunlit(vec3 p){
 vec3 center=spine(min(length(p.xz),31.),0.).xyz;
 float t=max(0.,dot(center-p,sun));
 return mix(.44,1.,smoothstep(2.25,3.4,length(p+t*sun-center)));
}
`
const emit=`
struct Contact{float h,d,r,x,slope,power,speed,strike;vec2 pos;mat2 rot;};
Contact touch(float s,float age,float side){
 Contact c;
 vec4 m=spine(s,age),back=spine(s+.6,age);
 vec2 f=normalize(m.xz-back.xz);
 c.rot=mat2(f.y,-f.x,f.x,f.y);c.pos=m.xz;c.speed=m.w;
 c.r=radius(s);
 c.h=m.y;
 c.slope=(back.y-m.y)/.6;
 c.x=c.r*.6;
 for(int i=0;i<3;i++){
  c.d=c.h-dune(c.pos+c.rot[0]*(side*c.x));
  c.x=mix(c.x,sqrt(max(c.r*c.r-c.d*c.d,0.)),.8);
 }
 float e=1.-c.d*c.d/(c.r*c.r);
 // Only the approach velocity normal to the actual moving contact
 // surface drives a landing plume. Fast travel along a slope is not a hit.
 vec4 prev=spine(s,age+.125);
 float penetration=prev.y-dune(prev.xz)-m.y+dune(m.xz);
 c.strike=smoothstep(.28,1.36,penetration)*smoothstep(-.18,.22,e);
 c.power=smoothstep(0.,.4,e)*clamp(.22+1.25*abs(c.slope),0.,1.);
 // Load the outside shoulder of the worm during a hook turn. Evaluate
 // at emission time so older plumes keep moving after the rider recovers.
 if(side*hookTrail.y<0.){
  float entry=hookTrail.x-age-s/max(5.,m.w);
  float skid=smoothstep(.84,1.62,entry)*(1.-smoothstep(2.45,3.02,entry));
  skid*=1.-smoothstep(hookTrail.z,hookTrail.z+.35,entry);
  c.strike=max(c.strike,skid*smoothstep(.01,.52,e)*smoothstep(4.,12.,c.speed));
 }
 c.power=max(c.power,c.strike);
 c.speed=max(c.speed,6.*c.strike);
 return c;
}
// Displacement with linear air drag k
vec3 fly(vec3 v,float k,float g,float a){
 float f=(1.-exp(-k*a))/k;
 return vec3(v.x*f,v.y*f-g*(a-f)/k,v.z*f);
}
vec3 flyV(vec3 v,float k,float g,float a){
 float e=exp(-k*a);
 return vec3(v.x*e,v.y*e-g*(1.-e)/k,v.z*e);
}
`

const grainVertex=shared+emit+`
uniform vec2 res;
attribute vec4 a;   // per-grain randoms
attribute vec4 jet; // jet id, cycles per loop, phase, kind (0 grain, 1 clump)
varying vec2 uvq;
varying vec3 tint;
varying vec4 info;  // opacity, clump, seed, length/width
void main(){
 float turn=clock/${LOOP}.*jet.y+jet.z,life=${LOOP}./jet.y;
 float cycle=mod(floor(turn),jet.y);
 float age=fract(turn)*life;
 vec3 j0=rnd(jet.x,cycle,1.),j1=rnd(jet.x,cycle,2.),j2=rnd(jet.x,cycle,3.);
 vec3 g0=rnd(float(gl_InstanceID),cycle,7.),g1=rnd(float(gl_InstanceID),cycle,8.);
 float loose=step(.62,a.x)*(1.-jet.w);
 // Grains leave a jet over a short interval, which draws it out into a filament
 age-=g0.x*mix(.22,.5,loose);
 float side=j0.x<.5?-1.:1.;
 bool bow=j0.y<.3,pour=j0.y>.8;
 float s=bow?j0.z*2.2:j0.z*30.;
 s=clamp(s+(g0.y-.5)*mix(.55,3.2,loose),0.,30.);
 float past=max(age,0.);
 Contact c=touch(s,past,side);
 vec3 spread=(vec3(g0.z,g1.xy)-.5)*mix(1.3,3.,loose);
 vec3 at,vel;
 float power=c.power;
 if(pour){
  // Sand carried up on the back, sliding off the flanks after it breaks out
  float th=mix(.75,1.65,j1.x)+(g1.z-.5)*.35;
  float lift=c.h-dune(c.pos);
  power=smoothstep(.04,.4,-c.slope)*smoothstep(-.35,.25,lift/c.r)*(1.-smoothstep(1.1,1.75,lift/c.r));
  at=vec3(side*sin(th)*(c.r+.05),c.h+cos(th)*(c.r+.05),0.);
  vel=vec3(side*(.5+1.3*j1.y),.3+.5*j1.z,3.6+1.2*j2.x)+spread*.3;
 }else{
  float around=bow?sqrt(g1.z*.96+.04):1.;
  float x=side*c.x*around;
  at=vec3(x,dune(c.pos+c.rot[0]*x)-.04,(bow?.35+(1.-around)*1.6:0.));
  float push=j1.x*j1.x,over=max(c.d/c.r,0.);
  vel=vec3(side*((1.1+3.6*j1.y)*(bow?around:1.)+2.2*over),2.1+5.6*push*(.45+.55*power)+1.2*j1.z,.4+2.6*j2.x);
  if(bow){power=min(1.,power*2.2);vel.z+=4.6;vel.y+=.9;}
  // Outer grains of a jet are slower than its core
  vel=vel*(1.-.42*g1.x*g1.x)+spread*vec3(.8,.65,.8);
 }
 at.xz=c.pos+c.rot*at.xz;
 if(!pour)at.y=dune(at.xz)-.035;
 vel.x+=side*3.4*c.strike;
 vel.y+=2.3*c.strike;
 vel.xz=c.rot*vel.xz;
 vel*=clamp(.82+c.speed*.03,.82,1.34);
 power*=smoothstep(.0,5.,c.speed);
 float drag=mix(.55,.16,jet.w)+a.y*.35;
 vec3 q=at+fly(vel,drag,9.81,past);
 vec3 p=q;
 vec3 now=flyV(vel,drag,9.81,past)-vec3(velocity.x,0.,velocity.y);
 float above=q.y-dune(q.xz);
 float show=smoothstep(a.z*.92,a.z*.92+.1,power)*step(0.,age)*smoothstep(-.16,-.02,above);
 show*=1.-smoothstep(life*.86-.5,life-.5,age);

 float diameter=mix(.011+.021*a.w*a.w,.035+.1*a.w*a.w*a.w,jet.w);
 vec4 view=viewMatrix*vec4(p,1.);
 float unit=-view.z*2./(projectionMatrix[1][1]*res.y); // world size of one pixel here
 float width=max(diameter,unit*1.1);
 show*=min(1.,pow(diameter/width,1.3)*1.35);
 // Motion blur: stretch along the velocity seen by the camera
 vec2 dir=(viewMatrix*vec4(now,0.)).xy;
 float speed=length(dir);
 dir=speed>.001?dir/speed:vec2(1,0);
 float len=width+speed*mix(.017,.006,jet.w);
 show*=mix(pow(width/len,.45),1.,jet.w);
 view.xy+=(dir*position.x*len+vec2(-dir.y,dir.x)*position.y*width)*1.;
 gl_Position=show<.004||view.z>-.3?vec4(2,2,2,1):projectionMatrix*view;

 vec3 toward=normalize(p-cameraPosition);
 float glow=pow(max(dot(toward,sun),0.),5.),lit=sunlit(p);
 vec3 base=mix(vec3(.55,.42,.31),vec3(.96,.827,.623),a.y*.55+.45*lit);
 base=mix(base*.42,base,lit)+vec3(.34,.24,.12)*glow*lit;
 tint=haze(mix(base,base*.9,jet.w),p);
 info=vec4(show,jet.w,a.x*40.,len/width);
 uvq=position.xy*2.;
}`
const grainFragment=`
varying vec2 uvq;varying vec3 tint;varying vec4 info;
void main(){
 vec2 q=uvq;
 q.x=max(0.,abs(q.x)*info.w-(info.w-1.)); // capsule
 float ang=atan(uvq.y,uvq.x);
 float edge=1.-info.y*(.16+.13*sin(ang*3.+info.z)+.08*sin(ang*7.+info.z*2.3));
 float d=length(q)/edge;
 float alpha=info.x*(1.-smoothstep(mix(.25,.72,info.y),1.,d));
 if(alpha<.003)discard;
 vec3 c=tint*(1.+info.y*(.2*uvq.y-.22*d+.12*sin(uvq.x*6.+info.z)));
 gl_FragColor=vec4(c,alpha*.95);
}`

const dustVertex=shared+emit+`
attribute vec4 a;
attribute vec4 jet; // id, cycles per loop, phase, kind (0 heavy discharge, 1 billow)
varying vec2 uvq;
varying vec3 centre,right,up;
varying vec4 info; // opacity, radius, life fraction, kind
varying float lit;
void main(){
 float turn=clock/${LOOP}.*jet.y+jet.z,life=${LOOP}./jet.y;
 float cycle=mod(floor(turn),jet.y),t=fract(turn),age=t*life;
 vec3 j0=rnd(jet.x,cycle,11.),j1=rnd(jet.x,cycle,12.),j2=rnd(jet.x,cycle,13.);
 float side=j0.x<.5?-1.:1.;
 bool bow=j0.y<.3;
 float s=bow?j0.z*2.2:j0.z*30.;
 Contact c=touch(s,age,side);
 float power=bow?min(1.,c.power*2.2):c.power;
 float around=bow?sqrt(j1.z):1.;
 float x=side*c.x*around;
 vec3 at=vec3(x,dune(c.pos+c.rot[0]*x),(bow?.5+(1.-around)*1.4:0.));
 at.xz=c.pos+c.rot*at.xz;
 at.y=dune(at.xz);
 vec3 q;float size,alpha;
 if(jet.w<.5){
  vec3 vel=vec3(side*(1.1+2.7*j1.x),1.7+4.1*j1.y*j1.y+power,.6+2.2*j2.x+(bow?4.8:0.));
  vel.x+=side*3.2*c.strike;
  vel.y+=1.9*c.strike;
  vel.xz=c.rot*vel.xz;
  q=at+fly(vel,.9,8.2,age);
  size=.3+a.x*.3+1.15*sqrt(t);
  alpha=.62*smoothstep(0.,.07,t)*pow(1.-t,1.25);
 }else{
  float low=step(a.y,.45);
  vec3 vel=vec3(side*(1.3+2.1*j1.x),mix(2.6+1.9*j1.y,.75,low),1.+2.2*j2.x);
  vel.x+=side*3.2*c.strike;
  vel.y+=1.9*c.strike;
  vel.xz=c.rot*vel.xz;
  q=at+fly(vel,1.15,.28,age);
  // Wind and slow large-scale eddies
  q.x+=.32*age+.28*age*sin(age*.9+j2.y*6.283);
  q.y+=.16*age*sin(age*.7+j2.z*6.283);
  size=.65+a.x*.5+(1.5+1.3*a.z)*sqrt(t);
  q.y=max(q.y,dune(q.xz)+size*.18);
  alpha=.36*smoothstep(0.,.1,t)*pow(1.-t,1.5);
 }
 size*=1.+.56*c.strike;
 alpha*=1.+.46*c.strike;
 alpha*=smoothstep(a.w*.8,a.w*.8+.25,power);
 centre=q;alpha*=smoothstep(.0,5.,c.speed);
 vec4 view=viewMatrix*vec4(centre,1.);
 alpha*=smoothstep(2.,6.,-view.z);
 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
 up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
 uvq=position.xy*2.;
 view.xy+=uvq*size;
 info=vec4(alpha,size,t,jet.w);
 lit=sunlit(centre);
 gl_Position=alpha<.003?vec4(2,2,2,1):projectionMatrix*view;
}`
const dustFragment=shared+`
uniform highp sampler3D cloud;
varying vec2 uvq;
varying vec3 centre,right,up;
varying vec4 info;
varying float lit;
void main(){
 float rr=dot(uvq,uvq);
 if(rr>1.)discard;
 vec3 eye=normalize(cameraPosition-centre);
 float bulge=sqrt(1.-rr);
 vec3 flat_=centre+(right*uvq.x+up*uvq.y)*info.y;
 vec3 p=flat_+eye*bulge*info.y*.55;
 // Fade where the puff meets the dunes and the hide instead of showing a cut line.
 // Reject hidden pixels first: the noise below costs far more than these fades.
 float rim=smoothstep(0.,.22,1.-rr);
 if(info.x*rim<.0029)discard;
 float gap=flat_.y-dune(flat_.xz);
 float soft=smoothstep(-.08,mix(.3,.95,info.w),gap);
 if(info.x*rim*soft<.0029)discard;
 float s=length(flat_.xz);
 if(s<34.){
  float skin=length(flat_-spine(s,0.).xyz)-radius(s);
  soft*=mix(1.,smoothstep(-.35,.7,skin),smoothstep(-1.6,.5,s)*(1.-smoothstep(30.,34.,s)));
  if(info.x*rim*soft<.0029)discard;
 }
 // Noise lives in the sand frame, shared by neighbours, so puffs merge into one cloud.
 vec3 m=p+vec3(origin.x,0.,origin.y);
 m.y-=info.z*mix(.9,1.6,info.w);
 vec3 warp=vec3(texture(cloud,m*.05).r,texture(cloud,m.zxy*.05+.37).r,0.)-.5;
 vec3 w=m+warp.xyy*vec3(2.2,1.6,0.);
 float big=texture(cloud,w*.1).r;
 float mid=texture(cloud,w*.35+.21).r;
 float cut=.16+.5*info.z;
 // Even the densest fine noise could not make this pixel visible.
 if((1.-rr)*.95+(big*.42+mid*.38-.299)*2.5<cut)discard;
 float fine=texture(cloud,w*mix(2.1,1.2,info.w)+.63).r;
 float n=big*.42+mid*.38+fine*.2;
 float body_=(1.-rr)*.95+(n-.5)*2.5;
 float dens=smoothstep(cut,cut+mix(.55,.8,info.w),body_)*rim;
 float alpha=info.x*dens*soft;
 if(alpha<.003)discard;
 // One step towards the sun estimates how much dust shades this point
 float ahead=texture(cloud,(w+sun*1.1)*.1).r*.5+texture(cloud,(w+sun*.4)*.35+.21).r*.5;
 float open=clamp(.5+(big*.5+mid*.5-ahead)*2.6,0.,1.);
 vec3 normal=normalize((right*uvq.x+up*uvq.y)+eye*bulge*.8);
 float wrap=.5+.5*dot(normal,sun);
 float light=mix(.6,1.,lit)*(.24+.42*wrap+.46*open)*mix(.75,1.,lit);
 float ahead_=max(dot(-eye,sun),0.);
 vec3 c=mix(vec3(.392,.317,.245),vec3(.953,.816,.628),clamp(light,0.,1.));
 c+=vec3(.36,.25,.13)*pow(ahead_,4.)*lit*(1.-dens*.65); // thin edges glow when backlit
 c*=mix(.9+.2*fine,1.,info.w);
 gl_FragColor=vec4(haze(c,p),alpha);
}`

function random(seed){
 return()=>{
  seed=seed+0x6D2B79F5|0
  let t=Math.imul(seed^seed>>>15,1|seed)
  t=t+Math.imul(t^t>>>7,61|t)^t
  return((t^t>>>14)>>>0)/4294967296
 }
}

// Tileable value-noise fbm
const lerp=(a,b,t)=>a+(b-a)*t
function cloudTexture(rand){
 const S=48,out=new Float32Array(S**3)
 for(const[cells,gain]of[[6,.55],[12,.29],[24,.16]]){
  const grid=Float32Array.from({length:cells**3},rand),axis=[]
  for(let i=0;i<S;i++){
   const q=i*cells/S,k=Math.floor(q),f=q-k
   axis.push([k,(k+1)%cells,f*f*(3-2*f)])
  }
  let o=0
  for(const[z0,z1,fz]of axis)for(const[y0,y1,fy]of axis){
   const a=(z0*cells+y0)*cells,b=(z0*cells+y1)*cells,c=(z1*cells+y0)*cells,d=(z1*cells+y1)*cells
   for(const[x0,x1,fx]of axis){
    out[o++]+=gain*lerp(lerp(lerp(grid[a+x0],grid[a+x1],fx),lerp(grid[b+x0],grid[b+x1],fx),fy),
     lerp(lerp(grid[c+x0],grid[c+x1],fx),lerp(grid[d+x0],grid[d+x1],fx),fy),fz)
   }
  }
 }
 // Stretch contrast to roughly fill 0..1
 const t=new T.Data3DTexture(Uint8Array.from(out,v=>Math.max(0,Math.min(255,(.5+(v-.5)*1.7)*255))),S,S,S)
 t.format=T.RedFormat;t.type=T.UnsignedByteType
 t.minFilter=t.magFilter=T.LinearFilter
 t.wrapS=t.wrapT=t.wrapR=T.RepeatWrapping
 t.unpackAlignment=1;t.needsUpdate=true
 return t
}

export function createSplash(scene,field,renderer,mobile=false){
 const rand=random(7919)
 const profile=new Float32Array(N*ROWS*4)
 const body=new T.DataTexture(profile,N,ROWS,T.RGBAFormat,T.FloatType)
 const uniforms={
  origin:{value:new T.Vector2()},velocity:{value:new T.Vector2()},clock:{value:0},rowPhase:{value:0},res:{value:new T.Vector2(1920,1080)},
  sun:{value:new T.Vector3(-.84,.45,-.46).normalize()},
  hookTrail:{value:new T.Vector3()},
  body:{value:body},ground:{value:field},cloud:{value:cloudTexture(rand)}
 }
 const viewport=new T.Vector4()
 if(renderer)renderer.getDrawingBufferSize(uniforms.res.value)

 function layer(count,order,vertexShader,fragmentShader,jetOf){
  const g=new T.InstancedBufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(new Float32Array([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0]),3))
  g.setIndex([0,1,2,0,2,3])
  const jets=new Float32Array(count*4)
  for(let i=0;i<count;i++)jets.set(jetOf(i),i*4)
  g.setAttribute('a',new T.InstancedBufferAttribute(Float32Array.from({length:count*4},rand),4))
  g.setAttribute('jet',new T.InstancedBufferAttribute(jets,4))
  g.instanceCount=count
  const m=new T.Mesh(g,new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,transparent:true,depthWrite:false,side:T.DoubleSide}))
  m.frustumCulled=false;m.renderOrder=order
  // Also right for render targets and pixel-ratio changes
  m.onBeforeRender=r=>{r.getCurrentViewport(viewport);uniforms.res.value.set(viewport.z,viewport.w)}
  scene.add(m)
 }
 const cycles=(lo,hi)=>Math.round(LOOP/(lo+(hi-lo)*rand()))
 const dust=(kind,lo,hi)=>i=>[i+kind*5000,cycles(lo,hi),rand(),kind]
 layer(mobile?180:340,2,dustVertex,dustFragment,dust(1,3.2,5.2))
 layer(mobile?300:560,3,dustVertex,dustFragment,dust(0,1.1,1.8))
 const jets=Array.from({length:760},(_,i)=>[i,cycles(1.7,2.6),rand()])
 layer(mobile?16000:52000,4,grainVertex,grainFragment,i=>[...jets[i%jets.length],i%43===0?1:0])

 let tick=-1,cast=-10,side=0,stop=4
 function update(ride,spine){
  const phase=ride.time/STEP,now=Math.floor(phase),stride=N*4
  if(ride.hook.side){
   cast=ride.time-ride.hook.t
   side=ride.hook.side
   stop=ride.hook.abort?ride.hook.t-ride.hook.abort:4
  }else if(ride.time<STEP||ride.time-cast>14)side=0
  uniforms.hookTrail.value.set(ride.time-cast,side,stop)
  uniforms.clock.value=ride.time%LOOP
  uniforms.origin.value.set(ride.x,ride.z)
  uniforms.velocity.value.set(Math.sin(ride.heading)*ride.speed,Math.cos(ride.heading)*ride.speed)
  uniforms.rowPhase.value=phase-now
  if(now>tick)profile.copyWithin(2*stride,stride)
  profile.set(spine.subarray(4,4+stride))
  // Emission history stores velocity in the slot used for mesh roll.
  for(let i=0;i<stride;i+=4){profile[i]+=ride.x;profile[i+2]+=ride.z;profile[i+3]=ride.speed}
  if(tick<0||now<tick){
   for(let j=1;j<ROWS;j++)profile.copyWithin(j*stride,0,stride)
  }else if(now!==tick)profile.copyWithin(stride,0,stride)
  tick=now
  body.needsUpdate=true
 }
 update.uniforms=uniforms
 return update
}
