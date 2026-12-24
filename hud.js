import * as T from 'three'
import {levels} from './missions.mjs'
// Menus, objective, signals, target markers and results. The page is only
// touched when something it shows has changed.
const $=selector=>document.querySelector(selector)
const stars=n=>'★'.repeat(n)+'☆'.repeat(3-n)
const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')

export function createHud({progress,start,restart,title}){
 const body=document.body,shown=new Map()
 function set(el,name,value){
  let last=shown.get(el)
  if(!last)shown.set(el,last={})
  if(last[name]===value)return
  last[name]=value
  if(name==='text')el.textContent=value
  else if(name==='class')el.className=value
  else if(name==='hidden')el.hidden=value
  else if(name==='transform')el.style.transform=value
  else el.setAttribute(name,value)
 }
 const cards=levels.map((level,i)=>{
  const card=document.createElement('button')
  card.className='card';card.dataset.level=i+1
  card.innerHTML='<small></small><b></b><span></span><em></em>'
  const [number,name,brief,mark]=card.children
  number.textContent='Level '+(i+1);name.textContent=level.name;brief.textContent=level.brief
  card.onclick=()=>start(i)
  $('#levels').append(card)
  return {card,mark}
 })
 $('#free').onclick=()=>start(null)
 $('#levelsButton').onclick=$('#back').onclick=title
 $('#retry').onclick=restart
 let ended=0
 $('#next').onclick=()=>start(ended+1)
 // Arrow keys move between the buttons of a menu.
 window.addEventListener('keydown',e=>{
  const step={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[e.code]
  const menu=$(body.classList.contains('titled')?'#title':body.classList.contains('ended')?'#result':'#menu')
  if(!step||e.repeat||!menu.offsetParent||e.target.matches('input'))return
  const list=[...menu.querySelectorAll('button')].filter(b=>!b.disabled&&b.offsetParent)
  const at=list.indexOf(document.activeElement)
  e.preventDefault()
  list[at<0?0:(at+step+list.length)%list.length].focus()
 })
 function pips(el,count,total,name){
  const key=name+count+'/'+total
  if(shown.get(el)?.key===key)return
  shown.set(el,{key})
  el.replaceChildren(...Array.from({length:total},(_,i)=>{
   const pip=document.createElement('i')
   if(i<count)pip.className='on'
   return pip
  }))
  el.setAttribute('aria-label',name+': '+count+' of '+total)
 }
 const marks=[],view=new T.Vector3()
 let width=1,height=1
 function mark(i){
  if(marks[i])return marks[i]
  const el=document.createElement('div')
  el.innerHTML='<svg viewBox="0 0 24 24"><path class="diamond halo" d="M12 2 22 12 12 22 2 12Z"/><path class="diamond" d="M12 2 22 12 12 22 2 12Z"/><path class="arrow halo" d="M8 3l10 9-10 9"/><path class="arrow" d="M8 3l10 9-10 9"/></svg><span></span>'
  $('#marks').append(el)
  return marks[i]={el,label:el.lastChild}
 }
 function place(targets,cam){
  const edges={left:0,right:0}
  // Stay below the signal, whose top is set the same way in the style sheet.
  const top=T.MathUtils.clamp(height*.15,58,112)+60
  const placed=targets.map((target,i)=>{
   const {el,label}=mark(i)
   view.set(target.x,target.y,target.z).applyMatrix4(cam.matrixWorldInverse)
   const side=view.x<0?'left':'right',front=view.z<-1
   view.applyMatrix4(cam.projectionMatrix)
   let kind='mark',x=(view.x*.5+.5)*width,y=(.5-view.y*.5)*height
   const inset=Math.max(46,width*.055)
   if(front&&x>inset&&x<width-inset)y=T.MathUtils.clamp(y,top,height*.62)
   else{
    // Off screen, point at the side with the shorter turn, above the thumbs.
    kind+=' edge '+side
    x=side==='left'?inset:width-inset
    y=height*.42-54*edges[side]++
   }
   if(target.left||target.danger)kind+=' urgent'
   set(el,'transform','translate('+x.toFixed(1)+'px,'+y.toFixed(1)+'px)')
   set(label,'text',target.name?target.name:target.left?target.left+' s':Math.round(Math.hypot(target.x,target.z)/5)*5+' m')
   return {el,kind,x,y,urgent:!!(target.left||target.danger)}
  })
  for(const a of placed){
   // Where two meet, only the danger keeps its label, on the side away from
   // the other.
   const near=placed.filter(b=>b!==a&&b.urgent!==a.urgent&&Math.abs(b.x-a.x)<112&&Math.abs(b.y-a.y)<34)
   if(near.length)a.kind+=!a.urgent?' quiet':near[0].x>a.x?' flip':''
   set(a.el,'class',a.kind);set(a.el,'hidden',false)
  }
  for(let i=targets.length;i<marks.length;i++)set(marks[i].el,'hidden',true)
 }
 let flash=null
 function show(name){
  flash?.cancel()
  for(const state of ['titled','ended'])body.classList.toggle(state,state===name)
 }
 return {
  resize(w,h){width=w;height=h},
  flash(tone){
   $('#flash').className=tone
   flash=$('#flash').animate([{opacity:1},{opacity:0}],{duration:900,easing:'ease-out'})
  },
  title(focus=0){
   show('titled')
   levels.forEach((level,i)=>{
    const {card,mark}=cards[i],status=progress.status(i),won=progress.stars[i]
    card.disabled=status!=='open'
    card.dataset.status=status
    mark.textContent=status==='locked'?'Win level '+i+' to unlock':status==='soon'?'Coming soon':won?stars(won):'Play'
    if(won)mark.setAttribute('aria-label',won+' of 3 stars')
    else mark.removeAttribute('aria-label')
   })
   ;(cards[focus]?.card.disabled===false?cards[focus].card:$('#free')).focus()
  },
  ride(mission){
   show('')
   body.classList.toggle('mission',!!mission)
   set($('#hud'),'hidden',!mission)
  },
  results(mission){
   const {index,level,state}=mission,won=state==='won'
   ended=index
   show('ended')
   $('#result').dataset.state=state
   $('#verdict').textContent=won&&index===levels.length-1?'Campaign complete':'Level '+(index+1)+' · '+level.name
   $('#outcome').textContent=won?level.won:mission.reason
   $('#rating').textContent=won?stars(mission.stars):''
   $('#rating').setAttribute('aria-label',won?mission.stars+' of 3 stars':'')
   $('#tally').textContent=mission.hits+' of '+level.goal+' · '+clock(mission.time)
   const names=['Level won',level.flawless,level.par.name],earned=mission.earned
   $('#earned').replaceChildren(...names.map((name,i)=>{
    const item=document.createElement('li')
    if(earned[i]&&won)item.className='on'
    item.textContent=name
    return item
   }))
   const next=$('#next'),status=progress.status(index+1)
   next.hidden=!won||status==='none'
   next.disabled=status!=='open'
   next.textContent=status==='open'?'Next level':'Level '+(index+2)+': coming soon'
   // Not a button: a held Space or Enter would press it as the ride ends.
   $('#result').focus()
  },
  // Call after rendering, when the camera matrices are current.
  update(mission,targets,cam){
   const {level}=mission
   set($('#task'),'text',mission.task)
   set($('#livesName'),'text',level.healthName)
   pips($('#score'),mission.hits,level.goal,mission.task)
   pips($('#lives'),Math.max(0,mission.health),level.health,level.healthName)
   set($('#signal'),'text',mission.message)
   set($('#signal'),'class',mission.prompt?'now':'')
   place(mission.live?targets:[],cam)
  }
 }
}
