import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {Ride} from './ride.mjs'
import {riderRig} from './rider-rig.js'

const rig=riderRig(75380)
const close=(actual,target)=>assert(Math.abs(actual-target)<1e-6,actual+' vs '+target)
for(const fps of [24,60,120])for(const side of [-1,1])for(const speed of [0,5,11.5,19]){
 const r=new Ride(()=>0)
 r.speed=speed
 const at=(index,x,y,z)=>new Vector3(x,y,z).applyMatrix4(rig.bones[rig.ids[index]])
 let prev=0,raised=false,leaned=false
 for(let frame=0;frame<4*fps;frame++){
  r.advance(1/fps,{hook:frame===0?side:frame===fps?-side:0})
  assert(side*(r.heading-prev)>=-1e-7)
  assert(Math.abs(r.heading-prev)*fps<1.13)
  prev=r.heading
  if(frame<.8*fps)close(r.heading,0)
  const hook=r.hook
  if(!hook.weight)continue
  rig.update(hook,r.bank)
  for(const m of rig.bones)assert(m.elements.every(Number.isFinite))
  for(const i of [-1,1]){
   const offset=i<0?0:19450
   // The animated cable must meet the fixed swivel and the moving grip.
   const swivel=[i*1.06,.18+.041*i,1.6-.19*i]
   close(at(offset+23336,...swivel).distanceTo(at(offset+22664,...swivel)),0)
   const grip=[i*.43,1.132+.069*i,.301-.031*i]
   const hand=at(offset+17160,...grip)
   close(hand.distanceTo(at(offset+23208,...grip)),0)
   if(-side===i&&hand.y>1.54)raised=true
  }
  const head=at(46612,0,1.35,-.16)
  const across=.9*head.x*Math.cos(r.bank)+(3.05+.9*head.y)*Math.sin(r.bank)
  if(head.x*side>.45&&across*side>3)leaned=true
 }
 assert(raised&&leaned)
 close(r.heading*180/Math.PI,side*(speed<=5?60:speed===19?90:75))
 assert.equal(r.hook.side,0)
 close(r.hook.focus,0)
 close(r.hook.weight,0)
}
// The lip, saddle and hooks bank first. Test the geometry inputs themselves
// so a rider pose or a rolling camera cannot stand in for the worm's motion.
for(const side of [-1,1])for(const speed of [0,19]){
 const r=new Ride(()=>0),point=new Float32Array(4)
 r.speed=speed
 r.advance(.7,{hook:side})
 close(r.bank,0)
 r.advance(1.3,{})
 r.sample(0,point,0)
 assert(point[3]*side>.73&&point[3]*side<.87)
 assert((point[0]*Math.cos(r.heading)-point[2]*Math.sin(r.heading))*side>1.5)
 close(r.bankAt(2.15),point[3])
 assert(r.bankAt(25)*side<.1)
 r.advance(1.74,{})
 assert(Math.abs(r.bank)<.02&&r.bankAt(21)*side>.3)
 r.advance(3,{})
 for(let s=0;s<40;s+=.5)close(r.bankAt(s),0)
}
const r=new Ride(()=>0)
r.speed=19
r.advance(1.48,{hook:1})
r.advance(2,{brake:true})
assert.equal(r.hook.side,0)
assert(r.heading>0&&r.heading<Math.PI/2)
r.advance(.73,{hook:-1})
r.reset()
close(r.bankAt(15),0)
close(r.bank,0)
assert.equal(r.hook.side,0)
assert.equal(r.heading,0)
console.log('Hook turns passed')
