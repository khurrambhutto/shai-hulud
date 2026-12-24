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
console.log('Dune crossing passed', {minGap,worstBend,largestMove,largestRotation})
