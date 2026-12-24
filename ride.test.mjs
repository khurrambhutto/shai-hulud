import assert from 'node:assert/strict'
import {Ride,maxSpeed} from './ride.mjs'
const r=new Ride(()=>0)
const run=(seconds,keys)=>{for(let i=0;i<Math.round(seconds*60);i++)r.advance(1/60,keys)}
run(1,{})
assert.equal(r.distance,0)
run(3,{gas:true})
assert.equal(r.speed,maxSpeed)
const z=r.z
run(1,{right:true})
assert.ok(r.heading<0&&r.x<0&&r.z>z)
assert.ok(r.bank<-.2&&r.bank>-.24)
const sample=new Float32Array(4)
r.sample(maxSpeed,sample,0)
assert.ok(Math.hypot(sample[0]+r.x,sample[2]+r.z-z)<.01)
run(60,{left:true})
assert.ok(r.bank>.2&&r.bank<.24)
assert.ok(r.distance>1100)
for(let i=0;i<=55;i++){
 r.sample(i,sample,0)
 assert.ok(sample.every(Number.isFinite))
 assert.ok(Math.hypot(sample[0],sample[2])<=i+.01)
}
run(2,{brake:true})
assert.equal(r.speed,0)
const stop=r.distance
run(1,{dive:true});r.sample(0,sample,0);assert.ok(sample[1]<-1)
run(2,{rise:true});r.sample(0,sample,0);assert.ok(sample[1]>3)
assert.equal(r.distance,stop)
r.reset()
assert.equal(r.heading,0)
assert.equal(r.distance,0)

// A tap launches a complete arc, keeps its speed and settles after landing.
const jumpArc=(terrain,frame=1/60,setup=()=>{})=>{
 const q=new Ride(terrain)
 const go=(t,keys)=>{for(let i=0;i<Math.round(t/frame);i++)q.advance(frame,keys)}
 go(3,{gas:true});setup(q,go)
 q.advance(frame,{rise:true})
 let peak=0,impact=0
 for(let t=0;t<4;t+=frame){q.advance(frame,{});peak=Math.max(peak,q.height);impact=Math.max(impact,q.impact)}
 return {q,peak,impact}
}
const flat=jumpArc(()=>0)
assert.ok(flat.peak>3&&flat.peak<6)
assert.ok(flat.impact>.3&&flat.impact<=1)
assert.equal(flat.q.landings,1)
assert.equal(flat.q.speed,maxSpeed)
assert.ok(Math.abs(flat.q.height)<.05&&!flat.q.airborne&&flat.q.impact<.05)
assert.ok(Math.abs(jumpArc(()=>0,1/144).peak-flat.peak)<.25)
// A charged jump beats a plain one, and releasing a dive rebounds above the sand.
for(const delay of [0,1/60,.1,.2]){
 const charged=jumpArc(()=>0,1/60,(q,go)=>{go(1,{dive:true});go(delay,{})})
 assert.ok(charged.peak>flat.peak+.3)
 assert.equal(charged.q.landings,1)
}
{
 const q=new Ride(()=>0)
 for(let i=0;i<180;i++)q.advance(1/60,{gas:true})
 for(let i=0;i<60;i++)q.advance(1/60,{dive:true})
 assert.ok(q.lift<-.8)
 let peak=-9
 for(let i=0;i<180;i++){q.advance(1/60,{});peak=Math.max(peak,q.height)}
 assert.ok(peak>.5&&Math.abs(q.height)<.05)
}
// Steep, sharp dunes: finite, continuous, no folded body, and a clear saddle.
{
 const ridge=(x,z)=>5*(1-Math.abs(Math.sin(z*.09+x*.02)))
 const q=new Ride(ridge),row=new Float32Array(4)
 let previous=null,fold=0
 for(let i=0;i<3600;i++){
  const t=i%240
  q.advance(1/60,{gas:true,rise:t<3||t>=120&&t<150,dive:t>=60&&t<95,left:i%700<200})
  const y=[]
  for(let s=0;s<=20;s+=.5){q.sample(s,row,0);assert.ok(row.every(Number.isFinite));y.push(row[1])}
  q.sample(2.15,row,0)
  assert.ok(row[1]+2.8>ridge(q.x+row[0],q.z+row[2]))
  if(previous!==null)assert.ok(Math.abs(y[0]-previous)<.6)
  previous=y[0]
  for(let j=2;j<y.length-2;j++){
   const slope=y[j+1]-y[j-1]
   fold=Math.max(fold,Math.abs(y[j-2]-2*y[j]+y[j+2])/(1+slope*slope)**1.5)
  }
 }
 assert.ok(fold<.9,'body folded: '+fold)
}
