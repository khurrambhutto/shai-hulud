import {chromium} from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {autopilot,hunter,slayer} from './autopilot.mjs'
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--use-angle=gl','--enable-gpu','--ozone-platform=x11','--ignore-gpu-blocklist']})
const width=Number(process.env.WIDTH||896),height=Number(process.env.HEIGHT||504)
const record=process.argv.includes('--record'),touch=process.argv.includes('--touch')
const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?2:1})
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
page.setDefaultTimeout(8000)
// Use the same audio graph in both modes. The recorder renders the scheduled
// gains and events on a video-frame clock, independent of GPU render speed.
if(!record)await page.addInitScript(()=>{
 window.AudioContext=class extends AudioContext {
  constructor(){
   super()
   window.liveAudio=this
  }
  createDynamicsCompressor(){
   const output=super.createDynamicsCompressor()
   const probe=this.createAnalyser()
   output.connect(probe)
   window.peak=()=>{
    const samples=new Float32Array(probe.fftSize)
    probe.getFloatTimeDomainData(samples)
    return Math.max(...samples.map(Math.abs))
   }
   return output
  }
 }
})
if(record)await page.addInitScript(()=>{
 window.videoTime=0
 window.AudioContext=class extends OfflineAudioContext {
  constructor(){
   super(2,48000*11,48000)
   window.captureAudio=this
  }
  get currentTime(){return window.videoTime}
  resume(){return Promise.resolve()}
 }
 window.renderMix=async()=>{
  const mix=await window.captureAudio.startRendering()
  const pcm=new Int16Array(mix.length*2)
  for(let c=0;c<2;c++){
   const data=mix.getChannelData(c)
   for(let i=0;i<data.length;i++)pcm[2*i+c]=Math.round(32767*Math.max(-1,Math.min(1,data[i])))
  }
  const bytes=new Uint8Array(pcm.buffer)
  let str=''
  for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(str)
 }
 let frames=[]
 window.requestAnimationFrame=f=>frames.push(f)
 window.stepFrame=(i)=>{
  window.videoTime=i/24
  if(!i)window.start=performance.now()-1000/24
  const calls=frames;frames=[]
  for(const cb of calls)cb(window.start+i*1000/24)
  return document.querySelector('canvas').toDataURL('image/jpeg',.95)
 }
})
// The game hands over its ride and mission only when this exists beforehand.
await page.addInitScript(()=>{window.duneTest=game=>{window.game=game}})
try{
await page.goto(process.env.GAME_URL||'file://'+process.cwd()+'/index.html')
const shot=async name=>{if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+name+'.jpg'})}
// Play a mission at full speed with the autopilot, or idle, until it has enough
// hits, until holds or it ends. The page then catches up on its own clock.
// Level 2 takes the hunter, which follows the prompts, and nodive never dives.
// Level 3 takes the slayer, and straight only holds the throttle.
const play=(seconds,{idle=false,hits=Infinity,pilot='autopilot',until='false'}={})=>page.evaluate(({source,seconds,idle,hits,pilot,until})=>{
 const {ride,mission}=window.game,made=(0,eval)('('+source+')'),stop=new Function('m','return '+until)
 const human=pilot==='autopilot'?made:made(.5),fly=pilot==='nodive'?(r,e,m)=>({...human(r,e,m),dive:false}):pilot==='straight'?()=>({gas:true}):human
 for(let t=0;t<seconds&&!mission.done&&mission.hits<hits&&!stop(mission);t+=1/60)mission.advance(1/60,ride,idle?{}:fly(ride,mission.encounter,mission))
},{source:({autopilot,slayer,straight:slayer}[pilot]??hunter).toString(),seconds,idle,hits,pilot,until})
const text=selector=>page.textContent(selector)
const card=level=>page.locator('[data-level="'+level+'"]')
const saved=()=>page.evaluate(()=>localStorage.getItem('crossing.progress.v1'))
// Every visible one of these must sit inside the window without overlapping.
const clear=async(selector,size,least=0)=>{
 const rects=await page.locator(selector).evaluateAll(els=>els.filter(e=>e.offsetParent).map(e=>e.getBoundingClientRect().toJSON()))
 for(const [i,r] of rects.entries()){
  assert(r.width>=least&&r.height>=least)
  assert(r.left>=0&&r.top>=0&&r.right<=size.width&&r.bottom<=size.height,JSON.stringify(r))
  for(const other of rects.slice(0,i))
   assert(other.left>=r.right||other.right<=r.left||other.bottom<=r.top||other.top>=r.bottom,'overlap in '+selector)
 }
 return rects.length
}
if(record){
 await page.evaluate(()=>document.querySelector('#free').click())
 const transitions={0:'+w',17:'+d',34:'-d',42:'+Space',45:'-Space',56:'-w',59:'c',
  61:'+a',78:'-a',85:'c',88:'+Shift',108:'-Shift',109:'+Space',114:'-Space',
  152:'c',162:'+d',178:'-d',180:'+Space',184:'-Space',205:'c',247:'c',250:'+s'}
 for(let i=0;i<264;i++){
  const key=transitions[i]
  if(key==='c')await page.keyboard.press('c')
  else if(key)await page.keyboard[key[0]==='+'?'down':'up'](key.slice(1))
  if(!i)await page.waitForFunction(()=>document.querySelector('#sound').dataset.status==='ready',null,{polling:50})
  const data=await page.evaluate(i=>window.stepFrame(i),i)
  fs.writeFileSync(process.env.PREFIX+i+'.jpg',Buffer.from(data.split(',')[1],'base64'))
 }
 const pcm=Buffer.from(await page.evaluate(()=>window.renderMix()),'base64')
 assert.equal(pcm.length,48000*11*4)
 fs.writeFileSync(process.env.PREFIX+'.pcm',pcm)
}else if(touch){
 const session=await page.context().newCDPSession(page)
 // page.screenshot would undo the emulated rotation.
 const shot=async name=>{
  if(!process.env.SHOTS)return
  const {data}=await session.send('Page.captureScreenshot',{format:'jpeg'})
  fs.writeFileSync(process.env.SHOTS+name+'.jpg',Buffer.from(data,'base64'))
 }
 const send=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
 const point=async(key,id=1)=>{
  const r=await page.locator('[data-control='+key+']').boundingBox()
  return {id,x:r.x+r.width/2,y:r.y+r.height/2}
 }
 const portrait={width:Math.min(width,height),height:Math.max(width,height)}
 const landscape={width:portrait.height,height:portrait.width}
 async function rotate(size){
  // Unlike setViewportSize, this also works in full screen.
  await session.send('Emulation.setDeviceMetricsOverride',{...size,deviceScaleFactor:2,mobile:true})
  if(size===portrait){
   await page.locator('#rotate').waitFor()
   assert.equal(await page.locator('canvas').isVisible(),false)
   assert.equal(await page.locator('.touch').isVisible(),false)
  }else{
   await page.locator('#rotate').waitFor({state:'hidden'})
   await page.waitForFunction(()=>{
    const {width,height}=document.querySelector('canvas')
    return width>height&&width*height<=800000
   })
  }
 }
 await rotate(portrait)
 await shot('rotate')
 await page.keyboard.press('w')
 await rotate(landscape)
 await page.locator('#title').waitFor()
 assert.equal(await page.locator('.touch').isVisible(),false)
 assert.equal(await clear('#title button',landscape,44),4)
 await shot('touch-title')
 await page.tap('#free')
 await page.locator('.touch').waitFor()
 assert.equal(await page.innerText('#speed'),'00')
 assert.equal(await page.locator('#hud').isVisible(),false)
 await shot('mobile')
 // Both thumb clusters must be reachable, leave the center open and
 // clear the edges even on short landscape viewports.
 const rects=await page.locator('header button:visible,.touch button').evaluateAll(
  buttons=>buttons.map(b=>b.getBoundingClientRect().toJSON()))
 assert.equal(rects.length,9)
 for(const [i,r] of rects.entries()){
  assert(r.width>=44&&r.height>=44)
  assert(r.left>=0&&r.top>=0&&r.right<=landscape.width&&r.bottom<=landscape.height)
  if(i>=3)assert(r.right<landscape.width*.4||r.left>landscape.width*.6)
  for(const other of rects.slice(0,i))
   assert(other.left>=r.right||other.right<=r.left||other.bottom<=r.top||other.top>=r.bottom)
 }
 const full=()=>page.evaluate(()=>!!document.fullscreenElement)
 assert.equal(await full(),false)
 const gas=await point('gas'),left=await point('left',2)
 await send('touchStart',gas,left)
 await page.waitForFunction(()=>Number(document.querySelector('#speed').textContent)>12&&document.querySelector('#heading').textContent!=='N 000°')
 await send('touchMove',await point('dive'),left)
 await page.waitForFunction(()=>document.querySelector('#state').textContent==='Diving')
 await send('touchMove',await point('rise'),left)
 await page.waitForFunction(()=>['Airborne','Breaching'].includes(document.querySelector('#state').textContent))
 await send('touchEnd')
 await page.waitForFunction(()=>document.querySelector('#sound').dataset.status==='ready'&&window.peak()>.001)
 assert.equal(await page.locator('.held').count(),0)
 await page.waitForFunction(()=>document.fullscreenElement)
 await shot('touch')
 await page.tap('#view')
 assert.equal(await page.innerText('#view'),'Rider')
 const {width:w,height:h}=landscape
 await send('touchStart',{id:1,x:w*.44,y:h/2},{id:2,x:w*.56,y:h/2})
 await send('touchMove',{id:1,x:w*.38,y:h/2},{id:2,x:w*.62,y:h/2})
 await send('touchEnd')
 await send('touchStart',gas)
 await page.locator('.held').waitFor()
 await rotate(portrait)
 await send('touchEnd')
 await page.waitForFunction(()=>window.liveAudio.state==='suspended')
 const distance=await page.innerText('#distance')
 await rotate(landscape)
 await page.locator('#resume').waitFor()
 assert.equal(await page.innerText('#distance'),distance)
 assert.equal(await page.locator('.held').count(),0)
 assert.equal(await page.locator('#menu kbd').first().isVisible(),false)
 assert(await page.locator('#menu').evaluate(el=>el.scrollHeight<=el.clientHeight+1))
 await shot('touch-menu')
 // Leaving full screen pauses the ride, and resuming fills the screen again.
 await page.tap('#resume')
 await page.evaluate(()=>document.exitFullscreen())
 await page.locator('#resume').waitFor()
 assert.equal(await full(),false)
 await page.tap('#resume')
 await page.waitForFunction(()=>document.fullscreenElement)
 await send('touchStart',await point('brake'))
 await page.waitForFunction(()=>document.querySelector('#speed').textContent==='00')
 await send('touchCancel')
 await page.tap('#pause')
 await page.tap('#reset')
 assert.equal(await page.innerText('#view'),'Chase')
 for(let i=0;i<2;i++){
  await send('touchStart',await point('right'))
  await send('touchEnd')
 }
 await page.waitForFunction(()=>document.querySelector('#state').textContent==='Hook right')
 await page.tap('#pause')
 await page.tap('#reset')
 await page.waitForFunction(()=>document.querySelector('#state').textContent==='At rest')
 await page.evaluate(()=>document.exitFullscreen())
 await rotate(portrait)
 await page.tap('#fill')
 await page.waitForFunction(()=>document.fullscreenElement)
 // A mission, from the pause menu to the results, with thumbs only.
 await rotate(landscape)
 await page.tap('#pause')
 await page.tap('#levelsButton')
 await page.tap('[data-level="1"]')
 await page.waitForFunction(()=>window.game.mission?.state==='playing')
 await page.waitForFunction(()=>document.querySelector('#marks .mark:not([hidden])'))
 assert.equal(await clear('.goal,#signal,header button,.touch button,footer>div',landscape),13)
 await shot('touch-mission')
 await send('touchStart',await point('gas'))
 await page.waitForFunction(()=>window.game.ride.speed>5)
 await rotate(portrait)
 await send('touchEnd')
 const time=await page.evaluate(()=>window.game.mission.age)
 await rotate(landscape)
 await page.locator('#resume').waitFor()
 assert.equal(await page.evaluate(()=>window.game.mission.age),time)
 assert.equal(await clear('#menu button',landscape,44),3)
 await page.tap('#resume')
 await play(90)
 await page.locator('#result').waitFor()
 assert.equal(await clear('#result button',landscape,44),3)
 assert(await page.locator('#result').evaluate(el=>el.scrollHeight<=el.clientHeight+1))
 await shot('touch-won')
 await page.tap('#retry')
 await page.waitForFunction(()=>window.game.mission.state==='intro'&&window.game.mission.hits===0)
 await page.locator('.touch').waitFor()
 // Level 2 opens from the pause menu once Level 1 is won.
 await page.tap('#pause')
 await page.tap('#levelsButton')
 await page.tap('[data-level="2"]')
 await page.waitForFunction(()=>window.game.mission?.level.id==='hunted'&&window.game.mission.state==='playing')
 await page.waitForFunction(()=>document.querySelector('#signal').textContent==='Bite it when it flies low')
 assert.equal(await clear('.goal,#signal,header button,.touch button,footer>div',landscape),13)
 // The message is gone by the time the ornithopter comes into view behind it.
 await page.waitForFunction(()=>document.querySelector('#marks .mark:not([hidden])'))
 assert.equal(await text('#signal'),'')
 assert.equal(await clear('.goal,#signal,header button,.touch button,footer>div',landscape),12)
 // A missed pass lengthens the objective, which must still fit.
 await play(40,{idle:true,until:'m.encounter.misses>0'})
 await page.waitForFunction(()=>/Missed 1 of 6/.test(document.querySelector('#task').textContent))
 await clear('.goal,#signal,header button,.touch button,footer>div',landscape)
 await play(30,{pilot:'hunter',until:'m.prompt==="Dive"'})
 await page.waitForFunction(()=>document.querySelector('#signal.now')?.textContent==='Dive')
 assert.equal(await clear('.goal,#signal,header button,.touch button,footer>div',landscape),13)
 await shot('touch-hunted')
 await play(120,{pilot:'hunter'})
 await page.locator('#result').waitFor()
 assert.equal(await text('#outcome'),'The sky is clear')
 assert.equal(await clear('#result button',landscape,44),3)
 assert.equal(await page.locator('#next').isEnabled(),true)
 assert.equal(await text('#next'),'Next level')
 await shot('touch-hunted-won')
 // Level 3 follows, and ends the campaign.
 await page.tap('#next')
 await page.waitForFunction(()=>window.game.mission?.level.id==='rival'&&window.game.mission.state==='playing')
 await play(30,{pilot:'slayer',until:'m.encounter.count===2&&m.prompt.startsWith("Mouth")'})
 await page.waitForFunction(()=>/^Mouth! Brake or steer (left|right)$/.test(document.querySelector('#signal.now')?.textContent))
 assert.match(await text('#task'),/^Pale flank · Crossing 2 of 8$/)
 await page.locator('.mark:not([hidden]) svg').first().waitFor()
 assert.equal(await clear('.goal,#signal,header button,.touch button,footer>div',landscape),13)
 await shot('touch-rival')
 await play(120,{pilot:'slayer'})
 await page.locator('#result').waitFor()
 assert.equal(await text('#outcome'),'The desert has one master')
 assert.equal(await text('#verdict'),'Campaign complete')
 assert.equal(await clear('#result button',landscape,44),2)
 assert.equal(await page.locator('#next').isVisible(),false)
 assert(await page.locator('#result').evaluate(el=>el.scrollHeight<=el.clientHeight+1))
 await shot('touch-rival-won')
}else{
 const kb=page.keyboard
 const until=async predicate=>page.waitForFunction(predicate)
 // Nothing rides behind the title, and a locked level stays shut.
 await page.locator('#title').waitFor()
 assert.equal(await clear('#title button',{width,height}),4)
 await kb.press('w');await kb.press('p');await kb.press('r')
 await card(2).evaluate(el=>{el.disabled=false;el.click()})
 assert.equal(await page.locator('#title').isVisible(),true)
 assert.equal(await page.evaluate(()=>window.game.mission),null)
 await card(2).evaluate(el=>{el.disabled=true})
 await shot('title')
 await page.click('#free')
 assert.equal(await page.locator('#hud').isVisible(),false)
 await page.waitForTimeout(500)
 await shot('start')
 await kb.down('w');await until(()=>Number(document.querySelector('#speed').textContent)>20)
 await kb.down('d');await until(()=>parseInt(document.querySelector('#distance').textContent)>16)
 await until(()=>document.querySelector('#sound').dataset.status==='ready'&&window.peak()>.001)
 await shot('turn')
 await kb.up('d');await kb.up('w')
 assert.notEqual(await page.innerText('#heading'),'N 000°')
 await kb.press('c')
 await shot('rider')
 await page.click('nav button:has-text("Front")')
 await kb.down('Space');await until(()=>['Airborne','Breaching'].includes(document.querySelector('#state').textContent))
 await page.waitForTimeout(500);await shot('rise');await kb.up('Space')
 await kb.down('Shift');await until(()=>document.querySelector('#state').textContent==='Diving')
 await page.waitForTimeout(500);await shot('dive');await kb.up('Shift')
 await page.click('nav button:has-text("Wide")')
 await kb.down('a');await page.waitForTimeout(1300);await shot('wide');await kb.up('a')
 await kb.press('c');await page.waitForTimeout(200);await shot('profile')
 assert.equal(await page.innerText('nav button[aria-pressed=true]'),'Profile')
 await kb.press('m')
 await until(()=>window.peak()<.0001)
 assert.equal(await page.getAttribute('#sound','aria-label'),'Enable sound (M)')
 await page.click('#sound')
 await until(()=>window.peak()>.002)
 await kb.press('p');const distance=await page.innerText('#distance')
 await page.waitForTimeout(300);assert.equal(await page.innerText('#distance'),distance)
 await until(()=>window.liveAudio.state==='suspended')
 await shot('pause')
 for(const id of ['music','effects'])await page.locator('#'+id).fill('0')
 await page.click('#resume')
 await until(()=>window.liveAudio.state==='running'&&window.peak()<.0001)
 await page.click('#sound')
 await until(()=>window.peak()>.001)
 await kb.down('s');await until(()=>document.querySelector('#speed').textContent==='00')
 await kb.up('s');await kb.press('r')
 await until(()=>document.querySelector('#distance').textContent==='0 m')
 assert.equal(await page.innerText('nav button[aria-pressed=true]'),'Chase')
 await kb.press('q')
 await until(()=>document.querySelector('#state').textContent==='Hook left')
 await until(()=>document.querySelector('#heading').textContent.endsWith('300°'))
 await kb.press('r')
 await kb.press('e')
 await until(()=>document.querySelector('#state').textContent==='Hook right')

 await kb.press('p');await page.click('#levelsButton')
 assert.equal(await card(1).isEnabled(),true)
 assert.equal(await card(2).isEnabled(),false)
 assert.equal(await card(3).isEnabled(),false)
 assert.match(await card(2).innerText(),/Win level 1 to unlock/)
 assert.equal(await saved(),null)
 // Arrow keys and Enter alone can start a level.
 await page.locator('#free').focus()
 await kb.press('ArrowRight');await kb.press('Enter')
 await until(()=>window.game.mission?.state==='playing')
 assert.equal(await text('#task'),'Ram the harvesters')
 assert.equal(await page.getAttribute('#score','aria-label'),'Ram the harvesters: 0 of 4')
 assert.equal(await page.locator('.mark:not([hidden])').count(),1)
 await shot('mission')
 // Look away: the marker turns into an arrow at the edge.
 await kb.press('c');await kb.press('c')
 await page.locator('.mark.edge:not([hidden]) svg').waitFor()
 await kb.press('c');await kb.press('c');await kb.press('c')
 await page.locator('.mark:not(.edge):not([hidden]) svg').waitFor()
 const state=()=>page.evaluate(()=>{const {mission:m}=window.game;return [m.age,m.time,...m.encounter.foes.flatMap(f=>[f.x,f.z,f.left])]})
 await kb.press('p')
 const frozen=await state()
 await page.waitForTimeout(400)
 assert.deepEqual(await state(),frozen)
 await kb.press('p')
 await page.waitForFunction(age=>window.game.mission.age>age,frozen[0])
 await play(60,{hits:1})
 await until(()=>document.querySelector('#score').getAttribute('aria-label').endsWith('1 of 4'))
 await until(()=>document.querySelector('#signal').textContent==='Harvester destroyed')
 await page.waitForTimeout(150);await shot('ram')
 await kb.press('r')
 await until(()=>window.game.mission.hits===0&&window.game.mission.state==='intro'&&window.game.ride.distance===0)
 await until(()=>document.querySelectorAll('#score .on').length===0)
 // Idle until the last seconds of the first harvester, then until the loss.
 await play(18.5,{idle:true})
 await until(()=>/^Escaping in [1-5]$/.test(document.querySelector('#signal').textContent))
 await page.locator('.mark.urgent:not([hidden]) svg').waitFor()
 await shot('escaping')
 await play(5,{idle:true})
 await until(()=>document.querySelectorAll('#lives .on').length===1)
 await play(60,{idle:true})
 await page.locator('#result').waitFor()
 assert.equal(await text('#outcome'),'Two harvesters escaped')
 assert.equal(await page.locator('#next').isVisible(),false)
 assert.equal(await saved(),null)
 await until(()=>window.liveAudio.state==='suspended')
 await shot('lost')
 await kb.press('p')
 assert.equal(await page.locator('#result').isVisible(),true)
 await page.click('#retry')
 await until(()=>window.game.mission?.state==='playing')
 await play(90)
 await page.locator('#result').waitFor()
 assert.equal(await text('#outcome'),'The spice is yours')
 assert.equal(await page.getAttribute('#rating','aria-label'),'3 of 3 stars')
 assert.equal(await page.locator('#next').isEnabled(),true)
 assert.equal(await text('#next'),'Next level')
 await shot('won')
 assert.equal(await saved(),'{"stars":[3,0,0]}')
 await page.reload()
 await page.locator('#loading').waitFor({state:'hidden'})
 assert.match(await card(1).innerText(),/★★★/)
 assert.match(await card(2).innerText(),/Play/)
 assert.equal(await card(2).isEnabled(),true)
 assert.match(await card(3).innerText(),/Win level 2 to unlock/)
 assert.equal(await card(3).isEnabled(),false)
 // Level 2: rockets at the predicted spot, dives, bites and health.
 await card(2).click()
 await until(()=>window.game.mission?.state==='playing')
 assert.equal(await text('#task'),'Bring down the ornithopters')
 assert.equal(await page.getAttribute('#score','aria-label'),'Bring down the ornithopters: 0 of 3')
 assert.equal(await page.getAttribute('#lives','aria-label'),'Health: 4 of 4')
 await page.locator('.mark:not([hidden]) svg').waitFor()
 await shot('hunted')
 await play(30,{pilot:'hunter',hits:1})
 await until(()=>document.querySelector('#score').getAttribute('aria-label').endsWith('1 of 3'))
 await play(30,{pilot:'nodive',until:'m.prompt==="Dive"'})
 await until(()=>document.querySelector('#signal.now')?.textContent==='Dive')
 // The strike carries a countdown, in case a crest hides its ring.
 await page.locator('.mark.urgent:not([hidden]) svg').waitFor()
 await shot('strike')
 await play(5,{pilot:'nodive',until:'m.health<4'})
 await until(()=>document.querySelectorAll('#lives .on').length===3)
 await shot('hurt')
 await kb.press('r')
 await until(()=>window.game.mission.hits===0&&window.game.mission.health===4&&window.game.mission.state==='intro')
 await play(120,{pilot:'hunter'})
 await page.locator('#result').waitFor()
 assert.equal(await text('#outcome'),'The sky is clear')
 assert.equal(await page.getAttribute('#rating','aria-label'),'3 of 3 stars')
 assert.equal(await page.locator('#next').isEnabled(),true)
 assert.equal(await text('#next'),'Next level')
 assert.equal(await saved(),'{"stars":[3,3,0]}')
 await shot('hunted-won')
 await page.click('#back')
 assert.match(await card(2).innerText(),/★★★/)
 assert.match(await card(3).innerText(),/Play/)
 assert.equal(await card(3).isEnabled(),true)
 // Level 3: the rival, its mouth, the shockwave and the end of the campaign.
 await card(3).focus();await kb.press('Enter')
 await until(()=>window.game.mission?.state==='playing')
 assert.equal(await text('#task'),'Strike the pale flank')
 assert.equal(await page.getAttribute('#score','aria-label'),'Strike the pale flank: 0 of 3')
 assert.equal(await page.getAttribute('#lives','aria-label'),'Health: 4 of 4')
 await play(20,{pilot:'straight',until:'m.encounter.rival.state==="crossing"&&m.encounter.jaws.marked'})
 await until(()=>[...document.querySelectorAll('.mark.urgent:not([hidden]) span')].some(el=>el.textContent==='Mouth'))
 assert.equal(await page.locator('.mark:not([hidden])').count(),2)
 assert.equal(await text('#task'),'Pale flank · Crossing 1 of 8')
 await shot('rival')
 await play(20,{pilot:'straight',hits:1})
 await until(()=>document.querySelector('#signal').textContent==='The first wound. Two more')
 await shot('rival-hit')
 await play(20,{pilot:'straight',until:'m.health<4'})
 await until(()=>document.querySelectorAll('#lives .on').length===3)
 await until(()=>/mouth/.test(document.querySelector('#signal').textContent))
 await play(20,{pilot:'straight',until:'m.prompt==="Jump"'})
 await until(()=>document.querySelector('#signal.now')?.textContent==='Jump')
 await shot('shockwave')
 await play(90,{pilot:'straight'})
 await page.locator('#result').waitFor()
 assert.equal(await text('#outcome'),'The shockwave broke you')
 assert.equal(await page.locator('#next').isVisible(),false)
 await shot('rival-lost')
 await page.click('#retry')
 await until(()=>window.game.mission.hits===0&&window.game.mission.health===4)
 await play(120,{pilot:'slayer'})
 await page.locator('#result').waitFor()
 assert.equal(await text('#outcome'),'The desert has one master')
 assert.equal(await text('#verdict'),'Campaign complete')
 assert.equal(await page.getAttribute('#rating','aria-label'),'3 of 3 stars')
 // Nothing comes after it, so there is no Next button.
 assert.equal(await page.locator('#next').isVisible(),false)
 assert.equal(await clear('#result button',{width,height}),2)
 assert.equal(await saved(),'{"stars":[3,3,3]}')
 await shot('rival-won')
 await page.click('#back')
 assert.match(await card(3).innerText(),/★★★/)
 await page.click('#free')
 await kb.down('w');await until(()=>Number(document.querySelector('#speed').textContent)>20);await kb.up('w')
 assert.equal(await page.evaluate(()=>window.game.mission),null)
}
assert.deepEqual(errors,[])
console.log('Passed',record?'recording':touch?'touch':'keyboard, camera, pause and reset')
}finally{console.log(errors);await browser.close()}
