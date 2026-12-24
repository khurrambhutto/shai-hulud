import assert from 'node:assert/strict'
import {Ride} from './ride.mjs'
import {Mission} from './missions.mjs'
import {terrain} from './desert.js'
import {autopilot,hunter,slayer} from './autopilot.mjs'
import {missLimit,crossingLimit,cruising,band} from './enemies.mjs'

const rates=[30,60,144]
// A worm at rest anywhere on the dunes.
function place(at){
 const ride=Object.assign(new Ride(terrain),at)
 ride.ground=ride.floor(ride.x,ride.z)
 return ride
}
// Ride a whole level on the real dunes and log every event.
function run(level,fps,pilot,random=()=>.7,seconds=150,at={}){
 const ride=place(at),mission=new Mission(level,{terrain,random}),log=[]
 let nearest=Infinity
 for(let i=0;i<seconds*fps&&!mission.done;i++){
  mission.advance(1/fps,ride,pilot(ride,mission.encounter,mission))
  for(const foe of mission.encounter.foes){
   assert((foe.kind==='strike'?['x','y','z','left']:foe.kind==='shock'?['x','y','z','radius','alpha']:['x','y','z','heading','pitch','roll']).every(key=>Number.isFinite(foe[key])),foe.kind)
   if(foe.spine)assert(foe.spine.every(Number.isFinite),'spine')
   if(foe.kind==='harvester'&&foe.state==='driving')nearest=Math.min(nearest,Math.hypot(foe.x-ride.x,foe.z-ride.z))
  }
  for(const e of mission.drain())log.push({...e,time:mission.time})
 }
 return {ride,mission,log,nearest}
}
// The same story at every frame rate, with matching times.
function same(name,runs,spread){
 const story=r=>r.log.map(e=>e.type).join(' ')
 for(const r of runs){
  assert.equal(story(r),story(runs[0]),name)
  assert.equal(r.mission.stars,runs[0].mission.stars,name)
  assert.equal(r.mission.health,runs[0].mission.health,name)
  r.log.forEach((e,i)=>assert(Math.abs(e.time-runs[0].log[i].time)<spread,name+' '+e.type+' '+e.time+' vs '+runs[0].log[i].time))
 }
 return runs[0].mission
}
const summary={}
// Level 1 can be won with every star, whichever side the crossing one takes.
for(const side of [.2,.7]){
 const m=same('chase',rates.map(fps=>run(0,fps,autopilot,()=>side)),.35)
 assert.equal(m.state,'won')
 assert.equal(m.stars,3)
 summary['won '+side]=m.time
}
{
 const m=same('idle',rates.map(fps=>run(0,fps,()=>({}))),.05)
 assert.equal(m.state,'lost')
 assert.equal(m.hits,0)
 summary.idle=m.time
}
// Full throttle without steering gets the first one only.
{
 const m=same('straight',rates.map(fps=>run(0,fps,()=>({gas:true}))),.05)
 assert.equal(m.state,'lost')
 assert.equal(m.hits,1)
}
// A replacement gives a second chance: miss the first, then win.
{
 const m=same('late',rates.map(fps=>run(0,fps,(ride,e,mission)=>mission.time<21?{}:autopilot(ride,e))),.35)
 assert.equal(m.state,'won')
 assert.equal(m.health,1)
}
// Passing underneath does not count, and says so.
for(const fps of rates){
 const r=run(0,fps,(ride,e)=>({...autopilot(ride,e),dive:true}),()=>.7,9)
 assert(r.nearest<4)
 assert.equal(r.mission.hits,0)
 assert.match(r.mission.notice,/Surface/)
}
// Neither does flying over.
{
 const ride=new Ride(()=>0),m=new Mission(0,{terrain:()=>0,random:()=>.7})
 m.advance(3,ride,{})
 const foe=m.encounter.foes[0]
 ride.x=foe.x;ride.z=foe.z;ride.height=7;ride.flying=true
 m.advance(1/60,ride,{})
 assert.equal(m.hits,0)
 assert.match(m.notice,/high/)
 ride.height=0;ride.climb=0;ride.flying=false
 m.advance(1/60,ride,{})
 assert.equal(m.hits,1)
}
// Level 2. The pilots are made fresh for every run, since hunter remembers.
const types=m=>m.drain().map(e=>e.type)
// A low pass waits, in tenths of a second, for ground a jump can work on, so
// times may drift a little more between frame rates than in Level 1.
const level2=(name,make,spread=.75)=>same(name,rates.map(fps=>{const pilot=make();return run(1,fps,(r,e,m)=>pilot(r,e,m))}),spread)
// A human-like rider who sees each prompt late wins with every star.
for(const delay of [.25,.7]){
 const m=level2('hunted '+delay,()=>hunter(delay))
 assert.equal(m.state,'won')
 assert.equal(m.stars,3)
 summary['hunted '+delay]=m.time
}
// Never diving: every rocket lands and each hit means another run, not a pass.
{
 const m=level2('never dive',()=>{const p=hunter(.5);return (r,e,m)=>({...p(r,e,m),dive:false})})
 assert.equal(m.state,'lost')
 assert.equal(m.health,0)
 assert.equal(m.encounter.misses,0)
}
// Always diving: nothing hits, but nothing is caught either.
{
 const m=level2('always dive',()=>{const p=hunter(.5);return (r,e,m)=>({...p(r,e,m),dive:true,rise:false})})
 assert.equal(m.state,'lost')
 assert.equal(m.hits,0)
 assert.equal(m.encounter.misses,missLimit)
 assert.equal(m.health,m.level.health)
 assert.match(m.task,/Missed 6 of 6/)
}
// Idling at a standstill still ends the level.
{
 const m=level2('idle',()=>()=>({}),.05)
 assert.equal(m.state,'lost')
 assert.equal(m.hits,0)
 summary['hunted idle']=m.time
}
// The aim leads a steady turn as well as a straight line.
for(const fps of rates){
 const ride=new Ride(terrain),m=new Mission(1,{terrain,random:()=>.7})
 m.encounter.count=1
 let blast=null
 for(let i=0;i<30*fps&&!blast;i++){
  m.advance(1/fps,ride,{gas:true,left:true})
  if(types(m).includes('blast'))blast=m
 }
 assert(blast,'no rocket')
 assert.equal(m.health,m.level.health-1)
}
// A dive started on the prompt goes under in time, even late.
for(const fps of rates){
 const ride=new Ride(terrain),m=new Mission(1,{terrain,random:()=>.7}),pilot=hunter(.9)
 m.encounter.count=1
 let blast=false
 for(let i=0;i<30*fps&&!blast;i++){
  m.advance(1/fps,ride,pilot(ride,m.encounter,m))
  blast=types(m).includes('blast')
 }
 assert(blast)
 assert.equal(m.health,m.level.health)
}
// Wherever the low pass starts on the dunes, one tap on the prompt bites it.
{
 const results={}
 for(const delay of [.25,.7]){
  let bitten=0,tries=0
  for(let i=0;i<6;i++)for(let j=0;j<6;j++)for(let k=0;k<8;k++){
   const ride=new Ride(terrain),m=new Mission(1,{terrain,random:()=>.3}),e=m.encounter
   ride.x=i*256/6+3.1;ride.z=j*256/6+7.7;ride.heading=k*Math.PI/4+.2;ride.speed=19;ride.ground=ride.floor(ride.x,ride.z)
   m.state='playing';m.age=3
   e.spawn(ride,m)
   const foe=e.foes[0];foe.state='stalking';foe.t=1.2
   const seen=[];let tapped=null
   for(let s=0;s<8*60&&!m.hits&&!e.misses;s++){
    const now=ride.time
    seen.push({now,prompt:m.prompt})
    while(seen[1]?.now<=now-delay)seen.shift()
    if(seen[0].now<=now-delay&&seen[0].prompt==='Jump'&&tapped===null)tapped=now
    let turn=Math.atan2(foe.x-ride.x,foe.z-ride.z)-ride.heading
    turn=Math.atan2(Math.sin(turn),Math.cos(turn))
    m.advance(1/60,ride,{gas:true,left:turn>.05,right:turn<-.05,rise:tapped!==null&&now-tapped<.12})
   }
   tries++;bitten+=m.hits
  }
  results[delay]=bitten/tries
  assert(bitten/tries>=.97,'reach '+delay+': '+bitten+' of '+tries)
 }
 summary.reach=results
}
// Level 3. slayer follows the prompts late, by braking or steering.
const level3=(name,make,spread=.3)=>same(name,rates.map(fps=>run(2,fps,make())),spread)
for(const [delay,style] of [[.25,'brake'],[.7,'brake'],[.25,'steer'],[.7,'steer']]){
 const m=level3('rival '+style+' '+delay,()=>slayer(delay,style))
 assert.equal(m.state,'won')
 assert.equal(m.stars,3)
 summary['rival '+style+' '+delay]=m.time
}
// It works from anywhere, whichever way the worm faces and whatever side the
// rival comes from first.
{
 let runs=0,stars=0
 for(let i=0;i<10;i++)for(const delay of [.25,.7])for(const style of ['brake','steer']){
  const {mission:m}=run(2,60,slayer(delay,style),()=>i%2?.2:.7,150,{x:i*37.1,z:i*53.3,heading:i*Math.PI/5+.1})
  assert.equal(m.state,'won','rival '+[i,delay,style])
  runs++;stars+=m.stars
 }
 summary['rival stars']=stars/runs
 assert(stars/runs>2.5)
}
// Straight on at full throttle: the first crossing pays, the rest do not.
{
 const m=level3('rival straight',()=>()=>({gas:true}))
 assert.equal(m.state,'lost')
 assert.equal(m.hits,1)
 assert.equal(m.health,0)
}
// Always diving goes under the rival, but not under the shockwaves.
{
 const m=level3('rival dive',()=>{const p=slayer(.5);return (r,e,m)=>({...p(r,e,m),dive:true,rise:false})})
 assert.equal(m.state,'lost')
 assert.equal(m.hits,0)
}
// Aiming for the mouth on every crossing.
{
 const ram=()=>{
  const p=slayer(.4)
  return (r,e,m)=>{
   const keys={gas:true,rise:p(r,e,m).rise},ahead=e.rival.state==='crossing'&&!e.result&&e.forecast(e.rival,r)
   if(!ahead||Math.abs(ahead.ring-1)<1.5)return keys
   const behind=ahead.ring<1,left=(ahead.turn==='left')===behind
   return {...keys,left,right:!left}
  }
 }
 const m=level3('rival mouth',ram)
 assert.equal(m.state,'lost')
 assert.equal(m.hits,0)
 assert.equal(m.health,0)
}
// At a standstill, or too slow, it says so and runs out of crossings.
for(const [name,make] of [['idle',()=>()=>({})],['slow',()=>r=>({gas:r.speed<cruising-4})]]){
 let told=false
 const m=level3('rival '+name,()=>{const p=make();return (r,e,m)=>{told||=m.prompt==='Ride faster';return p(r)}})
 assert(told)
 assert.equal(m.state,'lost')
 assert.equal(m.encounter.count,crossingLimit)
 assert.equal(m.health,m.level.health)
 assert.match(m.task,/8 of 8/)
 summary['rival '+name]=m.time
}
// Put a worm at cruising speed anywhere just before crossing n.
function approach(n,at,random=()=>.7){
 const ride=place({speed:19,...at}),m=new Mission(2,{terrain,random}),e=m.encounter
 m.state='playing';m.age=3;e.shown=true;e.count=n-1
 return {ride,m,e}
}
const until=(s,test,keys={gas:true})=>{for(let i=0;i<20*90&&!test(s.e);i++)s.m.advance(1/90,s.ride,keys);assert(test(s.e))}
// Only a surfaced worm scores, and only once in a crossing.
{
 const flank=ride=>{
  const s=approach(1,{});until(s,e=>e.rival.state==='crossing'&&e.rival.t>2.6)
  const k=15*4,p=s.e.spine
  s.ride.x=p[k];s.ride.z=p[k+2];s.ride.ground=s.ride.floor(s.ride.x,s.ride.z)
  Object.assign(s.ride,ride);s.m.drain()
  return s
 }
 for(const [name,ride,hits] of [['over',{height:9.5,flying:true},0],['under',{height:-2.2,charge:1},0],['on',{height:0},1]]){
  const {m,e,ride:r}=flank(ride)
  e.step(1/90,r,m)
  assert.equal(m.hits,hits,name)
  assert.equal(m.health,4,name)
  for(let i=0;i<30;i++)e.step(1/90,r,m)
  assert(m.hits<=1,name)
 }
}
// Crossing 2 for a rider who ignores the prompts: any plain brake or turn to
// the trailing side strikes the flank, early or late.
for(const wait of [.2,1])for(const [style,holds] of [['brake',[.6,1,1.5,2]],['steer',[.25,.45,.7]]])for(const hold of holds)for(let i=0;i<4;i++){
 const s=approach(2,{x:i*37.1,z:i*53.3,heading:i*1.7+.1},()=>i%2?.2:.7),{ride,m,e}=s
 for(let t=0;t<12*60&&!e.result;t++){
  const now=e.rival.t,on=e.rival.state==='crossing'&&now>wait&&now<wait+hold
  m.advance(1/60,ride,on?style==='brake'?{brake:true}:{gas:true,left:e.side>0,right:e.side<0}:{gas:true})
 }
 assert.equal(e.result,'strike',[style,wait,hold,i].join(' '))
}
// The mouth costs one health, once, and no wound.
{
 const s=approach(2,{});until(s,e=>e.result)
 assert.equal(s.e.result,'bitten')
 for(let i=0;i<120;i++)s.m.advance(1/60,s.ride,{gas:true})
 assert.deepEqual([s.m.health,s.m.hits],[3,0])
}
// The shockwave catches a worm on the sand or under it, but not one in the air.
for(const [keys,health] of [[{gas:true},3],[{gas:true,dive:true},3]]){
 const s=approach(3,{});until(s,e=>e.result,keys)
 assert.equal(s.e.result,'shocked')
 assert.equal(s.m.health,health)
}
// Across the dunes: the body never kinks, pops, floats or shows its tail, the
// band is up when it counts, and a prompt followed late still strikes.
{
 const results={},p=(e,i)=>[e.spine[i*4],e.spine[i*4+1],e.spine[i*4+2]],over=([x,y,z])=>y-terrain(x,z)
 let bend=Infinity
 for(const [n,delay] of [[1,.4],[2,.7],[3,.25],[3,.7]]){
  let struck=0,tries=0
  for(let i=0;i<5;i++)for(let j=0;j<5;j++)for(let k=0;k<2;k++){
   const at={x:i*51.2+3.1,z:j*51.2+7.7,heading:k*2.6+i+2*j},s=approach(n,at,()=>k?.2:.7),{ride,m,e}=s,fly=slayer(delay)
   let last=null,seen=''
   for(let t=0;t<14*60&&!(e.result&&e.rival.state==='under');t++){
    m.advance(1/60,ride,fly(ride,e,m))
    if(e.result&&!seen){
     seen=e.result
     if(seen==='strike')for(let r=band.from;r<=band.to;r++)assert(over(p(e,r))>-1.2,'band under the sand')
    }
    if(!e.rival.visible){last=null;continue}
    const body=Array.from({length:40},(_,r)=>p(e,r))
    assert(over(body[39])<-4,'tail out')
    body.forEach((a,r)=>{
     const high=over(a)
     assert(high<3.6,'floating '+high)
     if(last&&high>-3)assert(Math.hypot(...a.map((v,q)=>v-last[r][q]))<1.4,'popped')
     if(!r||r===39||high<-4)return
     const u=a.map((v,q)=>v-body[r-1][q]),v=body[r+1].map((v,q)=>v-a[q]),lu=Math.hypot(...u),lv=Math.hypot(...v)
     assert(Math.abs(lu-1)<.4,'spacing '+lu)
     bend=Math.min(bend,(lu+lv)/2/Math.max(1e-6,Math.acos(Math.min(1,(u[0]*v[0]+u[1]*v[1]+u[2]*v[2])/lu/lv))))
    })
    last=body
   }
   tries++;struck+=seen==='strike'
  }
  results[n+' '+delay]=struck/tries
  assert(struck/tries>=.96,'crossing '+n+' '+delay+': '+struck+' of '+tries)
 }
 assert(bend>3,'bend '+bend)
 summary.crossings=results;summary.bend=bend
}
// Nothing new turns up once a level is lost.
{
 const ride=new Ride(terrain),m=new Mission(0,{terrain,random:()=>.7})
 m.encounter.wave=2
 let lost=false
 for(let i=0;i<60*60&&!m.done;i++){
  m.advance(1/60,ride,{})
  const seen=types(m)
  assert(!lost||!seen.includes('rise'))
  lost||=m.state==='lost'
 }
 assert(lost)
}
// The rebound of a dive is not a jump, so it never bites.
for(const fps of rates){
 const p=()=>{const h=hunter(.25);return (r,e,m)=>({...h(r,e,m),rise:false,dive:m.prompt!=='Jump'})}
 const {mission:m}=run(1,fps,p())
 assert.equal(m.state,'lost')
 assert.equal(m.hits,0)
}
// Waiting first must not shorten the warning of the attack that follows.
for(const fps of rates){
 const ride=new Ride(terrain),m=new Mission(2,{terrain,random:()=>.7})
 let ridge=0,turn=0
 for(let i=0;i<40*fps&&!turn;i++){
  m.advance(1/fps,ride,{gas:i>25*fps})
  const seen=types(m)
  if(seen.includes('ridge'))ridge=m.time
  if(seen.includes('turn'))turn=m.time
 }
 assert(turn-ridge>1.6,'warned for '+(turn-ridge))
}
// Holding Jump does not ride out the shockwave. Letting go to drop does.
for(const fps of rates){
 assert.equal(run(2,fps,()=>({gas:true,rise:true})).mission.state,'lost')
 const s=approach(3,{})
 let shut=0
 for(let i=0;i<20*fps&&!s.e.result;i++){
  if(s.m.prompt==='Let go to drop'&&!shut)shut=i+.3*fps
  s.m.advance(1/fps,s.ride,{gas:true,rise:!shut||i<shut})
 }
 assert(shut);assert.notEqual(s.e.result,'shocked')
}
// Only the pale skin counts, however wide the worm swings behind the mouth.
for(let from=0;from<3;from+=.25)for(const hold of [.3,.45,.8,1.2]){
 const {ride,m,e}=approach(1,{})
 for(let i=0;i<14*60&&!e.result;i++){
  const t=e.rival.state==='crossing'?e.rival.t-from:-1,on=t>0&&t<hold
  m.advance(1/60,ride,{gas:true,left:on&&e.side>0,right:on&&e.side<0})
 }
 if(e.result==='strike')assert(e.ring>=band.from-1&&e.ring<=band.to+1,'struck ring '+e.ring)
}
console.log('Enemies passed',summary)
