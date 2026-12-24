import score from './audio/score.mp3'
import wind from './audio/wind.mp3'
import air from './audio/air.mp3'
import ground from './audio/ground.mp3'
import grit from './audio/grit.mp3'
import call from './audio/call.mp3'
import dive from './audio/dive.mp3'
import launch from './audio/launch.mp3'
import impact from './audio/impact.mp3'
import {maxSpeed} from './ride.mjs'
import {decode} from './bytes.js'

const tracks={score,wind,air,ground,grit,call,dive,launch,impact}
const preferencesKey='crossing.sound.v1'

// Unpack one clip per task after the first frame, ready for the first ride.
const clips={}
let warming
const warm=()=>warming??=(async()=>{
 for(const key in tracks){
  await new Promise(done=>setTimeout(done))
  clips[key]=decode(tracks[key]).buffer
 }
})()

// Overlap the ends of the field recordings. A loop now wraps between
// adjacent samples of the original, even with decoder padding.
function crossfade(ctx){
 const overlap=Math.round(ctx.sampleRate*.85)
 const fall=new Float64Array(overlap),rise=new Float64Array(overlap)
 for(let i=0;i<overlap;i++){
  const t=i/overlap*Math.PI/2
  fall[i]=Math.cos(t);rise[i]=Math.sin(t)
 }
 return {overlap,fall,rise}
}
function seamless(ctx,clip,{overlap,fall,rise}){
 const length=clip.length-overlap
 const out=ctx.createBuffer(clip.numberOfChannels,length,clip.sampleRate)
 for(let ch=0;ch<clip.numberOfChannels;ch++){
  const src=clip.getChannelData(ch),dst=out.getChannelData(ch)
  dst.set(src.subarray(overlap))
  for(let i=0;i<overlap;i++)dst[length-overlap+i]=src[length+i]*fall[i]+src[i]*rise[i]
 }
 return out
}
const move=(param,value,time,smoothing=.08)=>param.setTargetAtTime(value,time,smoothing)

class Mix {
 constructor(ctx,buffers){
  this.ctx=ctx
  this.buffers=buffers
  const limiter=ctx.createDynamicsCompressor()
  limiter.threshold.value=-7;limiter.knee.value=6;limiter.ratio.value=12
  limiter.attack.value=.004;limiter.release.value=.18
  limiter.connect(ctx.destination)
  const gain=(dest)=>{
   const node=ctx.createGain()
   node.gain.value=0;node.connect(dest)
   return node
  }
  this.master=gain(limiter)
  this.music=gain(this.master)
  this.effects=gain(this.master)
  this.lowpass=ctx.createBiquadFilter()
  this.lowpass.frequency.value=19000
  this.lowpass.Q.value=-3
  this.lowpass.connect(this.effects)
  this.pan=ctx.createStereoPanner()
  this.pan.connect(this.lowpass)
  this.loops={}
  const fade=crossfade(ctx)
  this.shots=new Set()
  for(const key of ['score','wind','air','ground','grit']){
   const node=gain(key==='score'?this.music:key==='grit'?this.pan:this.lowpass)
   const source=ctx.createBufferSource()
   source.buffer=key==='score'?buffers.score:seamless(ctx,buffers[key],fade)
   source.loop=true
   source.connect(node)
   source.start()
   this.loops[key]={gain:node.gain,rate:source.playbackRate}
  }
  this.reset()
 }
 reset(){
  for(const {source,level} of this.shots){
   move(level.gain,0,this.ctx.currentTime,.01)
   source.stop(this.ctx.currentTime+.06)
  }
  this.launches=this.dives=this.landings=0
  this.lastCall=this.lastLaunch=this.lastDive=-10
  this.firstRun=true
 }
 volume(settings){
  const now=this.ctx.currentTime
  move(this.master.gain,settings.muted?0:.95,now,.013)
  move(this.music.gain,settings.music/100,now,.025)
  move(this.effects.gain,settings.effects/100,now,.025)
 }
 shot(name,amount,rate=1){
  const source=this.ctx.createBufferSource(),level=this.ctx.createGain()
  source.buffer=this.buffers[name]
  source.playbackRate.value=rate
  level.gain.value=amount
  source.connect(level).connect(this.effects)
  const item={source,level}
  this.shots.add(item)
  source.onended=()=>this.shots.delete(item)
  source.start(this.ctx.currentTime)
 }
 update(ride,mode){
  const t=this.ctx.currentTime,speed=ride.speed/maxSpeed
  const depth=Math.max(0,-ride.lift),aloft=Math.max(ride.air,Math.max(0,ride.lift)*.63)
  const contact=1-aloft*.92,turn=Math.abs(ride.steer)
  const near=mode===1?1.15:mode===3?.76:1
  const {score,wind,ground,air,grit}=this.loops
  move(this.lowpass.frequency,19000/(1+depth*14),t,.11)
  move(this.pan.pan,ride.steer*.56,t,.14)
  move(wind.gain,.32+.11*speed,t)
  move(air.gain,(.08+.45*speed+.44*aloft)*(1-depth*.7),t)
  move(air.rate,.8+.36*speed+.09*aloft,t,.18)
  move(ground.gain,near*(.09+speed*.58+.36*depth+.42*ride.impact)*contact,t)
  move(ground.rate,.66+.46*speed-.11*depth,t,.16)
  move(grit.gain,near*(.25+turn*.19+.37*depth)*speed*contact,t)
  move(grit.rate,.64+.49*speed,t,.13)
  move(score.gain,1.05+.15*speed-.19*ride.impact-.15*depth,t,.24)
  if(ride.dives!==this.dives&&t-this.lastDive>.42){
   this.shot('dive',.73+.21*speed,1.03-.12*speed)
   this.lastDive=t
  }
  if(ride.launches!==this.launches&&t-this.lastLaunch>.29){
   this.shot('launch',.55+.3*speed,.92+.13*speed-.07*depth)
   this.lastLaunch=t
   if(t-this.lastCall>6){
    this.shot('call',.73,.92)
    this.lastCall=t
   }
  }
  if(ride.landings!==this.landings)this.shot('impact',.64+ride.shock*.55,1.07-.26*ride.shock-.04*(ride.landings%3))
  if(this.firstRun&&speed>.12){
   if(t-this.lastCall>3){this.shot('call',.44,.83);this.lastCall=t}
   this.firstRun=false
  }
  this.dives=ride.dives;this.launches=ride.launches;this.landings=ride.landings
 }
}

export function gameSound(){
 const button=document.querySelector('#sound')
 const settings={music:70,effects:85,muted:false}
 try{
  const saved=JSON.parse(localStorage.getItem(preferencesKey))
  for(const key of ['music','effects'])if(saved?.[key]>=0&&saved[key]<=100)settings[key]=Number(saved[key])
  settings.muted=saved?.muted===true
 }catch{} // Storage can be disabled for local files.
 let ctx,mix,paused=false,failed=false
 function reflect(save=true){
  const off=settings.muted||(!settings.music&&!settings.effects)
  button.classList.toggle('silent',off)
  button.title=off?'Enable sound (M)':'Mute sound (M)'
  button.setAttribute('aria-label',button.title)
  for(const key of ['music','effects']){
   document.querySelector('#'+key).value=settings[key]
   document.querySelector('#'+key+'Value').textContent=settings[key]+'%'
  }
  mix?.volume(settings)
  if(save)try{localStorage.setItem(preferencesKey,JSON.stringify(settings))}catch{}
 }
 function fail(error){
  failed=true
  button.disabled=true
  button.title='Audio unavailable'
  button.setAttribute('aria-label',button.title)
  button.classList.add('silent')
  button.dataset.status='failed'
  console.warn('Audio unavailable',error)
 }
 // Unlock synchronously on the first rider gesture. Loading never blocks a frame.
 function unlock(){
  if(paused||failed||settings.muted||ctx?.state==='running')return
  try{
   if(!ctx){
    ctx=new AudioContext()
    button.dataset.status='loading'
    warm().then(()=>Promise.all(Object.entries(clips).map(async ([key,buffer])=>[
     key,await ctx.decodeAudioData(buffer)
    ]))).then(entries=>{
     mix=new Mix(ctx,Object.fromEntries(entries))
     mix.volume(settings)
     button.dataset.status='ready'
    }).catch(fail)
   }
   if(ctx.state!=='running')ctx.resume().catch(fail)
  }catch(error){fail(error)}
 }
 function toggle(){
  if(!settings.music&&!settings.effects){
   settings.music=70;settings.effects=85;settings.muted=false
  }else settings.muted=!settings.muted
  reflect()
  unlock()
 }
 button.onclick=toggle
 for(const key of ['music','effects']){
  document.querySelector('#'+key).oninput=e=>{
   settings[key]=Number(e.target.value)
   if(settings[key])settings.muted=false
   reflect()
  }
 }
 reflect(false)
 return {
  unlock,toggle,warm,
  update:(ride,mode)=>mix?.update(ride,mode),
  shot:(...args)=>mix?.shot(...args),
  reset:()=>mix?.reset(),
  pause(active){
   paused=active
   if(active)ctx?.suspend().catch(fail)
   else unlock()
  }
 }
}
