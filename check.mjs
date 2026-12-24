import {chromium} from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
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
try{
await page.goto(process.env.GAME_URL||'file://'+process.cwd()+'/index.html')
const shot=async name=>{if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+name+'.jpg'})}
if(record){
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
 await page.locator('.touch').waitFor()
 assert.equal(await page.innerText('#speed'),'00')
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
}else{
 const kb=page.keyboard
 const until=async predicate=>page.waitForFunction(predicate)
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
}
assert.deepEqual(errors,[])
console.log('Passed',record?'recording':touch?'touch':'keyboard, camera, pause and reset')
}finally{console.log(errors);await browser.close()}
