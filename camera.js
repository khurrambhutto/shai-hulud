import * as T from 'three'
import {terrain} from './desert.js'

export const views=[
 {name:'Chase',angle:Math.PI,dist:10.7,lift:3.55,aim:1.02,fov:53},
 {name:'Rider',angle:Math.PI,dist:4.4,lift:1.62,aim:.71,fov:51},
 {name:'Front',angle:.8,dist:19.9,lift:.52,aim:-2.1,fov:38},
 {name:'Wide',angle:1.54,dist:31,lift:7.6,aim:-1.7,fov:41},
 {name:'Profile',angle:1.35,dist:7.1,lift:-.15,aim:.12,fov:31}
]

// A critically damped follower keeps both position and velocity continuous.
// Use world height for the lens but frame relative to the moving saddle.
class Spring {
 reset(value){this.value=value;this.rate=0}
 follow(goal,k,dt){
  const offset=this.value-goal,impulse=this.rate+k*offset,falloff=Math.exp(-k*dt)
  this.value=goal+(offset+impulse*dt)*falloff
  this.rate=(this.rate-k*impulse*dt)*falloff
  return this.value
 }
}

export class RideCamera {
 constructor(){
  this.height=new Spring()
  this.aim=new Spring()
  this.pan=new Spring()
  this.boom=new Spring()
  this.roll=new Spring()
  this.reset()
 }
 reset(){this.fresh=true}
 update(cam,ride,spine,mode,orbit,zoom,dt){
  const view=views[mode],behind=mode<2
  const follow=(spring,goal,k)=>{
   if(this.fresh)spring.reset(goal)
   return spring.follow(goal,k,dt)
  }
  const at=i=>spine[i*4+1]
  const slope=Math.atan((at(7)-at(3))*.5)
  const mount=.7*at(5)+.3*at(6)+3.54*Math.cos(slope)
  const heading=ride.heading
  // Close in behind the shoulder on the wind-up, then open out to see
  // the curve left in the sand. Preserve the player's external cameras.
  const hook=ride.hook
  const focus=behind?hook.focus:0
  const lean=hook.lean*hook.weight*hook.side
  const blend=(a,b)=>a+(b-a)*focus
  const yaw=follow(this.pan,heading+(behind?.072*ride.steer:0)-focus*hook.side*(.8+.14*hook.raise-.23*hook.lean),behind?17:14)
  const pan=yaw+view.angle+orbit
  const length=follow(this.boom,blend(view.dist,4.6)*zoom*Math.max(1,(behind?.68:1.18)/cam.aspect),12)
  const sx=.7*spine[20]+.3*spine[24]+3.25*Math.sin(slope)*Math.sin(heading)
  const sz=.7*spine[22]+.3*spine[26]+3.25*Math.sin(slope)*Math.cos(heading)
  const x0=mode===3?spine[64]:mode===2?spine[24]:sx
  const z0=mode===3?spine[66]:mode===2?spine[26]:sz
  const x=x0+length*Math.sin(pan),z=z0+length*Math.cos(pan)
  let safe=terrain(ride.x+x,ride.z+z)+1.35
  // Project obstacles onto the boom. Clearance grows with distance from
  // the saddle so an inch of sand at the boots cannot fling the lens upward.
  for(let i=1;i<24;i++){
   const t=i/24
   const surface=terrain(ride.x+sx+(x-sx)*t,ride.z+sz+(z-sz)*t)
   safe=Math.max(safe,mount+(surface-mount)/Math.max(.22,t)+.98)
  }
  if(behind){
   // Use the cap of each ring, rather than a fixed-height box with hard edges.
   for(let i=5;i<64;i++){
    const dx=spine[4*i]-x,dz=spine[4*i+2]-z
    const cap=14.4-dx*dx-dz*dz
    if(cap>0)safe=Math.max(safe,at(i)+Math.sqrt(cap))
   }
  }
  const impact=ride.impact||0
  // A steep launch puts the lip between the front camera and the rider.
  // Lead the rising head and widen the framing until the saddle levels out.
  const liftOff=mode===2?T.MathUtils.smoothstep(at(1)-at(5),.1,1.9):0
  const desired=mount+blend(view.lift,.28)+liftOff*6
  const lens=follow(this.height,Math.max(desired,safe+.42),behind?15:11)
  const y=Math.max(safe,lens)
  const target=follow(this.aim,mount+blend(view.aim,.32+.13*hook.raise-.27*hook.lean)+(mode===2?.41*(at(1)-at(5)):0),behind?18:14)
  const bank=follow(this.roll,behind?-.034*ride.steer-.075*lean:0,9)
  const settle=impact*.07*Math.cos(ride.time*28)
  cam.position.set(x,y+settle,z)
  const followHip=.37*lean*focus
  cam.lookAt(x0-followHip*Math.cos(heading),target+settle*.55,z0+followHip*Math.sin(heading))
  cam.rotateZ(bank)
  cam.fov=blend(view.fov+(behind?ride.speed*.34:0),39)+(mode===2?ride.air*3:0)
  cam.updateProjectionMatrix()
  this.fresh=false
 }
}
