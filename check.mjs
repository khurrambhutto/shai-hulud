import {chromium} from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--use-angle=gl','--enable-gpu','--ozone-platform=x11','--ignore-gpu-blocklist']})
const width=Number(process.env.WIDTH||896),height=Number(process.env.HEIGHT||504)
const record=process.argv.includes('--record'),touch=process.argv.includes('--touch')
const page=await browser.newPage({viewport:{width,height},hasTouch:touch})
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
await page.goto('file://'+process.cwd()+'/index.html')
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
 await page.waitForTimeout(450)
 await shot('mobile')
 const session=await page.context().newCDPSession(page)
 const points=await Promise.all(['gas','left'].map(async(key,id)=>{
  const rect=await page.locator('[data-control='+key+']').boundingBox()
  return {id,x:rect.x+rect.width/2,y:rect.y+rect.height/2}
 }))
 await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points})
 await page.waitForTimeout(1050)
 await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
 assert.notEqual(await page.innerText('#speed'),'00')
 assert.notEqual(await page.innerText('#heading'),'N 000°')
 await page.waitForFunction(()=>document.querySelector('#sound').dataset.status==='ready'&&window.peak()>.001)
 await shot('touch')
 await page.click('#pause')
 await shot('touch-menu')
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
}
assert.deepEqual(errors,[])
console.log('Passed',record?'recording':touch?'touch':'keyboard, camera, pause and reset')
}finally{console.log(errors);await browser.close()}
