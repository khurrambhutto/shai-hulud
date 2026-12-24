// Enemy behaviour and collisions. No DOM, no Three.js, and all chance comes in
// through random, so a run can be replayed. Positions are in world metres.
// Heading 0 faces +z and a left turn increases it, as in Ride.
//
// An encounter is a class with
//  constructor({terrain,random})
//  foes, a list for foes.js to draw. The HUD marks each foe with marked set,
//   at top metres above its y, and counts down left when it is below warn.
//  step(h,ride,mission), called after every substep of the ride, h<=1/90. It
//   reports with mission.score, hurt, miss, lose, say, emit and prompt.
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)}
// A dive carries the head under. Landing compression does not count as one.
export const submerged=ride=>ride.charge>.5
export const warn=5

// Rest a vehicle on the dunes. Positive pitch lifts the nose, positive roll
// lifts the left side.
export function settle(foe,terrain,length,width){
 const {x,z,heading}=foe,a=length/2,b=width/2
 const s=Math.sin(heading),c=Math.cos(heading)
 const front=terrain(x+a*s,z+a*c),back=terrain(x-a*s,z-a*c)
 const left=terrain(x+b*c,z-b*s),right=terrain(x-b*c,z+b*s)
 foe.y=Math.max((front+back+left+right)/4,terrain(x,z)-.3)
 foe.pitch=Math.atan2(front-back,length)
 foe.roll=Math.atan2(left-right,width)
}

export const ramRadius=6,ramHeight=4.5
const escape=20,rise=1.3
// Where a harvester starts and heads, seen from the saddle. Across and turn
// are positive to the left. A crossing one starts on either side.
const routes={
 away:{ahead:40,across:0,turn:0,speed:4},
 cross:{ahead:50,across:-26,turn:Math.PI/2,speed:6,either:true},
 left:{ahead:48,across:6,turn:.6,speed:8},
 right:{ahead:48,across:-6,turn:-.6,speed:8}
}
const waves=[['away'],['cross'],['left','right']]

// Level 1. Harvesters drive off in waves, each with its own time to escape.
export class SpiceRun {
 constructor({terrain,random}){
  this.terrain=terrain;this.random=random
  this.foes=[];this.queue=[]
  this.wave=this.count=0
 }
 spawn(name,ride){
  const {ahead,across,turn,speed,either}=routes[name]
  const side=either&&this.random()<.5?-1:1
  const s=Math.sin(ride.heading),c=Math.cos(ride.heading)
  const foe={
   kind:'harvester',id:this.count++,route:name,state:'driving',marked:true,top:7,
   x:ride.x+ahead*s+side*across*c,z:ride.z+ahead*c-side*across*s,
   heading:ride.heading+side*turn,speed,left:escape,
   age:0,buried:1,wrecked:0,vx:0,vz:0,passed:false
  }
  settle(foe,this.terrain,7,4)
  this.foes.push(foe)
  return foe
 }
 step(h,ride,mission){
  if(!mission.live)this.queue=[]
  for(const item of this.queue)item.delay-=h
  const due=this.queue.filter(item=>item.delay<=0)
  if(due.length){
   this.queue=this.queue.filter(item=>item.delay>0)
   for(const {route} of due)mission.emit('rise',this.spawn(route,ride))
  }
  for(const foe of this.foes)this[foe.state](foe,h,ride,mission)
  this.foes=this.foes.filter(foe=>foe.state!=='gone')
  if(mission.live&&!this.queue.length&&!this.foes.some(foe=>foe.state==='driving')&&waves[this.wave]){
   const delay=this.wave?1.5:0
   for(const route of waves[this.wave++])this.queue.push({route,delay})
  }
 }
 roll(foe,h){
  foe.age+=h
  foe.buried=1-smooth(0,rise,foe.age)
  foe.x+=Math.sin(foe.heading)*foe.speed*h+foe.vx*h
  foe.z+=Math.cos(foe.heading)*foe.speed*h+foe.vz*h
  settle(foe,this.terrain,7,4)
 }
 driving(foe,h,ride,mission){
  this.roll(foe,h)
  if(!mission.live)return
  if(mission.state==='playing')foe.left-=h
  if(Math.hypot(foe.x-ride.x,foe.z-ride.z)<ramRadius){
   const under=submerged(ride)
   if(!under&&ride.height<ramHeight)return this.wreck(foe,ride,mission)
   if(!foe.passed)mission.say(under?'Too deep. Surface to ram':'Too high. Stay on the sand to ram')
   foe.passed=true
  }else foe.passed=false
  if(foe.left<=0){
   foe.state='leaving';foe.marked=false;foe.age=rise
   mission.say('A harvester escaped')
   mission.miss('Two harvesters escaped',foe)
   if(mission.live)this.queue.push({route:foe.route,delay:2})
  }else if(foe.left<warn)mission.prompt='Escaping in '+Math.ceil(foe.left)
 }
 wreck(foe,ride,mission){
  // Throw the hulk ahead of the mouth, then let the sand stop it.
  const push=.8*ride.speed
  foe.state='wrecking';foe.marked=false;foe.age=rise
  foe.vx=push*Math.sin(ride.heading);foe.vz=push*Math.cos(ride.heading)
  foe.speed=0
  mission.say('Harvester destroyed')
  mission.score(foe)
 }
 wrecking(foe,h){
  const drag=Math.exp(-1.3*h)
  foe.vx*=drag;foe.vz*=drag
  this.roll(foe,h)
  const t=foe.age-rise
  foe.wrecked=smooth(0,1,t)
  foe.buried=smooth(2.5,6,t)
  if(t>6)foe.state='gone'
 }
 // It outruns the worm and digs in behind its own dust.
 leaving(foe,h){
  foe.speed=Math.min(24,foe.speed+14*h)
  this.roll(foe,h)
  foe.buried=smooth(1.2,2.6,foe.age-rise)
  if(foe.age-rise>2.6)foe.state='gone'
 }
}

// Level 2. One ornithopter at a time holds station ahead of the worm and fires
// at the place the worm is heading for, then sweeps in low ahead of it, where a
// jump can bite it out of the air. A rocket hit sends it round for another run
// without the low pass, so diving is the way through.
export const blastRadius=7,biteRadius=6,biteLift=1.5,missLimit=6
// The ring shows for warning seconds, then the rocket flies for flight. Dive is
// prompted diveCue before the blast: room for a slow reaction and the third of
// a second the head takes to go under.
const warning=1.8,flight=.7,spacing=2.5,diveCue=1.6
// Places relative to the worm: metres ahead, to the left and above the sand.
// Hovering heights count from the worm's own sand, which keeps the craft at a
// steady height in the Chase view whatever the dunes do under it.
const entry={ahead:62,across:9,alt:13},station={ahead:46,across:0,alt:8}
// The low pass: where it starts, its height and speed, how long it lasts, how
// long it may wait for good ground, and how far ahead in seconds Jump shows.
const low={ahead:25,alt:5.3,speed:6,brake:5,time:3,swoop:1.6,wait:2,cue:1.2}
// Rockets per run, by ornithopter, and what to say about it. That is said
// while the sky is still empty, so the message never covers the arrival.
const salvos=[0,1,2],news=1.5
const notes=['Bite it when it flies low','The next one fires. Dive under the ring','The last one fires twice']
const damp=(a,b,k,h)=>b+(a-b)*Math.exp(-k*h)
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
// The numbers of one Ride onto another, for looking ahead without touching it.
function copy(from,to){
 for(const key in from)if(typeof from[key]!=='object')to[key]=from[key]
 Object.assign(to.hook,from.hook)
 return to
}

// Where the worm will be in t seconds if it holds its speed and rate of turn.
export function predict(ride,turn,t){
 const {x,z,heading:h,speed:v}=ride
 if(Math.abs(turn)<1e-4)return {x:x+v*t*Math.sin(h),z:z+v*t*Math.cos(h)}
 const r=v/turn,e=h+turn*t
 return {x:x+r*(Math.cos(h)-Math.cos(e)),z:z+r*(Math.sin(e)-Math.sin(h))}
}

export class Hunted {
 constructor({terrain,random}){
  this.terrain=terrain;this.random=random
  this.foes=[]
  this.count=this.misses=this.turn=0
  this.heading=null;this.launches=0;this.jumped=this.pressed=-Infinity;this.held=false
  this.wait=1.5
 }
 step(h,ride,mission){
  // The worm's rate of turn, smoothed over a few frames, for the aim.
  if(this.heading===null)this.heading=ride.heading
  this.turn=damp(this.turn,Math.max(-1.6,Math.min(1.6,(ride.heading-this.heading)/h)),12,h)
  this.heading=ride.heading
  // Only a jump that was asked for bites. A dive rebounds by itself.
  if(ride.wasRise&&!this.held)this.pressed=ride.time
  this.held=ride.wasRise
  if(ride.launches!==this.launches){
   this.launches=ride.launches
   if(this.held||ride.time-this.pressed<.3)this.jumped=ride.time
  }
  const flying=this.foes.some(foe=>foe.kind==='thopter'&&foe.marked)
  if(mission.state==='playing'&&!flying&&this.count<salvos.length){
   if(this.wait>=news&&this.wait-h<news)mission.say(notes[this.count],news-.2)
   if((this.wait-=h)<=0)this.spawn(ride,mission)
  }
  for(const foe of this.foes)this[foe.state](foe,h,ride,mission)
  this.foes=this.foes.filter(foe=>foe.state!=='gone')
  // Short enough with the count to clear the camera button on small phones.
  mission.task=this.misses?'Ornithopters · Missed '+this.misses+' of '+missLimit:mission.level.task
 }
 spawn(ride,mission){
  const n=this.count++
  const foe={
   kind:'thopter',id:n,n,state:'arriving',t:0,marked:true,top:2.6,
   x:ride.x,y:0,z:ride.z,vx:0,vy:0,vz:0,heading:0,pitch:0,roll:0,flap:1,wrecked:0,age:0,
   aim:ride.heading,face:1,turnSide:1,hit:false,fired:0
  }
  foe.base=ride.ground
  this.leg(foe,entry,station,2.2,1)
  this.hover(foe,0,ride)
  this.foes.push(foe)
  mission.emit('arrive',foe)
 }
 // Glide between two places relative to the worm. end is the forward speed
 // relative to the worm at the finish, face whether the nose ends up towards it.
 // Timers carry over what they ran past, so frame rate does not add up.
 leg(foe,from,to,span,face,end=0,t=0){
  foe.t=t
  foe.path={from:{...from},to:{...to},span,end,face0:foe.face,face1:face}
 }
 hover(foe,h,ride,k=2.5){
  // The frame trails the worm's heading, so a turn swings the craft round.
  foe.aim+=wrap(ride.heading-foe.aim)*(1-Math.exp(-k*h))
  const {from,to,span,end,face0,face1}=foe.path,u=Math.max(0,Math.min(1,foe.t/span))
  const e=u*u*(3-2*u)
  const ahead=from.ahead+(to.ahead-from.ahead)*e+end*span*(u*u*u-u*u)
  const across=from.across+(to.across-from.across)*e
  const s=Math.sin(foe.aim),c=Math.cos(foe.aim)
  const x=ride.x+ahead*s+across*c,z=ride.z+ahead*c-across*s
  if(h){foe.vx=(x-foe.x)/h;foe.vz=(z-foe.z)/h}
  foe.x=x;foe.z=z
  foe.face=face0+(face1-face0)*e
  // Turning round banks towards the side it turns to.
  foe.roll=foe.turnSide*.7*Math.sin(Math.PI*Math.abs(face1-face0)*e)
  foe.heading=foe.aim+Math.PI*foe.face*foe.turnSide
  this.lift(foe,h,from.alt+(to.alt-from.alt)*e,4,ride.ground)
 }
 // Follow the sand at a height, smoothly but never into a crest.
 lift(foe,h,alt,k,sand){
  const ground=this.terrain(foe.x,foe.z)
  foe.base=damp(foe.base,sand??ground,k,h)
  const y=Math.max(foe.base+alt,ground+Math.min(alt,4.4))
  if(h)foe.vy=(y-foe.y)/h
  foe.y=y
  foe.pitch=Math.max(-.3,Math.min(.3,.03*foe.vy))
 }
 // Away from the worm, in world space.
 cruise(foe,h){
  foe.x+=foe.vx*h;foe.z+=foe.vz*h
 }
 arriving(foe,h,ride,mission){
  foe.t+=h;foe.age+=h
  this.hover(foe,h,ride)
  if(foe.t<foe.path.span)return
  foe.state='stalking'
  this.leg(foe,station,station,1,1,0,foe.t-foe.path.span)
 }
 // Hold station and fire the salvo, then come in low or go round again.
 stalking(foe,h,ride,mission){
  foe.t+=h;foe.age+=h
  this.hover(foe,h,ride)
  const salvo=salvos[foe.n],lead=.3
  if(mission.live&&foe.fired<salvo&&foe.t>=lead+foe.fired*spacing){
   foe.fired++
   // Marked as well, since a crest can hide the ring.
   this.foes.push({kind:'strike',state:'aiming',owner:foe,t:0,x:ride.x,y:0,z:ride.z,marked:true,top:1.2,left:warning+flight,warning,fuse:warning+flight,rocket:null,alpha:0})
  }
  const done=salvo?lead+(salvo-1)*spacing+warning+flight+.6:1.2
  if(foe.t<done||!mission.live)return
  if(foe.hit){
   // Circle for a moment, then the same salvo again.
   foe.hit=false;foe.fired=0;foe.t-=done+1.2
   mission.say('It is coming round again')
  }else{
   foe.state='swooping'
   foe.turnSide=this.random()<.5?-1:1
   this.leg(foe,station,{ahead:low.ahead,across:0,alt:low.alt},low.swoop,0,0,foe.t-done)
   foe.check=0
   mission.emit('swoop',foe)
  }
 }
 swooping(foe,h,ride,mission){
  foe.t+=h;foe.age+=h
  this.hover(foe,h,ride,4)
  // Low and level ahead of the worm, it waits for ground a jump can work on.
  if(foe.t<foe.path.span||mission.live&&foe.t<foe.path.span+low.wait&&!this.reachable(ride,foe,h))return
  const over=foe.t-foe.path.span
  foe.state='passing';foe.t=over<h?over:Math.max(0,over-low.wait)
  foe.heading=foe.aim;foe.speed=Math.hypot(foe.vx,foe.vz)
 }
 // Ride the pass ahead of time on a copy of the worm, holding its course:
 // does a jump after the prompt reach, for a quick, a normal and a slow
 // reaction? Checked ten times a second while it waits, up to low.wait.
 reachable(ride,foe,h){
  if((foe.check-=h)>0)return false
  foe.check=.1
  // Not while the worm is still in the air or under from the salvo.
  if(ride.flying||submerged(ride))return false
  if(ride.speed-low.speed<2)return true
  const sim=this.sim??=new ride.constructor(this.terrain),cue=this.cue??=new ride.constructor(this.terrain)
  const sx=Math.sin(foe.aim),sz=Math.cos(foe.aim),start=Math.hypot(foe.vx,foe.vz)-low.speed
  const fade=t=>(1-Math.exp(-low.brake*t))/low.brake
  const along=t=>low.speed*t+start*fade(t)
  const gap=t=>Math.hypot(foe.x+along(t)*sx-sim.x,foe.z+along(t)*sz-sim.z)
  const dt=1/60
  copy(ride,sim)
  let t=0
  for(;t<3;t+=dt){
   const dx=foe.x+along(t)*sx-sim.x,dz=foe.z+along(t)*sz-sim.z,d=Math.hypot(dx,dz)
   const pace=low.speed+start*Math.exp(-low.brake*t)
   const closing=((Math.sin(sim.heading)*sim.speed-pace*sx)*dx+(Math.cos(sim.heading)*sim.speed-pace*sz)*dz)/Math.max(d,1e-6)
   if(!sim.flying&&closing>1&&d>2&&(d-4)/closing<low.cue)break
   sim.advance(dt,{})
  }
  // The prompt must follow soon after the pass begins.
  if(t>1.3)return false
  copy(sim,cue)
  for(const react of [.2,.5,.8]){
   copy(cue,sim)
   const launches=sim.launches
   let reached=false
   for(let u=0;u<react+1.8&&!reached;u+=dt){
    sim.advance(dt,{rise:u>=react&&u<react+.12})
    reached=sim.launches>launches&&sim.flying&&sim.height>=biteLift&&gap(t+u+dt)<biteRadius-1
   }
   if(!reached)return false
  }
  return true
 }
 passing(foe,h,ride,mission){
  foe.t+=h;foe.age+=h
  // Brake from the worm's pace to the pass speed, and drift towards the
  // worm's heading so a gentle turn keeps it ahead.
  foe.speed=damp(foe.speed,low.speed,low.brake,h)
  foe.heading+=wrap(ride.heading-foe.heading)*(1-Math.exp(-.8*h))
  foe.vx=foe.speed*Math.sin(foe.heading);foe.vz=foe.speed*Math.cos(foe.heading)
  this.cruise(foe,h)
  this.lift(foe,h,low.alt,5)
  const dx=foe.x-ride.x,dz=foe.z-ride.z,d=Math.hypot(dx,dz)
  if(!mission.live)return
  const jumping=ride.flying&&ride.time-this.jumped<1.8
  if(d<biteRadius&&jumping&&ride.height>=biteLift)return this.bite(foe,ride,mission)
  // Prompt while a jump started now would meet it.
  const sx=Math.sin(ride.heading)*ride.speed,sz=Math.cos(ride.heading)*ride.speed
  const closing=((sx-foe.vx)*dx+(sz-foe.vz)*dz)/Math.max(d,1e-6)
  if(!ride.flying&&closing>1&&d>2&&(d-4)/closing<low.cue)mission.prompt='Jump'
  if(foe.t<low.time)return
  this.misses++
  mission.emit('miss',foe)
  if(this.misses>=missLimit)mission.lose('Six passes missed')
  else mission.say(ride.speed<12?'Too slow. Keep up your speed':'Missed. It will come round again')
  this.climb(foe,foe.t-low.time)
 }
 climb(foe,t){
  foe.state='climbing';foe.t=t;foe.fired=0
  foe.heading=Math.atan2(foe.vx,foe.vz)
 }
 climbing(foe,h,ride,mission){
  foe.t+=h;foe.age+=h
  const speed=Math.min(24,Math.hypot(foe.vx,foe.vz)+14*h)
  foe.vx=speed*Math.sin(foe.heading);foe.vz=speed*Math.cos(foe.heading)
  this.cruise(foe,h)
  foe.vy=damp(foe.vy,7,3,h)
  foe.y+=foe.vy*h
  foe.base=damp(foe.base,this.terrain(foe.x,foe.z),2.5,h)
  foe.y=Math.max(foe.y,this.terrain(foe.x,foe.z)+4.4)
  foe.pitch=damp(foe.pitch,.25,3,h);foe.roll=damp(foe.roll,0,3,h)
  if(foe.t<1.4||!mission.live)return
  // Pick up the frame of the worm where the craft is now and come back round.
  foe.state='arriving'
  foe.aim=ride.heading
  const dx=foe.x-ride.x,dz=foe.z-ride.z,s=Math.sin(foe.aim),c=Math.cos(foe.aim)
  const here={ahead:dx*s+dz*c,across:dx*c-dz*s,alt:foe.y-ride.ground}
  foe.base=ride.ground
  foe.face=wrap(foe.heading-foe.aim)/Math.PI;foe.turnSide=1
  this.leg(foe,here,station,2.4,1,0,foe.t-1.4)
 }
 bite(foe,ride,mission){
  foe.state='falling';foe.marked=false;foe.t=0
  // The jaws throw it up, spinning, to fall just ahead of the worm.
  foe.vx=.3*foe.vx+.3*ride.speed*Math.sin(ride.heading)
  foe.vz=.3*foe.vz+.3*ride.speed*Math.cos(ride.heading)
  foe.vy=2
  foe.spin=(this.random()<.5?-1:1)*2.4
  this.wait=3
  mission.say('Ornithopter down')
  mission.score(foe)
 }
 // Falls by its height over the sand, so the dunes it drifts over cannot
 // stretch the fall.
 falling(foe,h,ride,mission){
  foe.t+=h;foe.age+=h
  const ground=this.terrain(foe.x,foe.z)
  foe.drop??=foe.y-ground
  foe.vy-=14*h
  this.cruise(foe,h)
  foe.drop+=foe.vy*h
  foe.y=this.terrain(foe.x,foe.z)+Math.max(1.2,foe.drop)
  foe.roll+=foe.spin*h;foe.pitch=damp(foe.pitch,-.5,2,h)
  foe.wrecked=smooth(0,.5,foe.t);foe.flap=1-foe.wrecked
  if(foe.drop>1.2)return
  foe.state='down';foe.t=0
  mission.emit('crash',foe)
 }
 down(foe,h){
  foe.t+=h;foe.age+=h
  const drag=Math.exp(-4*h)
  foe.vx*=drag;foe.vz*=drag
  this.cruise(foe,h)
  foe.y=this.terrain(foe.x,foe.z)+1.2-5*smooth(2.5,5,foe.t)
  if(foe.t>5)foe.state='gone'
 }
 // A rocket strike. The ring shows where the worm will be at the blast if it
 // keeps doing what it is doing, then holds still once the rocket is away.
 aiming(foe,h,ride,mission){
  foe.t+=h
  foe.left=warning+flight-foe.t
  const at=predict(ride,this.turn,foe.left)
  foe.x=at.x;foe.z=at.z;foe.y=this.terrain(at.x,at.z)
  foe.alpha=smooth(0,.25,foe.t)
  if(foe.left<=diveCue)mission.prompt='Dive'
  if(foe.t<warning)return
  const {owner}=foe
  foe.state='flying'
  foe.from={x:owner.x,y:owner.y-.6,z:owner.z}
  foe.rocket={...foe.from,dx:foe.x-owner.x,dy:foe.y-foe.from.y,dz:foe.z-owner.z,time:0}
  mission.emit('fire',foe.from)
 }
 flying(foe,h,ride,mission){
  foe.t+=h
  foe.left=warning+flight-foe.t
  const u=Math.min(1,(foe.t-warning)/flight),{from,rocket}=foe
  rocket.x=from.x+rocket.dx*u;rocket.y=from.y+rocket.dy*u;rocket.z=from.z+rocket.dz*u
  rocket.time+=h
  if(foe.left>0){
   if(mission.live)mission.prompt='Dive'
   return
  }
  foe.state='fading';foe.t=0;foe.rocket=null;foe.marked=false
  mission.emit('blast',foe)
  const head=ride.ground+ride.height-foe.y
  if(Math.hypot(ride.x-foe.x,ride.z-foe.z,Math.max(0,head))>=blastRadius||!mission.live)return
  if(submerged(ride))return mission.say('Under it. Well dived')
  foe.owner.hit=true
  mission.hurt('The ornithopters brought you down',ride)
 }
 fading(foe,h){
  foe.t+=h
  foe.alpha=1-smooth(0,.4,foe.t)
  if(foe.t>.4)foe.state='gone'
 }
}

// Level 3. The rival runs under the sand ahead of the worm as a moving ridge,
// then turns across its path and surfaces. The pale band on its flank is the
// target and its mouth is the danger. Every crossing gives one result.
export const crossingLimit=8,cruising=15
export const band={from:9,to:21}
const rings=40
// Heights of the spine over the sand: out of sight, a ridge, and the arch.
const sunk=-7.5,shallow=-2.9,arch=1.5
// Contact, in metres from the rider's head to the nearest ring. Rings before
// jaw count as the mouth, which has to come closer than the flank does.
const jaw=5.5,mouthReach=4.4,flankReach=5.8,slack=1
const bendRadius=12,cross=11,rest=4,patience=7
// How a crossing is timed. lead is the seconds from the turn to the worm
// reaching the line at its present speed, and ring the part of the rival it
// meets there: the middle of the band, or the mouth unless the worm is late.
const plans=[{lead:3.2,ring:14},{lead:3.7,ring:5},{lead:3.8,ring:14,shock:true}]
export const plan=n=>plans[Math.min(n,plans.length-1)]
const stalk=1.7
// The first look at it: when it rises, how long it stays up and where.
const show={from:2,rise:.9,stay:2.1,end:3,ahead:50,lead:1.5,tall:4,bend:6}
// The shockwave runs over the sand from where the rival turns.
export const shock={speed:24,cue:.85,grace:.15}
// A half cosine from 0 at a to 1 at b. Its bend is the gentlest for its rise.
const ramp=(a,b,x)=>.5-.5*Math.cos(Math.PI*Math.max(0,Math.min(1,(x-a)/(b-a))))
const mix=(a,b,t)=>a+(b-a)*t

// Bursts of the death throes: seconds after the last blow, and the ring.
const throes=[[.45,14],[.7,22],[.95,8],[1.35,18],[2.25,0],[2.7,12],[3.2,20]]

export class OldOne {
 constructor({terrain,random}){
  this.terrain=terrain;this.random=random
  // Rings from mouth to tail as x, y, z and roll, a metre apart.
  this.spine=new Float64Array(rings*4)
  this.rival={
   kind:'rival',state:'under',t:0,age:0,x:0,y:0,z:0,heading:0,pitch:0,roll:0,top:4.6,
   marked:false,label:'',hit:0,visible:false,spine:this.spine,sink:0
  }
  this.jaws={kind:'jaws',x:0,y:0,z:0,heading:0,pitch:0,roll:0,top:4.4,marked:false,label:'Mouth',danger:true}
  this.foes=[this.rival,this.jaws]
  this.count=0;this.idle=0;this.wait=0
  this.side=random()<.5?-1:1
  this.result='';this.ring=0;this.air=-Infinity
 }
 step(h,ride,mission){
  const foe=this.rival
  foe.t+=h;foe.age+=h
  // Holding Jump keeps the head up but the body on the sand.
  if(ride.flying)this.air=ride.time
  this[foe.state](foe,h,ride,mission)
  for(const wave of this.foes)if(wave.kind==='shock')this.spread(wave,h,ride,mission)
  this.foes=this.foes.filter(wave=>wave.state!=='gone')
  this.jaws.marked=foe.marked&&foe.state==='crossing'&&!this.result&&this.jaws.y>this.terrain(this.jaws.x,this.jaws.z)-1.5
  // Short enough with the count to clear the camera button on small phones.
  mission.task=this.count?'Pale flank · Crossing '+this.count+' of '+crossingLimit:mission.level.task
 }
 enter(foe,state,t=0){foe.state=state;foe.t=t}
 // Sand height averaged over a few metres along a heading, since a body this
 // thick rides over the small bumps.
 bed(x,z,s,c){
  const {terrain}=this
  return .24*terrain(x,z)+.2*(terrain(x+2.5*s,z+2.5*c)+terrain(x-2.5*s,z-2.5*c))+.12*(terrain(x+5*s,z+5*c)+terrain(x-5*s,z-5*c))+.06*(terrain(x+8*s,z+8*c)+terrain(x-8*s,z-8*c))
 }
 // The track of the crossing, by distance q along it from the start of the
 // turn. It runs alongside the worm's course, then a quarter turn, then
 // straight across. Positive across is the side the rival comes from.
 track(q,at){
  const {x,z,aim,side,ahead,across}=this.course,r=bendRadius,quarter=r*Math.PI/2
  let a=ahead+q,b=across,da=1,db=0
  if(q>=quarter){a=ahead+r;b=across-r-(q-quarter);da=0;db=-1}
  else if(q>0){
   const u=q/r
   a=ahead+r*Math.sin(u);b=across-r+r*Math.cos(u);da=Math.cos(u);db=-Math.sin(u)
  }
  const s=Math.sin(aim),c=Math.cos(aim)
  b*=side;db*=side
  at.x=x+a*s+b*c;at.z=z+a*c-b*s
  at.s=da*s+db*c;at.c=da*c-db*s
  return at
 }
 // Height over the sand of the ring s metres behind the mouth, at q.
 height(q,s){
  const {centre}=this.course,out=q-centre+this.lean
  const body=1-ramp(21,39,s)
  const low=mix(sunk,shallow,this.ridge*body*(1-ramp(14,32,out)))
  return low+(arch-shallow)*body*ramp(-27,-14,out)*(1-ramp(14,30,out))-this.rival.sink
 }
 lay(q){
  const at=this.at??={},{spine}=this
  let d=1
  for(let i=0;i<rings;i++){
   this.track(q,at)
   const y=this.bed(at.x,at.z,at.s,at.c)+this.height(q,i)
   spine[i*4]=at.x;spine[i*4+1]=y;spine[i*4+2]=at.z;spine[i*4+3]=0
   // Keep the rings a metre apart along the slope too.
   this.track(q-d,at)
   const m=(y-this.bed(at.x,at.z,at.s,at.c)-this.height(q-d,i+d))/d
   d=1/Math.sqrt(1+m*m);q-=d
  }
  this.ease()
 }
 // Round off bends that a sharp crest makes too tight for a body this thick.
 // At a metre a ring, the second difference is one over the radius.
 ease(){
  const p=this.spine,bound=1/3.8
  for(let pass=0;pass<40;pass++){
   let worst=0
   for(let j=1;j<rings-1;j++){
    const i=(pass%2?rings-1-j:j)*4
    const x=p[i-4]+p[i+4]-2*p[i],y=p[i-3]+p[i+5]-2*p[i+1],z=p[i-2]+p[i+6]-2*p[i+2],d=Math.hypot(x,y,z)
    if(d<=bound)continue
    const k=.4*(1-bound/d)
    worst=Math.max(worst,d-bound)
    p[i]+=x*k;p[i+1]+=y*k;p[i+2]+=z*k
    for(const n of [i-4,i+4]){p[n]-=x*k*.25;p[n+1]-=y*k*.25;p[n+2]-=z*k*.25}
   }
   if(worst<.004)return
  }
 }
 // Put the marker on a ring.
 point(foe,ring){
  const i=Math.min(rings-2,Math.floor(ring)),f=ring-i,p=this.spine
  for(const [j,axis] of ['x','y','z'].entries())foe[axis]=mix(p[i*4+j],p[i*4+4+j],f)
 }
 under(foe,h,ride,mission){
  foe.visible=foe.marked=false
  if(!this.shown){
   if(foe.t<show.from)return
   this.shown=true
   // Further off if the worm is already on its way.
   const ahead=show.ahead+show.lead*ride.speed
   this.course={x:ride.x+ahead*Math.sin(ride.heading),z:ride.z+ahead*Math.cos(ride.heading),aim:ride.heading}
   // Clear the view. The brief has been up long enough to read.
   mission.say('',0)
   this.enter(foe,'rearing',foe.t-show.from)
   return mission.emit('rear',this.course)
  }
  if(mission.state!=='playing'||!mission.live)return
  if(foe.t<this.wait)return
  // It only comes for a worm on the move, and does not wait for ever.
  if(ride.speed<cruising){
   this.idle+=h
   mission.prompt='Ride faster'
   if(this.idle<patience)return
   this.idle=0;this.count++
   mission.emit('miss',ride)
   if(this.count>=crossingLimit)return mission.lose('It lost interest in you')
   mission.say('It passed you by. Keep up your speed')
   this.wait=1;this.enter(foe,'under')
   return
  }
  this.idle=0;this.count++;this.result='';this.grazed=false
  this.plan=plan(this.count-1)
  this.side=-this.side
  this.course={x:ride.x,z:ride.z,aim:ride.heading,side:this.side}
  this.ridge=0;foe.sink=0;foe.visible=foe.marked=true
  this.pace=ride.speed;this.held=this.hold=this.lean=0
  // Carry over a part of a step, but not the time spent waiting for speed.
  const over=foe.t-this.wait
  this.enter(foe,'stalking',over<=1.01*h?over:0)
  this.keep(ride,0)
  mission.emit('ridge',foe)
  mission.say(['It is coming. Strike the pale flank','Early this time. Let the mouth pass','Jump the shockwave, then strike'][Math.min(2,this.count-1)],2.6)
 }
 // Run ahead of the worm so that the crossing will be timed right.
 keep(ride,h){
  const {course,plan}=this
  this.pace=damp(this.pace,Math.max(cruising,ride.speed),6,h)
  course.x=ride.x;course.z=ride.z
  course.aim+=wrap(ride.heading-course.aim)*(1-Math.exp(-3*h))
  course.ahead=this.pace*plan.lead-bendRadius
  // Distance from the start of the turn to the middle of the worm's path.
  course.centre=this.gone(plan.lead)-plan.ring
  course.across=course.centre-bendRadius*Math.PI/2+bendRadius
 }
 // How far the rival has moved t seconds into the turn, slowing from the
 // worm's pace to the speed of the crossing.
 gone(t){return cross*t+(this.pace-cross)*(1-Math.exp(-2*t))/2}
 stalking(foe,h,ride,mission){
  this.keep(ride,h)
  this.ridge=smooth(0,.6,foe.t)
  this.lay(0);this.point(foe,2)
  if(foe.t<stalk)return
  this.enter(foe,'crossing',foe.t-stalk)
  mission.emit('turn',foe)
  if(this.plan.shock){
   this.foes.push({kind:'shock',state:'spreading',x:foe.x,y:foe.y,z:foe.z,t:foe.t,radius:0,left:Infinity,alpha:1,caught:null})
   mission.emit('slam',foe)
  }
 }
 // Which ring the worm will meet if it goes on at full throttle, and when.
 forecast(foe,ride){
  const {x,z,aim,side,ahead,centre}=this.course
  const s=Math.sin(aim),c=Math.cos(aim),dx=ride.x-x,dz=ride.z-z
  const turn=wrap(ride.heading-aim),far=ahead+bendRadius-(dx*s+dz*c)
  if(Math.cos(turn)<.2)return null
  let left=(far-4)/Math.cos(turn),t=0
  // 8 m/s² up to 19 m/s, as in Ride.
  const gain=(19-ride.speed)/8,run=(19+ride.speed)/2*gain
  if(left<0)return null
  t=left<run?(Math.sqrt(ride.speed**2+16*left)-ride.speed)/8:gain+(left-run)/19
  const across=side*(dx*c-dz*s+(far-4)*Math.tan(turn))
  return {t,across,ring:this.gone(foe.t+t)-this.held-centre+across,turn:side>0?'left':'right'}
 }
 crossing(foe,h,ride,mission){
  const {course}=this,next=mission.live&&!this.result&&this.forecast(foe,ride)
  // Wait a little for a worm that comes late or swings wide behind it, and
  // surface where the worm will be.
  this.hold=damp(this.hold,next?Math.max(0,Math.min(8.5,(next.ring-19)*.6)):0,4,h)
  this.held+=this.hold*h
  if(next)this.lean=damp(this.lean,Math.max(0,Math.min(20,next.across)),3,h)
  const q=this.gone(foe.t)-this.held
  this.lay(q)
  // The marker slides from the ridge to the band as it surfaces.
  this.point(foe,mix(2,15,smooth(6,20,q)))
  this.point(this.jaws,0)
  if(!mission.live&&!this.result)this.close(foe,'over','',mission)
  if(this.result){
   if(foe.t<this.over)return
   foe.from=q
   return this.enter(foe,'sinking',foe.t-this.over)
  }
  const met=this.contact(ride)
  if(met)return this[met](foe,ride,mission)
  const s=Math.sin(course.aim),c=Math.cos(course.aim)
  const past=(ride.x-course.x)*s+(ride.z-course.z)*c-course.ahead-bendRadius
  if(past>6||q>course.centre+36){
   const missed=submerged(ride)?'You went under it. Stay up to strike':ride.height>3?'You jumped over it. Stay down to strike':this.grazed?'Dark hide. Strike where it is pale':'It got past you'
   mission.emit('miss',ride)
   return this.close(foe,'missed',missed,mission)
  }
  if(this.foes.some(wave=>wave.kind==='shock'&&wave.caught===null)){
   const wave=this.foes.find(wave=>wave.kind==='shock')
   if(wave.left<shock.cue)mission.prompt=ride.wasRise&&!ride.flying?'Let go to drop':'Jump'
   return
  }
  if(!next)return
  // Once it warns of the mouth, ask for a little more than just enough.
  const least=this.warned?jaw+3:jaw+1
  this.warned=next.ring>-9&&next.ring<least
  if(this.warned)mission.prompt='Mouth! Brake or steer '+next.turn
  else if(next.ring>=least&&next.ring<=band.to+3&&next.t<2.2)mission.prompt='Strike the pale flank'
 }
 // What the worm's head touches: the mouth, the flank or nothing.
 contact(ride){
  if(submerged(ride))return ''
  const y=ride.ground+ride.height,p=this.spine
  let near=Infinity,ring=0,pale=Infinity
  for(let i=0;i<30;i++){
   const d=Math.hypot(p[i*4]-ride.x,p[i*4+1]-y,p[i*4+2]-ride.z)
   if(d<near){near=d;ring=i}
   if(i>=band.from-slack&&i<=band.to+slack&&d<pale){pale=d;this.ring=i}
  }
  if(ring<jaw)return near<mouthReach?'bitten':''
  if(pale<flankReach)return 'strike'
  if(near<flankReach)this.grazed=true
  return ''
 }
 strike(foe,ride,mission){
  mission.say(['The first wound. Two more','One more strike'][mission.hits]||'')
  const k=this.ring*4
  mission.score({x:this.spine[k],y:this.spine[k+1],z:this.spine[k+2]})
  foe.hit=mission.hits/mission.level.goal
  this.result='strike';foe.marked=false
  this.launch(foe,ride)
  this.enter(foe,mission.live?'reeling':'dying')
 }
 bitten(foe,ride,mission){
  mission.hurt('The Old One swallowed you',this.jaws)
  this.close(foe,'bitten',mission.live?'The mouth. Strike further back':'',mission)
 }
 // One result is enough for a crossing. The rival goes under again.
 close(foe,result,text,mission){
  this.result=result;this.over=foe.t+.3
  foe.marked=false
  if(text)mission.say(text,2.4)
 }
 sinking(foe,h,ride,mission){
  foe.sink=9*ramp(0,1.3,foe.t)
  this.lay(foe.from+cross*foe.t)
  if(foe.t>=1.3)this.bury(foe,1.3,mission)
 }
 bury(foe,span,mission){
  foe.visible=foe.marked=this.warned=false
  this.wait=rest;this.enter(foe,'under',foe.t-span)
  if(this.count>=crossingLimit)mission.lose('It got away after '+crossingLimit+' crossings')
 }
 // The blow carries the body along ahead of the worm, so its wound stays in
 // view. Remember the shape at the moment of the hit as headings and heights.
 launch(foe,ride){
  const p=this.spine,face=[],lift=[]
  for(let i=0;i<rings;i++){
   const a=Math.max(0,i-1)*4,b=Math.min(rings-1,i+1)*4
   face[i]=Math.atan2(p[a]-p[b],p[a+2]-p[b+2])
   lift[i]=p[i*4+1]-this.bed(p[i*4],p[i*4+2],Math.sin(face[i]),Math.cos(face[i]))
  }
  const k=this.ring*4,s=Math.sin(ride.heading),c=Math.cos(ride.heading),dx=p[k]-ride.x,dz=p[k+2]-ride.z
  this.blow={face,lift,aim:ride.heading,ahead:dx*s+dz*c,across:dx*c-dz*s}
 }
 // Lay the body out from the struck ring, ahead of the worm. wild is how hard
 // it thrashes, rise how far it lifts its head.
 writhe(foe,ride,h,push,wild,rise){
  const {face,lift,ahead,across}=this.blow,{ring,spine}=this
  const b=this.blow
  b.aim+=wrap(ride.heading-b.aim)*(1-Math.exp(-1.5*h))
  const s=Math.sin(b.aim),c=Math.cos(b.aim),a=ahead+push
  const from=[ride.x+a*s+across*c,ride.z+a*c-across*s]
  for(const way of [1,-1]){
   let [x,z]=from,y=0
   for(let i=ring;i>=0&&i<rings;i+=way){
    const turn=face[i]+wild*.42*Math.sin(.26*(i-ring)-8*foe.t),u=Math.sin(turn),v=Math.cos(turn)
    const up=lift[i]-foe.sink+wild*.7*Math.sin(.26*i+6.5*foe.t)*(1-ramp(14,32,i))+rise*(1-ramp(0,15,i))
    if(i===ring)y=this.bed(x,z,u,v)+up
    else{
     let d=1,next
     // Twice, so the step along the slope comes out at a metre.
     for(let k=0;k<2;k++){
      next=this.bed(x-way*u*d,z-way*v*d,u,v)+up
      d/=Math.hypot(d,next-y)
     }
     x-=way*u*d;z-=way*v*d;y=next
    }
    spine[i*4]=x;spine[i*4+1]=y;spine[i*4+2]=z;spine[i*4+3]=wild*.5*Math.sin(.2*i-7*foe.t)
   }
  }
  this.ease()
 }
 reeling(foe,h,ride,mission){
  foe.sink=9.5*ramp(.35,1.7,foe.t)
  this.writhe(foe,ride,h,17*smooth(0,1,foe.t),.8*smooth(0,.35,foe.t),0)
  if(foe.t>=1.7)this.bury(foe,1.7,mission)
 }
 // The last blow. It thrashes in front of the worm, rears once more, falls
 // and sinks for good.
 dying(foe,h,ride,mission){
  const {t}=foe
  foe.sink=11*ramp(2.6,4.6,t)
  this.writhe(foe,ride,h,30*smooth(0,1.2,t)-14*smooth(2.2,4.6,t),1.15*smooth(0,.4,t)*(1-smooth(2.1,3.2,t)),8*ramp(.6,1.4,t)*(1-ramp(1.8,2.35,t)))
  // Sand bursts out along the body, then where the head comes down.
  for(const [at,ring] of throes)if(t-h<at&&t>=at){
   const i=ring*4
   mission.emit(ring?'throe':'fall',{x:this.spine[i],y:this.spine[i+1],z:this.spine[i+2]})
  }
  if(t>4.6)foe.visible=false
 }
 // It rears up out of the sand ahead, shows its mouth and goes back down.
 rearing(foe,h,ride,mission){
  const {x,z,aim}=this.course,{t}=foe,{tall,bend}=show
  foe.visible=true
  const s=Math.sin(aim),c=Math.cos(aim),base=this.bed(x,z,s,c)
  const sway=.35*Math.sin(2.1*t),top=tall+bend*1.65
  const out=mix(-4,top,ramp(0,show.rise,t)*(1-ramp(show.stay,show.end,t)))
  for(let i=0;i<rings;i++){
   const u=out-i,a=Math.max(0,u-tall)/bend
   const near=bend*(1-Math.cos(a)),y=u<tall?u:tall+bend*Math.sin(a),side=sway*(Math.max(0,y)/7)**2
   this.spine.set([x-near*s+side*c,base+y,z-near*c-side*s,0],i*4)
  }
  this.point(foe,0)
  if(t<show.end)return
  mission.say('Beware the mouth. Strike the pale flank')
  this.wait=1;this.enter(foe,'under',t-show.end)
 }
 // The front of the wave meets the worm once. Being off the sand at about
 // that moment is enough, whether the jump was early or late.
 spread(wave,h,ride,mission){
  wave.t+=h
  const dx=wave.x-ride.x,dz=wave.z-ride.z,d=Math.hypot(dx,dz)
  const closing=shock.speed+(Math.sin(ride.heading)*dx+Math.cos(ride.heading)*dz)/Math.max(d,1e-6)*ride.speed
  wave.radius=shock.speed*wave.t
  wave.left=(d-wave.radius)/closing
  if(wave.caught===null&&mission.live&&wave.left<=-shock.grace){
   wave.caught=this.air<ride.time-2*shock.grace
   if(wave.caught){
    mission.hurt('The shockwave broke you',ride)
    this.close(this.rival,'shocked',mission.live?'Caught by the shockwave. Jump over it':'',mission)
   }else mission.say('Over it. Now strike the flank',1.2)
  }
  wave.alpha=1-smooth(.25,.9,-wave.left)
  if(wave.alpha<=0||wave.t>5)wave.state='gone'
 }
}
