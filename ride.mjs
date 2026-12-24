import {HookTurn} from './hook.js'
// The head lays down a path at fixed distance intervals, independent of frame rate.
// Body segments follow that path, even while braking or riding in circles.
const step=.25, capacity=1024
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)}
const mix=(a,b,t)=>a+(b-a)*t
const damp=(a,b,k,dt)=>mix(a,b,1-Math.exp(-k*dt))
export const maxSpeed=19
const gravity=15, perch=3.35, depth=-2.1
// Smoothed contact footprint. The exponential mean favours high ground, so a
// knife-edge crest becomes a round shoulder and never swallows the rider.
const foot=[[0,0,2]]
for(let i=0;i<6;i++)foot.push([1.6*Math.cos(i*Math.PI/3),1.6*Math.sin(i*Math.PI/3),1.2])
for(let i=0;i<10;i++)foot.push([3.6*Math.cos(i*Math.PI/5),3.6*Math.sin(i*Math.PI/5),.7])
const stiffness=[[.5,.17],[1,.12],[1.6,.07]]
const weight=foot.reduce((a,p)=>a+p[2],0)
export class Ride {
 constructor(terrain){
  this.terrain=terrain
  this.path=new Float64Array(capacity*3)
  this.wake=new Float64Array(capacity)
  this.twist=new Float64Array(capacity)
  this.reset()
 }
 reset(){
  this.hook=new HookTurn()
  this.x=this.z=this.heading=this.steer=this.time=this.distance=this.speed=this.lift=this.phase=0
  this.motion=0
  // height and climb are the head's offset from the sand and its rate.
  this.height=this.climb=this.vy=this.air=this.impact=this.landings=0
  this.launches=this.dives=0
  this.airborne=false
  this.travel=this.rest=this.shock=this.fall=this.push=this.thrust=this.queued=this.plunge=this.charge=0
  this.flying=this.wasRise=this.wasDive=false
  this.boostLeft=this.boost=0
  this.wake.fill(0)
  this.twist.fill(0)
  this.bank=0
  for(let i=1-capacity;i<=0;i++)this.mark(i,0,i*step)
  this.ground=this.floor(0,0);this.groundRate=0
 }
 floor(x,z){
  const origin=this.terrain(x,z)
  let sum=0
  for(const [a,b,w] of foot)sum+=w*Math.exp(.7*(this.terrain(x+a,z+b)-origin))
  return origin+Math.log(sum/weight)/.7
 }
 mark(i,x,z){
  const k=(i&(capacity-1))*3
  this.path[k]=x;this.path[k+1]=z
  this.path[k+2]=this.floor(x,z)
 }
 // Queue a jump. Held keys do this through advance(); call it from keydown
 // as well if a tap can begin and end between two frames.
 jump(){this.queued=.24}
 // Push off over a short interval, giving the body a curve instead of a kink.
 launch(speed){
  this.launches++
  this.push=mix(.3,.17,this.speed/maxSpeed)
  this.thrust=Math.max(0,speed-this.climb)/this.push
  this.flying=true;this.airborne=true;this.fall=0;this.queued=0
 }
 vertical(h,keys){
  const pace=this.speed/maxSpeed
  if(keys.rise&&!this.wasRise)this.jump()
  if(keys.dive&&!this.wasDive){this.plunge=.34;this.dives++}
  this.plunge=Math.max(0,this.plunge-h)
  const diving=!!keys.dive||this.plunge>0
  const perched=!!keys.rise&&!diving
  // A dive stores energy, released as a rebound or added to the next jump.
  this.boostLeft=Math.max(0,this.boostLeft-h)
  if(diving){
   this.boostLeft=0
   this.charge=clamp(-this.height/2,0,1)
  }
  else if(this.charge>0){
   if(!this.flying&&!this.queued&&!keys.rise){
    this.boostLeft=.23
    this.boost=this.charge
    this.launch(this.charge*(4.5+3*pace))
   }
   else if(keys.rise)this.jump()
  }
  // Accept the boost just after releasing Dive as well as in the same frame.
  // Replace the initial rebound thrust instead of stacking impulses in midair.
  const rebound=this.boostLeft>0
  if(this.queued>0&&!diving&&(rebound||(!this.flying&&this.height<this.rest+.6))){
   if(rebound){
    this.charge=this.boost
    this.boostLeft=0
   }
   // The slope already adds its own vertical speed on takeoff. Trim very
   // steep ramps so the arc remains controllable.
   this.launch((7+4*pace)*(1+.42*this.charge)-.85*Math.max(0,this.groundRate-1))
  }
  if(!diving)this.charge=0
  this.queued=Math.max(0,this.queued-h)
  if(this.wasRise&&!keys.rise&&this.rest>1&&this.height>1){
   this.flying=true;this.rest=0;this.fall=0
  }
  this.wasRise=!!keys.rise;this.wasDive=!!keys.dive
  this.rest=damp(this.rest,diving?depth:perched?perch:0,7,h)

  const ground=this.floor(this.x,this.z),rate=(ground-this.ground)/h
  const change=rate-this.groundRate
  this.ground=ground;this.groundRate=rate
  const above=this.height-this.rest
  // Fast descents meet the sand over a longer distance, softening the entry.
  let contact=1-smooth(0,1.6+.14*Math.max(0,-this.climb-4),above)
  if(this.flying)contact*=smooth(0,3,-this.climb)
  if(this.push>0)contact=0
  // Free flight is ballistic in world space, even as the dunes rise and fall.
  let pull=gravity
  if(diving)pull+=20
  else{
   pull*=smooth(-2,.4,this.height)
   if(perched&&this.climb>0)pull*=.72
  }
  // Keep long drops off slip faces readable: extra weight high up, and
  // air resistance once falling fast.
  pull+=4*Math.max(0,this.height-4)
  if(this.climb<0)pull*=1-smooth(7,13,-this.climb)
  let force=contact*(-27*above-5.4*this.climb)-(1-contact)*pull
  if(this.push>0){force=this.thrust*Math.min(1,this.push/h);this.push=Math.max(0,this.push-h)}
  if(this.height<-2.2)force+=130*(-2.2-this.height)-22*Math.min(0,this.climb)
  this.climb+=force*h-(1-contact)*change
  this.height+=this.climb*h
  if(this.height<-3){this.height=-3;this.climb=Math.max(0,this.climb)}
  this.vy=this.climb+rate
  if(this.flying){
   if(this.push===0)this.fall=Math.max(this.fall,-this.climb)
   if(this.push===0&&this.climb<0&&this.height<Math.max(.4,this.rest+.2)){
    this.flying=false
    this.shock=Math.max(this.shock,smooth(1.5,15,this.fall))
    if(this.fall>3)this.landings++
   }
  }
  this.airborne=this.flying&&this.height>.4
  this.shock*=Math.exp(-3.4*h)
  this.impact=damp(this.impact,this.shock,24,h)
  this.air=damp(this.air,Number(this.airborne),10,h)
  // Landing compression is not a dive, so keep it out of the state label.
  const lift=this.height>0?this.height/perch:this.height/-depth*(diving?1:.25)
  this.lift=damp(this.lift,clamp(lift,-1,1),14,h)
 }
 advance(dt,keys){
  if(keys.hook&&!keys.brake)this.hook.start(keys.hook,this.speed)
  while(dt>1e-9){
   const h=Math.min(dt,1/90)
   dt-=h
   this.time+=h
   const hook=this.hook
   const active=hook.side
   const yaw=hook.advance(h,keys.brake)
   if(active&&!hook.side)this.steer=0
   const turn=hook.side ? hook.side*hook.lean*hook.weight : Number(!!keys.left)-Number(!!keys.right)
   this.steer=damp(this.steer,turn,6,h)
   if(keys.brake)this.speed=Math.max(0,this.speed-h*mix(13,4,this.air))
   else if(keys.gas)this.speed=Math.min(maxSpeed,this.speed+h*8)
   else if(hook.side&&!hook.abort&&this.speed<10)this.speed=Math.min(10,this.speed+h*10)
   else if(turn&&this.speed<6)this.speed=Math.min(6,this.speed+h*7)
   const ds=h*this.speed
   this.heading+=hook.side ? yaw : this.steer*ds/(13+.31*this.speed)
   this.motion=damp(this.motion,Math.min(1,this.speed/6),3,h)
   this.phase+=ds*.096
   const dx=Math.sin(this.heading),dz=Math.cos(this.heading)
   const i=Math.floor(this.distance/step)+1
   if(i*step<=this.distance+ds){
    const along=i*step-this.distance
    this.mark(i,this.x+along*dx,this.z+along*dz)
   }
   this.distance+=ds;this.x+=dx*ds;this.z+=dz*ds
   const before=this.height
   const previousBank=this.bank
   // Torque builds at the lip after the hook goes up. At the top of a
   // full-speed carve the crown of a 3 m ring moves over 2 m sideways.
   // Ordinary steering gets a smaller speed-dependent bank. Level out
   // during a dive to keep the low foot clear of the sand.
   const torque=hook.side?turn:.26*this.steer*this.speed/maxSpeed
   const load=torque*(1-smooth(.15,1.7,-this.height))
   this.bank=damp(this.bank,load*(.66+.2*this.speed/maxSpeed),11,h)
   if(!load&&Math.abs(this.bank)<.00001)this.bank=0
   this.vertical(h,keys)
   // At speed the body passes through the arc left by the head. When slow,
   // the same motion runs down the body as a ripple instead of standing still.
   const flow=h*(this.speed+13*Math.exp(-this.speed*this.speed/50))
   const j=Math.floor(this.travel/step)+1
   if(j*step<=this.travel+flow){
    const f=(j*step-this.travel)/flow
    this.wake[j&(capacity-1)]=mix(before,this.height,f)
    this.twist[j&(capacity-1)]=mix(previousBank,this.bank,f)
   }
   this.travel+=flow
  }
 }
 // Head offset as it reaches distance s down the body.
 offset(s,history=this.wake,head=this.height){
  if(s<=0)return head
  const u=(this.travel-s)/step,i=Math.floor(u),last=Math.floor(this.travel/step)
  const a=history[i&(capacity-1)]
  if(i<last)return mix(a,history[(i+1)&(capacity-1)],u-i)
  const gap=this.travel/step-last
  return gap>1e-6?mix(a,head,(u-i)/gap):head
 }
 // The first three metres roll together under the saddle and both hooks.
 // The other rings take up the twist in sequence as they cross the curve.
 bankAt(s){
  return this.offset(Math.max(0,s-3)*.86,this.twist,this.bank)*(1-smooth(7,34,s))
 }
 // Recorded sand height at distance s along the path.
 bed(s){
  const u=(this.distance-s)/step,i=Math.floor(u)
  return mix(this.path[(i&(capacity-1))*3+2],this.path[((i+1)&(capacity-1))*3+2],u-i)
 }
 // Write head-relative XZ, world height and roll to one row of the spine.
 sample(s,out,k){
  const u=(this.distance-s)/step,i=Math.floor(u),f=u-i
  const a=(i&(capacity-1))*3,b=((i+1)&(capacity-1))*3
  let x,z,base
  if(s<step){
   x=-s*Math.sin(this.heading);z=-s*Math.cos(this.heading)
   base=this.floor(this.x+x,this.z+z)
  }else{
   x=mix(this.path[a],this.path[b],f)-this.x
   z=mix(this.path[a+1],this.path[b+1],f)-this.z
   base=this.bed(s)
  }
  let raw=this.offset(s)
  // Bending stiffness grows behind the head and rounds off landing creases.
  const bend=Math.min(3.2,.32*(s-.5))
  if(bend>0){
   base=base*.28;raw*=.28
   for(const [d,w] of stiffness){
    base+=w*(this.bed(s-d*bend)+this.bed(s+d*bend))
    raw+=w*(this.offset(s-d*bend)+this.offset(s+d*bend))
   }
  }
  const reach=smooth(2,14,this.speed)
  let offset=raw*(1-smooth(mix(3,16,reach),mix(17,44,reach),s))
  // Keep part of the back visible behind a diving head.
  if(offset<0)offset*=1-.5*smooth(3,15,s)
  const calm=1-.8*raw*raw/(raw*raw+4)
  const wave=Math.cos(this.phase-.2*s-.58)*calm
  const head=.26+(.42+1.02*this.motion)*wave
  const body=-1.76+wave*(1.4+1.49*this.motion)
  let y=base+offset+mix(head,body,smooth(3,15,s))-7*smooth(22,40,s)
  // The outside shoulder rises out of the sand and then sinks back into
  // the track. Yield to a deliberate dive or a jump already in progress.
  const bank=this.bankAt(s)
  const load=Math.abs(bank)*(1-smooth(.2,2.5,Math.abs(raw)))
  y+=load*(2.9-.8*wave)*(1-smooth(3,23,s))
  // The head reaches into the turn while the trailing body is still
  // planted in its trench. Keep the lip and saddle on the same tangent.
  if(Math.abs(this.bank)>.24&&s<14){
   const reach=2.2*this.bank*smooth(.24,.74,Math.abs(this.bank))*(1-smooth(2.5,14,s))
   x+=reach*Math.cos(this.heading)
   z-=reach*Math.sin(this.heading)
  }
  // Rounded limit for the saddle, about 3 m above the spine, to clear the sand.
  const guard=1-smooth(4,12,s)
  if(guard>0){
   const gap=base-1.7-y
   y+=guard*.5*(gap+Math.sqrt(gap*gap+.3))
  }
  // Pitch the lip into the sand without dragging the saddle under with it.
  y-=.91*smooth(.18,.95,-this.lift)*Math.max(0,1-s/2.85)**2
  out[k]=x
  out[k+1]=y
  out[k+2]=z;out[k+3]=bank
 }
}
