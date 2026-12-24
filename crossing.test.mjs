import assert from 'node:assert/strict'
import {PerspectiveCamera} from 'three'
import {Ride} from './ride.mjs'
import {RideCamera,views} from './camera.js'
import {terrain} from './desert.js'
import {fillSpine} from './spine.mjs'

// Cross actual crests repeatedly at full throttle. Exercise jump, dive,
// rebound and turning, including the seam of the repeating sand field.
const ride=new Ride(terrain)
const spine=new Float32Array(112*4)
const lenses=views.map(()=>({rig:new RideCamera(),cam:new PerspectiveCamera()}))
let worstBend=0,minGap=Infinity,largestMove=0,largestRotation=0
for(let frame=0;frame<3600;frame++){
 const t=frame%240
 ride.advance(1/60,{gas:true,left:frame%900<216,right:frame%900>660,
  rise:t>=39&&t<66,dive:t>198})
 fillSpine(ride,spine)
 const pitch=Math.atan(.5*(spine[29]-spine[13]))
 const front=3*Math.sin(pitch)
 const x=ride.x+spine[20]+Math.sin(ride.heading)*front
 const z=ride.z+spine[22]+Math.cos(ride.heading)*front
 minGap=Math.min(minGap,spine[21]+3*Math.cos(pitch)-terrain(x,z))
 for(let j=5;j<160;j+=4){
  const bend=Math.abs(spine[j-4]+spine[j+4]-2*spine[j])*4
  worstBend=Math.max(bend,worstBend)
 }
 lenses.forEach(({rig,cam},mode)=>{
  const y=cam.position.y,q=cam.quaternion.clone()
  rig.update(cam,ride,spine,mode,0,1,1/60)
  assert.ok(cam.position.y>terrain(ride.x+cam.position.x,ride.z+cam.position.z))
  if(frame){
   largestMove=Math.max(largestMove,Math.abs(y-cam.position.y))
   largestRotation=Math.max(largestRotation,cam.quaternion.angleTo(q))
  }
 })
}
assert.ok(minGap>.2,'saddle buried')
assert.ok(worstBend<.32,'bend radius too small for hide')
assert.ok(largestMove<.6&&largestRotation<.075,'camera discontinuity')

// A bank drops the inside foot towards the dune. Dive at peak roll, then
// brake through the next turn and check for folds in the neck as it unwinds.
ride.reset()
for(let frame=0;frame<1152;frame++){
 const t=frame%288,side=frame%576<288?1:-1
 ride.advance(1/60,{gas:true,hook:t===32?side:0,
  dive:side>0&&t>142&&t<230,brake:side<0&&t>133&&t<202})
 fillSpine(ride,spine)
 for(let i=8;i<112;i+=4){
  const a=Math.atan2(spine[i]-spine[i-4],spine[i+2]-spine[i-2])
  const b=Math.atan2(spine[i+4]-spine[i],spine[i+6]-spine[i+2])
  assert.ok(Math.cos(a-b)>Math.cos(.5/4.2),'neck folds back on itself')
 }
 const h=Math.atan2(spine[16]-spine[24],spine[18]-spine[26])
 const pitch=Math.atan(.5*(spine[29]-spine[13]))
 const bank=spine[23],foot=.35*Math.sign(bank)
 const up=3*Math.cos(bank)-foot*Math.sin(bank)
 const across=3*Math.sin(bank)+foot*Math.cos(bank)
 const x=ride.x+spine[20]+across*Math.cos(h)+up*Math.sin(pitch)*Math.sin(h)
 const z=ride.z+spine[22]-across*Math.sin(h)+up*Math.sin(pitch)*Math.cos(h)
 assert.ok(spine[21]+up*Math.cos(pitch)>terrain(x,z),'inside foot buried')
}
console.log('Dune crossing passed', {minGap,worstBend,largestMove,largestRotation})
