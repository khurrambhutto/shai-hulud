import {SpiceRun,Hunted,OldOne} from './enemies.mjs'
// Level data, the mission state machine and saved progress. No DOM, no Three.js.
//
// ready: false shows a level as coming soon and refuses to start it.
// encounter: the class from enemies.mjs that runs the level.
// health: what the player can lose before the level is lost, with its HUD label.
// outro: seconds before the results of a win, where the usual ones are too few.
// par: the third star. The first is for winning, the second for full health.
export const levels=[
 {
  id:'spice',name:'Spice Run',ready:true,encounter:SpiceRun,
  brief:'Ram 4 harvesters before they get away.',
  task:'Ram the harvesters',goal:4,
  health:2,healthName:'Escapes left',
  won:'The spice is yours',
  flawless:'No harvester escaped',
  par:{name:'Finished within 30 seconds',met:m=>m.time<=30}
 },
 {
  id:'hunted',name:'Hunted',ready:true,encounter:Hunted,
  brief:'Bring down 3 ornithopters.',
  task:'Bring down the ornithopters',goal:3,
  health:4,healthName:'Health',
  won:'The sky is clear',
  flawless:'No damage taken',
  par:{name:'Every pass caught',met:m=>m.encounter.misses===0}
 },
 {
  id:'rival',name:'The Old One',ready:true,encounter:OldOne,
  brief:'Strike the pale flank of a rival worm 3 times.',
  task:'Strike the pale flank',goal:3,
  health:4,healthName:'Health',
  won:'The desert has one master',outro:4.8,
  flawless:'No damage taken',
  par:{name:'Won in 4 crossings',met:m=>m.encounter.count<=4}
 }
]
const intro=2.5,outro=2.4,immunity=1.5

export class Mission {
 constructor(index,{terrain,random=Math.random}){
  this.index=index
  this.level=levels[index]
  this.state='intro'
  // time counts play only. age also runs through the intro and the ending.
  this.time=this.age=this.ending=this.safe=0
  this.hits=0
  this.health=this.level.health
  this.task=this.level.task
  this.reason=''
  // prompt is what to do right now. The encounter sets it on every step.
  this.prompt=this.notice='';this.noticeLeft=0
  this.events=[]
  this.encounter=new this.level.encounter({terrain,random})
  this.say(this.level.brief,intro+1.5)
 }
 get live(){return this.state==='intro'||this.state==='playing'}
 get done(){return !this.live&&this.ending>=this.outro}
 // A level can take longer to show how it was won.
 get outro(){return this.state==='won'&&this.level.outro||outro}
 get stars(){return this.state==='won'?this.earned.filter(Boolean).length:0}
 get earned(){return [this.state==='won',this.health===this.level.health,this.level.par.met(this)]}
 get message(){return this.prompt||(this.noticeLeft>0?this.notice:'')}
 // Move the worm and its enemies in lockstep. These are the same substeps
 // Ride takes by itself, so riding feels no different in a mission.
 advance(dt,ride,keys){
  while(dt>1e-9){
   const h=Math.min(dt,1/90)
   dt-=h
   ride.advance(h,keys)
   if(keys.hook)keys={...keys,hook:0}
   this.step(h,ride)
  }
 }
 step(h,ride){
  this.age+=h
  if(this.state==='playing')this.time+=h
  else if(!this.live)this.ending+=h
  else if(this.age>=intro)this.state='playing'
  this.safe=Math.max(0,this.safe-h)
  this.noticeLeft=Math.max(0,this.noticeLeft-h)
  this.prompt=''
  this.encounter.step(h,ride,this)
  if(!this.live)this.prompt=''
 }
 // The encounter reports through these. All of them stop counting at the end.
 say(text,seconds=2){this.notice=text;this.noticeLeft=seconds}
 emit(type,at){this.events.push({type,x:at?.x,y:at?.y,z:at?.z})}
 score(at){
  if(!this.live)return
  this.hits++;this.emit('score',at)
  if(this.hits>=this.level.goal)this.end('won',this.level.won)
 }
 // A blow to the worm. Returns false during the immunity after the last one.
 hurt(reason,at){
  if(!this.live||this.safe>0)return false
  this.safe=immunity
  this.emit('hurt',at);this.spend(reason)
  return true
 }
 // Lose health without a blow, such as a target getting away.
 miss(reason,at){
  if(!this.live)return
  this.emit('miss',at);this.spend(reason)
 }
 spend(reason){
  this.health--
  if(this.health<=0)this.end('lost',reason)
 }
 lose(reason){if(this.live)this.end('lost',reason)}
 end(state,reason){
  this.state=state;this.reason=reason
  this.emit(state);this.say(reason,this.outro)
 }
 // Events since the last call, for effects and sound.
 drain(){return this.events.splice(0)}
}

const progressKey='crossing.progress.v1'
// Takes a function because reading localStorage itself can throw.
export class Progress {
 constructor(storage){
  this.storage=storage
  this.stars=this.load()
 }
 // Levels are won in order, so nothing counts after the first gap.
 load(){
  let stars=[]
  try{stars=JSON.parse(this.storage().getItem(progressKey)).stars}catch{} // Storage can be disabled for local files.
  let open=Array.isArray(stars)
  return levels.map((_,i)=>(open&&=[1,2,3].includes(stars[i]))?stars[i]:0)
 }
 status(i){
  if(!levels[i])return 'none'
  if(i&&!this.stars[i-1])return 'locked'
  return levels[i].ready?'open':'soon'
 }
 record(mission){
  const {index,stars}=mission
  // Another tab may have saved since.
  this.stars=this.load().map((n,i)=>Math.max(n,this.stars[i]))
  if(stars<=this.stars[index])return
  this.stars[index]=stars
  try{this.storage().setItem(progressKey,JSON.stringify({stars:this.stars}))}catch{}
 }
}
