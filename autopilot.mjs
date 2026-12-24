// A plain rider for the tests: chase the easiest target at full throttle.
// Self-contained, because check.mjs also runs it inside the page.
export function autopilot(ride,encounter){
 let best=null
 for(const foe of encounter.foes){
  if(!foe.marked)continue
  let time=0,turn=0
  // Aim where the target will be on arrival.
  for(let i=0;i<3;i++){
   const x=foe.x+Math.sin(foe.heading)*foe.speed*time-ride.x
   const z=foe.z+Math.cos(foe.heading)*foe.speed*time-ride.z
   turn=Math.atan2(x,z)-ride.heading
   turn=Math.atan2(Math.sin(turn),Math.cos(turn))
   time=Math.hypot(x,z)/19+Math.abs(turn)
  }
  if(!best||time<best.time)best={time,turn,near:Math.hypot(foe.x-ride.x,foe.z-ride.z)<32}
 }
 if(!best)return {gas:true}
 // Slow down for a target inside the turning circle.
 const tight=best.near&&Math.abs(best.turn)>.8&&ride.speed>8
 return {gas:!tight,brake:tight,left:best.turn>.05,right:best.turn<-.05}
}
// A rider with human reactions for Level 2: it sees each prompt delay seconds
// late, holds Dive while told to, taps Jump and steers for the ornithopter.
// Also self-contained. Call it once per run, since it remembers the prompts.
export function hunter(delay=.5){
 const seen=[]
 let tapped=-Infinity
 return (ride,encounter,mission)=>{
  const now=ride.time
  seen.push({now,prompt:mission.prompt})
  while(seen.length>1&&seen[1].now<=now-delay)seen.shift()
  const prompt=seen[0].now<=now-delay?seen[0].prompt:''
  const foe=encounter.foes.find(foe=>foe.kind==='thopter'&&foe.marked)
  let turn=0
  if(foe){
   turn=Math.atan2(foe.x-ride.x,foe.z-ride.z)-ride.heading
   turn=Math.atan2(Math.sin(turn),Math.cos(turn))
  }
  if(prompt==='Jump'&&!ride.flying&&now-tapped>.4)tapped=now
  return {gas:true,left:turn>.05,right:turn<-.05,dive:prompt==='Dive',rise:now-tapped<.12}
 }
}
// A rider for Level 3, also late by delay: straight on at full throttle, a tap
// on Jump when told to, and out of the way of the mouth when warned. style
// chooses how: brake, or steer behind it and straighten out.
export function slayer(delay=.5,style='brake'){
 const seen=[]
 let tapped=-Infinity
 return (ride,encounter,mission)=>{
  const now=ride.time
  seen.push({now,prompt:mission.prompt})
  while(seen.length>1&&seen[1].now<=now-delay)seen.shift()
  const prompt=seen[0].now<=now-delay?seen[0].prompt:''
  if(prompt==='Jump'&&!ride.flying&&now-tapped>1)tapped=now
  const warned=prompt.startsWith('Mouth'),brake=warned&&style==='brake',turn=warned&&style==='steer'
  return {gas:!brake,brake,left:turn&&prompt.endsWith('left'),right:turn&&prompt.endsWith('right'),rise:now-tapped<.12}
 }
}
