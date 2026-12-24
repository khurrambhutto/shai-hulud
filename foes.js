import * as T from 'three'
import {terrain} from './desert.js'
import {warn,blastRadius,band} from './enemies.mjs'
import {createHarvester} from './harvester.js'
import {createThopter} from './thopter.js'
import {createRival} from './rival.js'
import {createRocket,createRing,createShadow,createBurst} from './models.js'

// The shader raises the ground beyond 78 m into a hazy horizon. Repeat that
// here so a distant foe stays on the sand it is drawn with.
const fract=x=>x-Math.floor(x)
function hash(x,y){
 let a=fract(x*.1031),b=fract(y*.1031),c=a
 const d=a*(b+33.33)+b*(c+33.33)+c*(a+33.33)
 a+=d;b+=d;c+=d
 return fract((a+b)*c)
}
function noise(x,y){
 const i=Math.floor(x),j=Math.floor(y)
 let u=x-i,v=y-j
 u*=u*(3-2*u);v*=v*(3-2*v)
 return (hash(i,j)*(1-u)+hash(i+1,j)*u)*(1-v)+(hash(i,j+1)*(1-u)+hash(i+1,j+1)*u)*v
}
export function swell(x,z,ride){
 const far=T.MathUtils.smoothstep(Math.hypot(x-ride.x,z-ride.z),78,179)
 return far&&far*(4+7*noise(x*.017,z*.017)+3*noise(x*.042,z*.042))
}

// A foe standing ahead of a worm at the start, to try a model with.
const still=foe=>({kind:'harvester',x:0,y:3,z:30,heading:1,pitch:0,roll:0,age:1,wrecked:0,...foe})

// A stage draws one level. It gets {scene,kit,burst} and returns
//  reset(), which hides everything
//  update(encounter,ride,dt), which places the models relative to the worm
//  sample, an encounter that shows every model at once, for warm()
//  prepare(), optional, which builds slow geometry
//  event({type,x,y,z}), optional, for each thing the mission emits
// Build every model up front so its shaders compile while loading.
function spiceStage({scene,kit,burst}){
 // Two under way, two wrecks and room for a replacement.
 const slots=Array.from({length:5},()=>{
  const body=createHarvester(kit) // It casts a shadow of its own
  scene.add(body.object)
  return {body,foe:null}
 })
 const reset=()=>{for(const s of slots){s.foe=null;s.body.object.visible=false}}
 const dust={rise:1.2,score:1.15}
 const sample={foes:slots.map((_,i)=>still({x:i*12-24,speed:1,buried:0}))}
 return {reset,sample,event({type,x,z}){
  if(dust[type])burst(x,z,dust[type])
 },update(encounter,ride,dt){
  for(const s of slots)if(s.foe&&!encounter.foes.includes(s.foe)){
   s.foe=null;s.body.object.visible=false
  }
  for(const foe of encounter.foes){
   const s=slots.find(s=>s.foe===foe)||slots.find(s=>!s.foe)
   if(!s)continue
   s.foe=foe
   s.body.object.visible=true
   const x=foe.x-ride.x,z=foe.z-ride.z,far=swell(foe.x,foe.z,ride)
   s.body.update({
    x,y:foe.y+far-6.5*foe.buried,z,heading:foe.heading,pitch:foe.pitch,roll:foe.roll,
    time:foe.age,speed:foe.speed,wrecked:foe.wrecked
   },dt)
  }
 }}
}
// Models for one kind of foe, each kept in its slot while the foe lasts.
function pool(scene,count,make){
 const slots=Array.from({length:count},()=>{
  const parts=make()
  for(const part of Object.values(parts))scene.add(part.object)
  return {parts,foe:null}
 })
 const hide=s=>{
  s.foe=null
  for(const part of Object.values(s.parts))part.object.visible=false
 }
 return {reset(){slots.forEach(hide)},update(foes,draw){
  for(const s of slots)if(s.foe&&!foes.includes(s.foe))hide(s)
  for(const foe of foes){
   const s=slots.find(s=>s.foe===foe)||slots.find(s=>!s.foe)
   if(!s)continue
   s.foe=foe;draw(s.parts,foe)
  }
 }}
}
function huntedStage({scene,kit,burst}){
 // The craft in the air and the last wreck.
 const crafts=pool(scene,2,()=>({body:createThopter(kit),shadow:createShadow(kit,{width:11,length:9})}))
 // Up to two strikes at once. Each has a danger ring, a ring closing in on
 // the blast as a countdown, and the rocket.
 const strikes=pool(scene,2,()=>({
  ring:createRing(kit,{color:[1,.3,.08]}),count:createRing(kit,{color:[1,.78,.45]}),rocket:createRocket(kit)
 }))
 const reset=()=>{crafts.reset();strikes.reset()}
 const dust={blast:1.2,crash:1.25}
 const strike={kind:'strike',state:'aiming',t:1,warning:2,left:1,fuse:2,alpha:1,rocket:{x:0,y:8,z:30,dx:0,dy:-1,dz:1,time:.3}}
 const sample={foes:[-9,9].flatMap(x=>[still({kind:'thopter',x,y:9,flap:1}),still({...strike,x})])}
 return {reset,sample,event({type,x,z}){
  if(dust[type])burst(x,z,dust[type])
 },update(encounter,ride,dt){
  crafts.update(encounter.foes.filter(foe=>foe.kind==='thopter'),({body,shadow},foe)=>{
   const x=foe.x-ride.x,z=foe.z-ride.z,height=foe.y-terrain(foe.x,foe.z)
   body.object.visible=shadow.object.visible=true
   body.update({
    x,y:foe.y,z,heading:foe.heading,pitch:foe.pitch,roll:foe.roll,time:foe.age,flap:foe.flap,wrecked:foe.wrecked
   },dt)
   // Darker as it comes low, which helps to judge the jump.
   shadow.update({x,z,heading:foe.heading,alpha:.6*(1-T.MathUtils.smoothstep(height,2,16))},dt)
  })
  strikes.update(encounter.foes.filter(foe=>foe.kind==='strike'),({ring,count,rocket},foe)=>{
   const x=foe.x-ride.x,z=foe.z-ride.z,aiming=foe.state==='aiming'
   ring.object.visible=true
   ring.update({x,z,radius:blastRadius,width:1.7,progress:aiming?foe.t/foe.warning:1,alpha:.95*foe.alpha},dt)
   count.object.visible=foe.state!=='fading'
   count.update({x,z,radius:Math.max(.4,blastRadius*foe.left/foe.fuse),width:1.1,progress:1,alpha:.85*foe.alpha},dt)
   rocket.object.visible=!!foe.rocket
   if(foe.rocket){
    const {x:rx,y,z:rz,dx,dy,dz,time}=foe.rocket
    rocket.update({x:rx-ride.x,y,z:rz-ride.z,dx,dy,dz,time},dt)
   }
  })
 }}
}
function rivalStage({scene,kit,burst}){
 // It draws its own shadow and the sand it pushes aside.
 const body=createRival(kit),spine=new Float32Array(160)
 // The shockwave is a crest of dust with a bright leading edge.
 const waves=pool(scene,1,()=>({front:createRing(kit,{color:[1,.5,.16]}),dust:createRing(kit,{color:[.96,.8,.56]})}))
 scene.add(body.object)
 const reset=()=>{body.object.visible=false;waves.reset()}
 const dust={rear:1.6,turn:1.1,slam:1.5,score:.7,throe:1.1,fall:1.8}
 const line=Float64Array.from({length:160},(_,i)=>[i/4-20,3,30,0][i%4])
 const sample={rival:{visible:true,spine:line,age:1,hit:0},foes:[{kind:'shock',x:0,z:30,radius:10,alpha:1}]}
 return {reset,sample,prepare:body.prepare,event({type,x,z}){
  // Sand only. There is nothing on a worm to break off.
  if(dust[type])burst(x,z,dust[type],false)
 },update({rival,foes},ride,dt){
  if(rival.visible){
   for(let i=0;i<spine.length;i+=4){
    const x=rival.spine[i],z=rival.spine[i+2]
    spine[i]=x-ride.x;spine[i+1]=rival.spine[i+1]+swell(x,z,ride);spine[i+2]=z-ride.z;spine[i+3]=rival.spine[i+3]
   }
   body.update({spine,time:rival.age,alpha:1,bandFrom:band.from,bandTo:band.to,hit:rival.hit})
  }else body.object.visible=false
  waves.update(foes.filter(foe=>foe.kind==='shock'),({front,dust},foe)=>{
   const x=foe.x-ride.x,z=foe.z-ride.z
   front.object.visible=dust.object.visible=true
   front.update({x,z,radius:foe.radius,width:2.6,progress:1,alpha:.95*foe.alpha},dt)
   dust.update({x,z,radius:Math.max(0,foe.radius-3),width:5,progress:1,alpha:.55*foe.alpha},dt)
  })
 }}
}
// One entry per level, by level id.
const stages={spice:spiceStage,hunted:huntedStage,rival:rivalStage}

export function createFoes(scene,kit){
 const bursts=Array.from({length:6},()=>createBurst(kit))
 for(const b of bursts)scene.add(b.object)
 let next=0
 const burst=(x,z,scale,wreckage)=>bursts[next++%bursts.length].fire(x,terrain(x,z),z,scale,wreckage)
 const built=Object.fromEntries(Object.entries(stages).map(([id,build])=>[id,build({scene,kit,burst})]))
 function reset(){
  for(const stage of Object.values(built))stage.reset()
  for(const b of bursts)b.object.visible=false
 }
 reset()
 return {reset,
  // Slow geometry, built while loading and once the shaders are compiling.
  prepare(){for(const stage of Object.values(built))stage.prepare?.()},
  // Draw everything once behind the loading screen. Drivers put off work until
  // the first real draw, which would stall the game when a level starts.
  warm(ride,draw){
   for(const stage of Object.values(built))stage.update(stage.sample,ride,.1)
   for(const b of bursts){b.fire(0,3,30,1);b.update({ox:0,oz:0,time:0},.2)}
   draw();reset()
  },
  event(mission,event){built[mission.level.id].event?.(event)},
  // Draws the mission and returns the targets for the HUD, relative to the worm.
  update(mission,ride,dt){
   for(const b of bursts)if(b.object.visible)b.update({ox:ride.x,oz:ride.z,time:ride.time},dt)
   if(!mission)return []
   built[mission.level.id].update(mission.encounter,ride,dt)
   return mission.encounter.foes.filter(foe=>foe.marked).map(foe=>({
    x:foe.x-ride.x,y:foe.y+foe.top+swell(foe.x,foe.z,ride),z:foe.z-ride.z,
    left:foe.left<warn?Math.ceil(foe.left):0,name:foe.label,danger:foe.danger
   }))
  }
 }
}
