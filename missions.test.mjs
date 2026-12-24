import assert from 'node:assert/strict'
import {Ride} from './ride.mjs'
import {Mission,Progress,levels} from './missions.mjs'

const flat=()=>0
const start=()=>new Mission(0,{terrain:flat,random:()=>.7})
// Riding inside a mission must match a free ride exactly.
for(const fps of [24,60,144]){
 const free=new Ride(flat),busy=new Ride(flat),m=start()
 for(let i=0;i<8*fps;i++){
  const keys=()=>({gas:i<3*fps,left:i>4*fps,hook:i===3*fps?1:0,rise:i===2*fps,dive:i>5*fps&&i<6*fps})
  free.advance(1/fps,keys());m.advance(1/fps,busy,keys())
 }
 for(const key of ['x','z','heading','speed','height','climb','bank','launches','dives','time'])assert.equal(busy[key],free[key],key)
}
{
 const m=start(),ride=new Ride(flat)
 assert.equal(m.state,'intro')
 assert.equal(m.message,levels[0].brief)
 m.advance(2,ride,{})
 assert.equal(m.time,0)
 m.advance(1,ride,{})
 assert.equal(m.state,'playing')
 // Blows leave a moment of safety. Escapes do not.
 assert.equal(m.hurt('hit'),true)
 assert.equal(m.hurt('hit'),false)
 assert.equal(m.health,1)
 assert.deepEqual(m.earned,[false,false,true])
 m.miss('gone')
 assert.equal(m.state,'lost')
 assert.equal(m.reason,'gone')
 assert.equal(m.stars,0)
 assert.equal(m.done,false)
 // Nothing counts after the end.
 for(let i=0;i<4;i++)m.score()
 m.lose('again');m.miss('again')
 assert.equal(m.hurt('again'),false)
 assert.deepEqual([m.state,m.reason,m.hits,m.health],['lost','gone',0,0])
 m.advance(3,ride,{})
 assert.equal(m.done,true)
 assert.deepEqual(m.drain().map(e=>e.type),['rise','hurt','miss','lost'])
 assert.deepEqual(m.drain(),[])
}
{
 const m=start()
 m.advance(3,new Ride(flat),{})
 m.hurt('hit')
 m.advance(1.6,new Ride(flat),{})
 assert.equal(m.hurt('hit'),true)
}
for(const [time,misses,stars] of [[10,0,3],[10,1,2],[99,0,2],[99,1,1]]){
 const m=start()
 for(let i=0;i<misses;i++)m.miss('gone')
 m.time=time
 for(let i=0;i<levels[0].goal;i++)m.score()
 assert.equal(m.state,'won')
 assert.equal(m.stars,stars)
}
// Progress survives a reload, keeps the best result and tolerates bad storage.
const store=(value=null)=>({value,getItem(){return this.value},setItem(_,v){this.value=v}})
{
 const box=store(),p=new Progress(()=>box)
 assert.deepEqual([0,1,2,3].map(i=>p.status(i)),['open','locked','locked','none'])
 p.record({index:0,stars:0})
 assert.equal(box.value,null)
 p.record({index:0,stars:3});p.record({index:0,stars:1})
 const again=new Progress(()=>box)
 assert.deepEqual(again.stars,[3,0,0])
 assert.equal(again.status(1),levels[1].ready?'open':'soon')
 assert.equal(again.status(2),'locked')
}
// Two tabs keep the best of both, and a gap in the save unlocks nothing.
{
 const box=store(),one=new Progress(()=>box),two=new Progress(()=>box)
 one.record({index:0,stars:3});one.record({index:1,stars:3});two.record({index:0,stars:1})
 assert.deepEqual(new Progress(()=>box).stars,[3,3,0])
 two.record({index:2,stars:2})
 assert.deepEqual(new Progress(()=>box).stars,[3,3,2])
}
for(const bad of ['{"stars":[0,3,0]}','{"stars":{"0":1,"1":1}}'])assert.deepEqual(new Progress(()=>store(bad)).stars,[0,0,0])
for(const bad of ['','{','null','7','{"stars":"333"}','{"stars":[9,-1,"3"]}'])assert.deepEqual(new Progress(()=>store(bad)).stars,[0,0,0])
{
 const p=new Progress(()=>{throw new Error('denied')})
 p.record({index:0,stars:2})
 assert.deepEqual(p.stars,[2,0,0])
}
// The last win opens nothing further and may take longer to show.
{
 const last=levels.length-1,p=new Progress(()=>store('{"stars":[1,1,0]}')),m=new Mission(last,{terrain:flat,random:()=>.7})
 assert.equal(p.status(last),'open')
 for(let i=0;i<levels[last].goal;i++)m.score()
 m.encounter.count=5
 assert.equal(m.stars,2)
 m.advance(3,new Ride(flat),{})
 assert.equal(m.done,false)
 m.advance(3,new Ride(flat),{})
 assert.equal(m.done,true)
 p.record(m)
 assert.deepEqual(p.stars,[1,1,2])
 assert.equal(p.status(last+1),'none')
}
for(const level of levels)if(level.ready)assert(level.encounter,level.name+' has no encounter')
console.log('Missions passed')
