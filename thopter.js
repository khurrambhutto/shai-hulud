import * as T from 'three'

// A dragonfly gunship. +z is forward and the origin is the middle of the body.
// Everything rigid is one draw, posed by a few bones. The wing membranes are
// drawn once per slice of the shutter, so a beat blurs the way film does.
const tau=Math.PI*2
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x))
const ease=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
const mix=(a,b,t)=>a+(b-a)*t
const project='gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);'

// Finishes, matched by number in the body shader.
const paint=0,gun=1,steel=2,rubber=3,nozzle=4,bronze=5,cloth=6,tubes=7,louvre=8,lamp=9,fan=10,trim=11,cabin=12

// Wing hinges: side, x, y, z, sweep and beat phase. Hind wings beat against the
// front pair, as a hovering dragonfly's do.
const wings=[
 {s:1,z:.86,sweep:.16,phase:0},{s:-1,z:.86,sweep:.16,phase:0},
 {s:1,z:-.42,sweep:-.2,phase:2.7},{s:-1,z:-.42,sweep:-.2,phase:2.7}
].map((w,i)=>({...w,x:.6*w.s,y:.74,fore:i<2}))
const root=1.3,tip=6.02,breakAt=-1.94
const omega=52,stroke=.46,feather=.42,lift=.13

// Along the keel: z, top, bottom, half width, squareness.
const keel=[
 [4.4,-.27,-.41,.06,2],[4.28,-.13,-.55,.2,2.1],[4,.06,-.65,.37,2.25],[3.5,.37,-.72,.54,2.35],
 [2.8,.75,-.74,.68,2.4],[2.1,.93,-.71,.7,2.45],[1.4,.9,-.66,.62,2.5],[.9,.91,-.67,.67,2.5],
 [.2,.94,-.62,.7,2.5],[-.4,.86,-.44,.58,2.4],[-.9,.7,-.2,.4,2.25],[-1.4,.565,.0,.275,2.1],
 [-2.2,.49,.1,.2,2],[-3.2,.45,.15,.155,2],[-4.1,.41,.19,.12,2],[-4.5,.38,.21,.08,2]
]
function station(z){
 let i=0
 while(i<keel.length-2&&z<keel[i+1][0])i++
 const a=keel[i],b=keel[i+1],h=b[0]-a[0],t=clamp((z-a[0])/h)
 const before=keel[i-1]||a,after=keel[i+2]||b
 return a.map((y,k)=>{
  const m0=(b[k]-before[k])/(b[0]-before[0])*h,m1=(after[k]-a[k])/(after[0]-a[0])*h
  return (2*t**3-3*t*t+1)*y+(t**3-2*t*t+t)*m0+(3*t*t-2*t**3)*b[k]+(t**3-t*t)*m1
 })
}
// A superellipse, widest a little below the middle.
function around(z,a,grow=1){
 const [,top,bottom,w,n]=station(z),mid=mix(bottom,top,.42),c=Math.cos(a),s=Math.sin(a),e=2/n
 return [w*grow*Math.sign(c)*Math.abs(c)**e,mid+(s>0?top-mid:mid-bottom)*grow*Math.sign(s)*Math.abs(s)**e,z]
}
const cabinFrom=1.34,cabinTo=3.86
const sill=z=>mix(.1,.27,ease(cabinTo,2.3,z))
// Angle at which the hull crosses the sill of the canopy.
function brow(z){
 const [,top,bottom,,n]=station(z),mid=mix(bottom,top,.42)
 return Math.asin(clamp((sill(z)-mid)/(top-mid),.02,.98)**(n/2))
}

// Collects every rigid part into one indexed buffer.
function shell(rich=true){
 const xyz=[],normal=[],info=[],uv=[],index=[]
 const pen=new T.Matrix4(),turn=new T.Matrix3(),at=new T.Vector3(),facing=new T.Vector3()
 const e1=new T.Vector3(),e2=new T.Vector3(),n0=new T.Vector3()
 let bone=0,mirror=1
 function hold(m=new T.Matrix4(),b=0){
  pen.copy(m);turn.getNormalMatrix(pen);bone=b;mirror=Math.sign(pen.determinant())
 }
 function vertex(q,n,u,v,mat,wear=0,ao=1,b=bone){
  at.fromArray(q).applyMatrix4(pen);facing.fromArray(n).applyMatrix3(turn).normalize()
  xyz.push(at.x,at.y,at.z);normal.push(facing.x,facing.y,facing.z)
  info.push(mat,b,Math.round(clamp(ao)*255),Math.round(clamp(wear)*255));uv.push(u,v)
  return xyz.length/3-1
 }
 // Wind each triangle to agree with its normals, whatever built it.
 function tri(a,b,c){
  const g=(k,o)=>o.fromArray(xyz,k*3)
  e1.copy(g(b,e1)).sub(g(a,at));e2.copy(g(c,e2)).sub(at)
  e1.cross(e2);if(e1.lengthSq()<1e-14)return
  n0.fromArray(normal,a*3).add(at.fromArray(normal,b*3)).add(at.fromArray(normal,c*3))
  e1.dot(n0)<0?index.push(a,c,b):index.push(a,b,c)
 }
 // Smooth surface through rows of points. closed joins the ends of each row.
 function skin(rows,{mat=paint,closed=false,out=[0,0,0],uvAt,wearAt,aoAt,boneAt}={}){
  const R=rows.length,C=rows[0].length,normals=[]
  const get=(i,j)=>rows[i][closed?(j+C)%C:clamp(j,0,C-1)]
  for(let i=0;i<R;i++)for(let j=0;j<C;j++){
   const sum=new T.Vector3()
   for(const di of [-1,0])for(const dj of [-1,0]){
    if(i+di<0||i+di>R-2||!closed&&(j+dj<0||j+dj>C-2))continue
    const a=get(i+di,j+dj),b=get(i+di+1,j+dj),c=get(i+di,j+dj+1),d=get(i+di+1,j+dj+1)
    e1.set(d[0]-a[0],d[1]-a[1],d[2]-a[2]);e2.set(c[0]-b[0],c[1]-b[1],c[2]-b[2])
    sum.add(e1.cross(e2))
   }
   normals.push(sum.lengthSq()?sum.normalize():sum.set(0,0,1))
  }
  // Point the whole sheet away from its centre line.
  let sign=0
  for(let i=0;i<R;i++)for(let j=0;j<C;j++){
   const q=rows[i][j],o=typeof out==='function'?out(i,j):out,n=normals[i*C+j]
   sign+=n.x*(q[0]-o[0])+n.y*(q[1]-o[1])+n.z*(q[2]-o[2])
  }
  sign=sign<0?-1:1
  const ids=rows.map((row,i)=>Array.from({length:closed?C+1:C},(_,j)=>{
   const q=row[j%C],n=normals[i*C+j%C].clone().multiplyScalar(sign),[u,w]=uvAt?uvAt(i,j,q):[j*.1,i*.1]
   return vertex(q,n.toArray(),u,w,mat,wearAt?wearAt(i,j,q):0,aoAt?aoAt(i,j,q):1,boneAt?boneAt(i,j,q):bone)
  }))
  for(let i=0;i<R-1;i++)for(let j=0;j<ids[0].length-1;j++){
   const a=ids[i][j],b=ids[i][j+1],c=ids[i+1][j],d=ids[i+1][j+1]
   tri(a,c,b);tri(b,c,d)
  }
 }
 // A turned part from a to b. profile is [distance from a,radius,finish] and
 // keeps an edge wherever it bends sharply. stretch flattens it across `up`.
 function lathe(a,b,profile,segs,mat,{ends,stretch=1,ao=1,wear=0,round=.8}={}){
  const f=new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize()
  const x=new T.Vector3().crossVectors(Math.abs(f.y)>.9?new T.Vector3(0,0,1):new T.Vector3(0,1,0),f).normalize(),y=new T.Vector3().crossVectors(f,x)
  const len=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])
  const slopes=profile.slice(1).map((q,i)=>Math.atan2(profile[i][1]-q[1],q[0]-profile[i][0]))
  const ring=(k,angle)=>{
   const [d,r,,shade=1]=profile[k],m=profile[k][2]??mat,b0=ends?(d<len*.5?ends[0]:ends[1]):bone
   return Array.from({length:segs+1},(_,j)=>{
    const t=j*tau/segs,c=Math.cos(t),s=Math.sin(t),nc=Math.cos(angle),ns=Math.sin(angle)
    const q=[0,1,2].map(i=>a[i]+f.getComponent(i)*d+r*(c*x.getComponent(i)+s*stretch*y.getComponent(i)))
    const n=[0,1,2].map(i=>f.getComponent(i)*ns+nc*(c*x.getComponent(i)+s/stretch*y.getComponent(i)))
    const flat=Math.abs(ns)>.9
    return vertex(q,n,flat?r*c:t*Math.max(r,.1),flat?r*s:d,m,wear||(Math.abs(nc)<.8&&Math.abs(nc)>.35?.7:0),ao*shade,b0)
   })
  }
  let last
  slopes.forEach((angle,i)=>{
   const before=slopes[i-1],after=slopes[i+1]
   const blend=(o)=>o!==undefined&&Math.abs(o-angle)<round?(o+angle)/2:angle
   // The finish of the later point covers the band between two points.
   const keep=profile[i][2];profile[i][2]=profile[i+1][2]
   const p0=ring(i,blend(before));profile[i][2]=keep
   const p1=ring(i+1,blend(after))
   for(let j=0;j<segs;j++){tri(p0[j],p1[j],p0[j+1]);tri(p0[j+1],p1[j],p1[j+1])}
   last=p1
  })
  return last
 }
 // A tapered bar with real chamfers, which wear to bright metal.
 function bar(a,b,[w0,h0],[w1,h1]=[w0,h0],mat=trim,{up=[0,1,0],bevel=.22,fine=true,ao=1}={}){
  const f=new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]),len=f.length();f.normalize()
  const x=new T.Vector3().crossVectors(new T.Vector3(...up),f)
  if(x.lengthSq()<.01)x.crossVectors(new T.Vector3(0,0,1),f)
  x.normalize()
  const y=new T.Vector3().crossVectors(f,x)
  const sides=rich?8:4,ring=(d,w,h,inset)=>{
   const c=bevel*Math.min(w,h),W=w/2-inset*c,H=h/2-inset*c,k=c*(1-inset*.4)
   const outline=sides<8?[[W,H],[-W,H],[-W,-H],[W,-H]]:[[W,H-k],[W-k,H],[k-W,H],[-W,H-k],[-W,k-H],[k-W,-H],[W-k,-H],[W,k-H]]
   return outline.map(([u,v])=>
    [0,1,2].map(i=>a[i]+f.getComponent(i)*d+x.getComponent(i)*u+y.getComponent(i)*v))
  }
  const c0=bevel*Math.min(w0,h0)*.8,c1=bevel*Math.min(w1,h1)*.8
  const rings=fine?[ring(0,w0,h0,.8),ring(c0,w0,h0,0),ring(len-c1,w1,h1,0),ring(len,w1,h1,.8)]:[ring(0,w0,h0,0),ring(len,w1,h1,0)]
  const flat=(quad,wear,us)=>{
   const [p0,p1,p2]=quad
   e1.set(p1[0]-p0[0],p1[1]-p0[1],p1[2]-p0[2]);e2.set(p2[0]-p0[0],p2[1]-p0[1],p2[2]-p0[2])
   const n=e1.cross(e2).normalize()
   const mid=quad.reduce((s,q)=>[s[0]+q[0]/quad.length,s[1]+q[1]/quad.length,s[2]+q[2]/quad.length],[0,0,0])
   if(n.x*(mid[0]-(a[0]+b[0])/2)+n.y*(mid[1]-(a[1]+b[1])/2)+n.z*(mid[2]-(a[2]+b[2])/2)<0)n.negate()
   const na=n.toArray(),ids=quad.map((q,i)=>vertex(q,na,us[i][0],us[i][1],mat,wear,ao))
   for(let i=1;i<ids.length-1;i++)tri(ids[0],ids[i],ids[i+1])
  }
  for(let r=0;r<rings.length-1;r++)for(let j=0;j<sides;j++){
   const k=(j+1)%sides,A=rings[r],B=rings[r+1],long=!fine||r===1
   const wide=(sides<8?j%2===0:j===1||j===5)?w0:h0
   flat([A[j],A[k],B[k],B[j]],sides<8?.3:(j%2===0||!long)?.95:.12,[[0,0],[wide,0],[wide,long?len:.02],[0,long?len:.02]])
  }
  for(const R of [rings[0],rings.at(-1)])flat(R,.25,R.map((_,i)=>[Math.cos(i)*w0*.5,Math.sin(i)*h0*.5]))
 }
 // A thin aerofoil through [x,y,z,chord,thickness] sections, chord along z.
 function foil(sections,normalTo,mat=paint,{steps=5}={}){
  const lens=[]
  for(let i=0;i<=steps;i++){const t=i/steps;lens.push([.5-t,Math.sqrt(t)*(1-t)*1.9+.02])}
  const shape=[...lens,...lens.slice(1,-1).reverse().map(([a,b])=>[a,-b])]
  shape.push([.5-1,-.02])
  const outline=[...lens,...lens.slice().reverse().map(([a,b])=>[a,-b])]
  const rows=sections.map(([x,y,z,c,t])=>outline.map(([u,v])=>[x+normalTo[0]*v*t,y+normalTo[1]*v*t,z+u*c]))
  const end=sections.at(-1)
  rows.push(outline.map(()=>[end[0],end[1],end[2]]))
  skin(rows,{mat,closed:true,out:(i)=>{const s=sections[Math.min(i,sections.length-1)];return s.slice(0,3)},
   uvAt:(i,j,q)=>[Math.hypot(q[0],q[1]),q[2]],wearAt:(i,j)=>j===0||j===outline.length-1?.7:Math.abs(j-steps-.5)<1?.4:.03})
 }
 return {xyz,normal,info,uv,index,hold,vertex,tri,skin,lathe,bar,foil}
}

// Occlusion from the big masses, gathered once per vertex on the resting body.
const masses=[
 [0,.02,2.5,.56,.62,1.55],[0,.1,.2,.64,.68,1.45],[0,.28,-2.9,.17,.17,1.7],
 [.79,.18,-.25,.22,.24,1.2],[-.79,.18,-.25,.22,.24,1.2],
 [1.62,-.66,.32,.17,.17,.8],[-1.62,-.66,.32,.17,.17,.8]
]
function occlude(b,rays){
 const dirs=Array.from({length:rays},(_,i)=>{
  const y=1-(i+.5)*2/rays,r=Math.sqrt(1-y*y),a=i*2.39996
  return [r*Math.cos(a),y,r*Math.sin(a)]
 })
 for(let i=0;i<b.xyz.length/3;i++){
  if(b.info[i*4+1])continue
  const o=[0,1,2].map(k=>b.xyz[i*3+k]+b.normal[i*3+k]*.03),n=b.normal.slice(i*3,i*3+3)
  let open=0,total=0
  for(const d of dirs){
   const w=d[0]*n[0]+d[1]*n[1]+d[2]*n[2]
   if(w<=.02)continue
   total+=w
   let free=1
   for(const m of masses){
    let A=0,B=0,C=-1
    for(let k=0;k<3;k++){const p=(o[k]-m[k])/m[k+3],v=d[k]/m[k+3];A+=v*v;B+=p*v;C+=p*p}
    const D=B*B-A*C
    if(D>0&&B<0&&C>0){free=.18;break}
   }
   open+=w*free
  }
  b.info[i*4+2]=Math.round(b.info[i*4+2]*(total?.22+.78*open/total:1))
 }
}

function fuselage(b,fine){
 const cols=fine?32:16,ring=(z,grow,cut)=>Array.from({length:cols},(_,j)=>{
  const q=around(z,(j+.5)*tau/cols,grow)
  // Under the glass the hull stops at the sill and closes over as a dark deck.
  if(cut&&q[1]>sill(z)){q[1]=sill(z)-.05;q[0]*=.93}
  return q
 })
 const mids=(i,z)=>{const [,top,bottom]=station(z);return [0,mix(bottom,top,.45),z]}
 const lay=(list,mat,girth,extra={})=>{
  const rows=list.map(([z,g,cut])=>ring(z,g,cut))
  b.skin(rows,{mat,closed:true,out:i=>mids(i,list[i][0]),uvAt:(i,j,q)=>[(j+.5)/cols*girth,q[2]],...extra})
 }
 // Nose cap, cockpit and thorax, with lapped collars where the sections meet.
 const front=[[4.4,.2],[4.385,.7],[4.34,1],[4.22,1],[4.06,1],[3.9,1],[cabinTo,1]]
 for(let i=0,n=fine?8:5;i<=n;i++)front.push([mix(cabinTo-.02,cabinFrom+.02,i/n),1,true])
 front.push([cabinFrom,1],[1.2,1],[1.185,1.045],[1.1,1.055])
 for(let i=1,n=fine?7:4;i<=n;i++)front.push([mix(1.1,-.72,i/n),1.05])
 front.push([-.78,1.04],[-.8,.99],[-.95,.985],[-1.12,.985],[-1.3,.985])
 lay(front,paint,tau*.8,{
  wearAt:i=>front[i][1]===1.045||front[i][1]===1.04?.75:i<3?.5:.05,
  aoAt:(i,j,q)=>front[i][2]&&q[1]<=sill(q[2])-.04&&q[1]>sill(q[2])-.06?.22:front[i][1]===.99?.45:1
 })
 // The tail is ringed like an abdomen. Each band flares over the next.
 const tail=[],step=.4
 for(let k=0;k<8;k++){
  const z=-1.3-k*step*.98,end=z-step*.98
  tail.push([z,.95],[z-.03,.97])
  if(fine)tail.push([mix(z,end,.45),1.03])
  tail.push([end+.05,1.09],[end+.012,1.09],[end+.004,1.0])
 }

 lay(tail,paint,tau*.3,{
  wearAt:i=>{const g=tail[i][1];return g===1.09?.8:.06},
  aoAt:i=>tail[i][1]===.95||tail[i][1]===1?.38:tail[i][1]===.97?.6:1,
  boneAt:(i,j,q)=>q[2]<breakAt-.13?5:0
 })
}

function cockpit(b,fine){
 const strip=(at,n,w,h,mat=trim)=>{
  // Sweep a chamfered rail over the canopy.
  const rows=[]
  for(let i=0;i<=n;i++){
   const t=i/n,q=new T.Vector3(...at(t)),q1=new T.Vector3(...at(Math.min(1,t+.01))),q0=new T.Vector3(...at(Math.max(0,t-.01)))
   const along=q1.sub(q0).normalize(),[,top,bottom]=station(q.z)
   const up=new T.Vector3(q.x,q.y-mix(bottom,top,.4),0).normalize()
   up.addScaledVector(along,-up.dot(along)).normalize()
   const side=new T.Vector3().crossVectors(along,up)
   rows.push([[-1,-.4],[-1,.45],[-.6,1],[.6,1],[1,.45],[1,-.4]].map(([u,v])=>
    q.clone().addScaledVector(side,u*w).addScaledVector(up,v*h).toArray()))
  }
  b.skin(rows,{mat,out:(i)=>{const q=rows[i];return q[0].map((_,k)=>(q[0][k]+q[5][k])/2-0)},
   uvAt:(i,j)=>[j*w*.6,i/n*2],wearAt:(i,j)=>j===2||j===3?.7:.15})
 }
 const n=fine?12:5
 strip(t=>around(mix(cabinFrom,cabinTo+.06,t),Math.PI/2,1.004),n,.055,.045)
 for(const s of [0,1]){
  const side=a=>s?Math.PI-a:a
  strip(t=>{const z=mix(cabinFrom,cabinTo+.02,t);return around(z,side(brow(z)),1.004)},n,.05,.05)
  strip(t=>{const z=mix(cabinFrom,3.3,t);return around(z,side(mix(brow(z),Math.PI/2,mix(.5,.62,t))),1.004)},n,.024,.03)
 }
 for(const [z,lean,w] of [[cabinFrom+.03,0,.06],[2.12,.1,.036],[2.95,.22,.036],[3.5,.2,.032]])strip(t=>{
  const u=Math.abs(t-.5)*2,at=z+lean*u*u,a=brow(at)
  return around(at,mix(a,Math.PI-a,t),1.004)
 },fine?16:6,w,.036)
 // Two crew, seen through the glass.
 for(const [z,y] of [[2.86,.24],[1.86,.4]]){
  b.bar([0,y-.32,z-.3],[0,y+.24,z-.42],[.4,.12],[.3,.1],cabin,{fine:false,up:[0,0,1]})
  b.lathe([0,y-.34,z-.1],[0,y+.36,z-.12],[[0,.21],[.3,.2],[.4,.08],[.43,.105,cabin],[.52,.135],[.62,.115],[.69,.01]],fine?10:7,cloth,{stretch:.8})
  b.bar([0,y-.22,z+.42],[0,y+.02,z+.3],[.5,.16],[.44,.05],cabin,{fine:false,up:[0,0,1]})
 }
}

// Each side of the airframe is drawn once and mirrored.
function side(b,s,fine){
 const flip=new T.Matrix4().makeScale(s,1,1),seg=fine?20:10,small=fine?9:5
 b.hold(flip)
 // Engine: lipped intake with a spinner, waisted cowl, petalled hot nozzle.
 b.lathe([.76,.16,1.12],[.82,.2,-1.7],[
  [.42,.0,steel],[.5,.09,steel],[.46,.19,fan,.5],[.2,.205,rubber,.4],[.04,.22,gun,.8],[0,.25,steel],[.03,.275,steel],[.12,.295,trim],
  [.13,.31],[.5,.338],[1,.335],[1.4,.31],[1.72,.27],[1.74,.24,gun,.4],[1.81,.235,gun,.4],[1.83,.265,nozzle],[2.02,.27,nozzle],[2.32,.215,nozzle],
  [2.33,.19,nozzle],[2.05,.2,rubber,.7],[1.82,.19,lamp],[1.79,.0,lamp]
 ],seg,paint,{stretch:1.08})
 // Petal hinges round the nozzle.
 if(fine)for(let i=0,n=10;i<n;i++){
  const a=(i+.5)*tau/n,c=Math.cos(a),q=Math.sin(a)*1.08
  b.bar([.8+.275*c,.19+.275*q,-.76],[.81+.25*c,.196+.25*q,-1.08],[.035,.05],[.05,.03],nozzle,{fine:false,up:[c,q,0]})
 }
 // Cowl louvres and a blister over the gearbox.
 b.bar([1.06,.22,.42],[1.08,.24,-.26],[.09,.24],[.07,.2],louvre,{fine})
 b.bar([.6,.52,.98],[.54,.54,-.72],[.3,.24],[.26,.2],trim,{fine,bevel:.3})
 b.bar([.7,-.12,.94],[.62,-.18,-.5],[.2,.2],[.15,.16],trim,{fine,bevel:.3})
 // Stub wing, rocket pod and a finned missile on a rail.
 b.foil([[.6,-.4,.3,1.02,.085],[1.15,-.48,.24,.9,.07],[1.78,-.57,.15,.72,.055]],[.14,.99],paint,{steps:fine?5:3})
 b.bar([1.62,-.53,.52],[1.62,-.53,-.16],[.07,.14],[.06,.12],gun,{fine})
 b.lathe([1.62,-.79,1.16],[1.62,-.79,-.62],[[.03,0,tubes],[0,.17,tubes],[.02,.2,steel],[.06,.212,trim],[.4,.215,trim],[.41,.225,gun],[.49,.225,gun],[.5,.215],
  [1.2,.215],[1.21,.225,gun],[1.29,.225,gun],[1.3,.215,trim],[1.74,.2,trim],[1.78,.175,gun],[1.74,0,tubes]],fine?18:8,paint)
 b.bar([1.12,-.54,.52],[1.12,-.54,-.22],[.05,.1],[.05,.1],gun,{fine:false})
 b.lathe([1.12,-.66,1.02],[1.12,-.66,-.56],[[0,.0,gun],[.05,.045,gun],[.14,.07,bronze],[.3,.075,steel],[.32,.075,trim],[1.5,.075,trim],[1.52,.055,gun],[1.58,0,rubber]],small,trim)
 for(let i=0;i<4;i++){
  const a=tau*(i+.5)/4,c=Math.cos(a),q=Math.sin(a)
  b.bar([1.12+c*.06,-.66+q*.06,-.42],[1.12+c*.2,-.66+q*.2,-.52],[.015,.2],[.015,.1],gun,{fine:false,up:[0,0,1]})
 }
 // Folded legs, jointed like an insect's, trailing in flight.
 for(const [z,k] of [[1.52,1],[-.3,.94]]){
  const hip=[.42,-.56,z],knee=[.98*k,-.82,z-.34],heel=[.88*k,-1.36,z-.9]
  b.lathe([.3,-.55,z],[.56,-.6,z-.04],[[0,.0],[0,.13],[.05,.15],[.2,.15],[.26,.12],[.26,0]],small,gun)
  b.bar(hip,knee,[.13,.17],[.1,.13],trim,{fine,bevel:.28})
  b.lathe([knee[0]-.09,knee[1],knee[2]],[knee[0]+.09,knee[1],knee[2]],[[0,0,steel],[0,.085,steel],[.03,.1],[.15,.1],[.18,.085,steel],[.18,0,steel]],small,gun)
  b.bar(knee,heel,[.085,.12],[.06,.08],trim,{fine,bevel:.28})
  b.lathe([hip[0]+.1,hip[1]-.12,hip[2]-.16],[mix(knee[0],heel[0],.45),mix(knee[1],heel[1],.45)+.02,mix(knee[2],heel[2],.45)-.05],[[0,.042],[.38,.042],[.39,.026,steel],[.62,.026,steel]],small,bronze)
  b.bar([heel[0],heel[1]-.03,heel[2]+.34],[heel[0],heel[1]+.05,heel[2]-.38],[.13,.05],[.08,.035],gun,{fine,bevel:.35})
  b.bar([heel[0],heel[1]-.03,heel[2]+.34],[heel[0],heel[1]+.06,heel[2]+.5],[.13,.05],[.06,.03],steel,{fine:false})
 }
 // Swept tail fins with a slim clasper below each, on the broken end.
 b.hold(flip,5)
 b.foil([[.08,.4,-3.72,1.0,.05],[.5,.74,-4.02,.74,.036],[1.0,1.14,-4.42,.4,.022],[1.13,1.24,-4.56,.2,.014]],[-.62,.78],paint,{steps:fine?5:3})
 b.foil([[.1,.2,-3.86,.66,.035],[.5,.06,-4.14,.42,.026],[.84,-.06,-4.42,.16,.012]],[.32,.95],trim,{steps:3})
 b.bar([.07,.24,-4.36],[.2,.2,-4.92],[.06,.09],[.02,.03],gun,{fine})
}

// Wing gimbal, arm and actuators. The arm is modelled along its own span.
function arm(b,i,fine){
 const {s,z}=wings[i],k=i+1,small=fine?8:5
 b.hold(new T.Matrix4().makeScale(s,1,1))
 b.lathe([.6,.74,z+.38],[.6,.74,z-.38],[[0,0,rubber],[0,.1,rubber],[.03,.12,steel],[.05,.2,gun],[.12,.215,gun],[.13,.255,trim],[.25,.265,trim],[.26,.2,gun,.5],[.5,.2,gun,.5],[.51,.265,trim],[.63,.255,trim],[.64,.215,gun],[.71,.2,gun],[.73,.12,gun],[.76,.1,steel],[.76,0,rubber]].filter((_,j)=>fine||![2,4,13].includes(j)),fine?14:8,trim)
 const inWing=new T.Matrix4().makeScale(s,1,1)
 b.hold(inWing,k)
 const bellows=[[0,.1]]
 for(let i=0,n=fine?6:3;i<n;i++)bellows.push([.02+i*.4/n,.1,rubber,.5],[.02+(i+.5)*.4/n,.142,rubber],[.02+(i+1)*.4/n,.1,rubber,.5])
 b.lathe([.0,0,0],[1,0,0],[[0,.0,steel],[0,.19,gun],[.2,.17,gun],[.24,.11,gun]],small,gun,{round:.3})
 b.lathe([.22,0,0],[.7,0,0],bellows,fine?10:6,rubber)
 b.bar([.55,.02,.0],[1.36,.03,.02],[.3,.17],[.2,.1],trim,{fine,bevel:.3})
 b.bar([.62,.13,.02],[1.2,.09,.03],[.12,.07],[.07,.04],louvre,{fine:false})
 b.bar([1.24,.025,.12],[1.72,.03,.15],[.15,.12],[.06,.06],gun,{fine,bevel:.3})
 b.bar([1.24,.02,-.1],[1.6,.02,-.3],[.09,.07],[.04,.03],gun,{fine:false})
 b.lathe([1.3,.03,-.17],[1.3,.03,.25],[[0,0,steel],[0,.075,steel],[.03,.095],[.39,.095],[.42,.075,steel],[.42,0,steel]],small,bronze)
 if(fine)for(const zz of [-.11,.13])b.lathe([.3,.1,zz],[1.1,.1,zz],[[0,.03],[.36,.034],[.37,.022,steel],[.8,.022,steel]],small,bronze)
}

// Rods run from the hull to a point on the beating arm, so each end has a bone.
function rods(b,fine){
 const make=(w,i,z,reach,low)=>{
  const segs=fine?9:6,a=[w.s*.93,low,w.z+z],end=[w.s*reach,-.09,z*.5],rest=[w.s*(.6+reach*.98),.74,w.z+z*.5]
  const f=new T.Vector3(rest[0]-a[0],rest[1]-a[1],rest[2]-a[2]).normalize()
  const x=new T.Vector3().crossVectors(new T.Vector3(0,0,1),f).normalize(),y=new T.Vector3().crossVectors(f,x)
  const half=[0,1,2].map(k=>mix(a[k],rest[k],.55))
  const ring=(o,r,bone,m,wear)=>{
   b.hold(new T.Matrix4(),bone)
   return Array.from({length:segs+1},(_,j)=>{
    const t=j*tau/segs,n=x.clone().multiplyScalar(Math.cos(t)).addScaledVector(y,Math.sin(t))
    return b.vertex([o[0]+n.x*r,o[1]+n.y*r,o[2]+n.z*r],n.toArray(),t*.1,o[1],m,wear,.8)
   })
  }
  const join=(p,q)=>{for(let j=0;j<segs;j++){b.tri(p[j],q[j],p[j+1]);b.tri(p[j+1],q[j],q[j+1])}}
  join(ring(a,.055,0,gun,.1),ring(half,.05,0,gun,.6))
  // Its far end is laid out in the wing's frame, so orient by the hull end.
  const p=ring(half,.03,0,steel,.2),q=ring(end,.03,i+1,steel,.2)
  for(let j=0;j<segs;j++)b.index.push(p[j],p[j+1],q[j],p[j+1],q[j+1],q[j])
 }
 wings.forEach((w,i)=>{make(w,i,.17,.78,.34);make(w,i,-.17,.72,.32)})
}

function spine(b,fine){
 b.hold()
 // Dorsal ridge, grilles and mast.
 b.bar([0,.96,1.02],[0,.88,-.74],[.42,.18],[.26,.14],trim,{fine,bevel:.34})
 b.bar([0,1.05,.72],[0,1.03,-.28],[.24,.08],[.2,.07],louvre,{fine,bevel:.3})
 b.bar([0,.86,-.7],[0,.62,-1.36],[.22,.16],[.1,.08],trim,{fine,bevel:.34})
 b.lathe([0,1.02,-.44],[0,1.36,-.56],[[0,.03],[.14,.024],[.36,.008]],6,gun)
 b.lathe([.0,1.0,.98],[0,1.2,.96],[[0,.12],[.05,.13,gun],[.1,.12,gun],[.16,.07,gun],[.17,0,gun]],fine?12:8,gun)
 // Belly keel, chin gun and sensor eye.
 b.bar([0,-.75,1.6],[0,-.62,-.5],[.46,.14],[.3,.12],trim,{fine,bevel:.34})
 b.bar([0,-.82,.95],[0,-.79,.1],[.34,.07],[.3,.06],louvre,{fine,bevel:.3})
 b.lathe([0,-.58,3.1],[0,-.96,3.06],[[0,.24],[.12,.25,gun],[.2,.24,trim],[.34,.18,gun],[.38,.08,gun],[.38,0,gun]],fine?16:9,gun)
 for(const x of [-.055,.055])b.lathe([x,-.86,3.14],[x,-.89,4.25],[[0,.05],[.2,.055],[.24,.034,steel],[.86,.027,steel],[.87,.043,gun],[1.09,.043,gun],[1.1,.02,rubber],[1,0,rubber]],fine?9:6,gun)
 b.lathe([0,-.5,4],[0,-.54,4.42],[[0,.17],[.18,.17,gun],[.24,.15,gun],[.3,.1,rubber],[.33,0,rubber]],fine?14:8,gun)
 for(const s of [-1,1]){
  // Pitot probes, cheek intakes and small aerials break the outline.
  b.lathe([s*.3,-.32,4.02],[s*.33,-.33,4.86],[[0,.024],[.5,.016,steel],[.84,.005,steel]],5,gun)
  b.bar([s*.63,-.3,2.7],[s*.72,-.32,1.7],[.1,.24],[.17,.3],trim,{fine,bevel:.35})
  b.bar([s*.635,-.3,2.74],[s*.635,-.3,2.68],[.075,.18],[.075,.18],rubber,{fine:false})
 }
 b.hold(new T.Matrix4(),5)
 b.foil([[0,.16,-3.7,.7,.03],[0,-.14,-3.98,.46,.02],[0,-.36,-4.2,.18,.012]],[1,0],trim,{steps:3})
 b.lathe([0,.28,-4.4],[0,.27,-4.78],[[0,.12],[.1,.09,steel],[.2,.05,gun],[.3,.036,gun],[.33,.028,lamp],[.345,0,lamp]],fine?10:6,gun)
 b.lathe([0,.42,-2.6],[0,.72,-2.74],[[0,.018],[.3,.006]],5,gun)
}

function body(fine){
 const b=shell(fine)
 b.hold()
 fuselage(b,fine);cockpit(b,fine);spine(b,fine)
 rods(b,fine)
 side(b,1,fine);side(b,-1,fine)
 for(let i=0;i<4;i++)arm(b,i,fine)
 occlude(b,fine?26:14)
 return b
}

// Outline of a membrane. s runs from the arm to the tip; returns front and rear edges.
function planform(s,fore){
 const end=clamp((s-.8)/.2),front=.17+.05*Math.sin(s*2.6)-.028*Math.exp(-(((s-.5)/.035)**2))-.3*(1-Math.sqrt(1-Math.min(1,end**3)))
 const width=fore?.16+.66*ease(-.05,.42,s)-.16*ease(.5,.95,s):.2+1.0*ease(-.06,.26,s)-.48*ease(.34,.95,s)
 const rear=.12-width+(width-.26)*(1-Math.sqrt(1-Math.min(1,clamp((s-.74)/.26)**2.6)))
 return [front,s>=1?front:Math.min(rear,front-.004)]
}
function membranes(fine){
 const xyz=[],data=[],index=[],cols=fine?13:9,rows=fine?2:1
 for(let w=0;w<4;w++){
  const {s:side,fore}=wings[w],base=xyz.length/3
  // Closer stations towards the tip, where the outline turns.
  const spread=i=>{const t=i/cols;return t<.6?t*1.22:1-(1-.732)*((1-t)/.4)**1.7}
  for(let i=0;i<=cols;i++){
   const s=i===cols?1:spread(i),[a,b]=planform(Math.min(s,.995),fore)
   for(let j=0;j<=rows;j++){
    const c=j/rows
    xyz.push(side*mix(root,tip,s),.05*Math.sin(c*Math.PI)*(1-s*.5),mix(a,b,c));data.push(s,c,w,0)
   }
  }
  for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
   const q=base+i*(rows+1)+j,r=q+rows+1
   index.push(q,r,q+1,q+1,r,r+1)
  }
  // The leading spar has thickness, so a wing seen edge on keeps its line.
  const spar=xyz.length/3,sides=3
  for(let i=0;i<=cols;i++){
   const s=i===cols?1:spread(i),[a]=planform(Math.min(s,.995),fore),r=mix(.058,.018,s)
   for(let j=0;j<sides;j++){
    const t=j*tau/sides+.4
    xyz.push(side*mix(root-.02,tip,s),r*.8*Math.sin(t),a+r*Math.cos(t));data.push(s,Math.sin(t),w,1)
   }
  }
  for(let i=0;i<cols;i++)for(let j=0;j<sides;j++){
   const q=spar+i*sides,k=(j+1)%sides
   index.push(q+j,q+sides+j,q+k,q+k,q+sides+j,q+sides+k)
  }
 }
 return {xyz,data,index}
}

// Shared by the membranes and the sweep they leave. Angles match bones() below.
const beating=`
uniform float beatTime,flap,burn;
uniform vec4 hinge[4],ruin[4];
uniform vec2 phase[4];
vec3 flex(vec3 q,int w,float s,float t){
 float side=hinge[w].w;
 // The tip trails the root, so the span bends through each stroke.
 float a=${omega}.*t+phase[w].y-s*s*.62;
 float up=${lift}+ruin[w].x*burn+${stroke}*flap*sin(a)+.07*s*s;
 float pitch=-${feather}*flap*cos(a)*(.35+1.1*s)-.05+burn*ruin[w].z*s;
 float fold=burn*ruin[w].y;
 // A wrecked wing breaks at the nodus.
 float out_=max(0.,q.x*side-3.66)*step(.001,abs(fold));
 if(out_>0.){q.x-=side*out_*(1.-cos(fold));q.y+=out_*sin(fold);}
 q.yz=mat2(cos(pitch),sin(pitch),-sin(pitch),cos(pitch))*q.yz;
 float yaw=-side*(phase[w].x+burn*ruin[w].w);
 q.xz=mat2(cos(yaw),-sin(yaw),sin(yaw),cos(yaw))*q.xz;
 float roll=side*up;
 q.xy=mat2(cos(roll),sin(roll),-sin(roll),cos(roll))*q.xy;
 return q+hinge[w].xyz;
}
`
// Per wing when wrecked: droop, fold at the nodus, twist and sweep, then how
// much span survives.
const ruins=[[.55,-1.25,.5,-.25],[-.85,.7,-.4,-.5],[-.5,.2,.8,-.75],[.3,-.4,-.3,-.35]]
const survive=[.62,.97,.3,.8]

const bodyVertex=`
attribute vec4 info;
attribute vec2 skinUV;
uniform mat4 bones[6];
uniform float burn;
varying vec3 rest,at,sunAt;
varying vec2 suv;
varying float part,open,wear;
void main(){
 part=info.x;open=info.z/255.;wear=info.w/255.;
 rest=position;suv=skinUV;
 int k=int(info.y+.5);
 vec3 q=position,m=normal;
 if(burn>0.){
  // Buckle the frame and crush the nose. Shift by place alone, so the faces
  // that meet at an edge stay together.
  vec3 dent=vec3(noise(q.zy*1.5+q.x),noise(q.zx*1.7+q.y+9.),noise(q.xy*1.9+q.z+4.))-.5;
  dent+=.45*(vec3(noise(q.zy*3.9+5.),noise(q.zx*4.3),noise(q.yz*4.1+2.))-.5);
  q+=dent*(k==0||k==5?.34:.16)*burn;
  if(k==0){
   float nose=smoothstep(2.4,4.4,q.z)*burn;
   q.y+=nose*(.34+.3*dent.x);q.z-=nose*.7;q.x+=nose*.22;
  }
 }
 q=(bones[k]*vec4(q,1.)).xyz;m=mat3(bones[k])*m;
 at=q;sunAt=sun*mat3(modelMatrix);
 p=(modelMatrix*vec4(q,1.)).xyz;v=mat3(modelMatrix)*m;
 ${project}
}`
const lighting=`
// Reflection and fill: the sky above, bright sand below.
vec3 around(vec3 d){
 return mix(vec3(.60,.466,.327),sky(d),smoothstep(-.14,.1,d.y));
}
vec3 fill(vec3 n){
 return mix(vec3(.68,.525,.36),vec3(.52,.54,.55),smoothstep(-.9,.9,n.y));
}
`
const bodyFragment=`
uniform float burn,power;
uniform mat4 modelMatrix;
varying vec3 rest,at,sunAt;
varying vec2 suv;
varying float part,open,wear;
${lighting}
// Soft shadow of one ellipsoid along the sun.
float block(vec3 c,vec3 r){
 vec3 o=(at-c)/r,d=sunAt/r;
 float k=dot(o,d);
 if(k>=0.)return 1.;
 float dd=dot(d,d);
 return max(smoothstep(.72,1.12,length(o-d*k/dd)),1.-smoothstep(0.,.25,-k/sqrt(dd)));
}
vec3 bump(vec3 n,float h){
 vec3 a=dFdx(p),b=dFdy(p),r=cross(b,n),s=cross(n,a);
 float det=dot(a,r);
 return normalize(abs(det)*n-sign(det)*(dFdx(h)*r+dFdy(h)*s));
}
float line(float d,float w,float px){return clamp((w-d)/px+.5,0.,1.)*min(1.,2.*w/px);}
void main(){
 int m=int(part+.5);
 vec3 eye=normalize(cameraPosition-p),n=normalize(v);
 bool inside=!gl_FrontFacing;
 if(inside)n=-n;
 vec2 q=suv;
 float px=max(1e-4,length(fwidth(q))*.8);
 bool skin=m==${paint};
 bool painted=skin||m==${trim};
 // Lapped sheets with rivets, and a hatch in some of them.
 float seam=0.,rivet=0.,panel=.5,sheet=0.;
 if(skin){
  vec2 size=rest.z<-1.29?vec2(.3142,.392):vec2(.6283,.52);
  bool fin=rest.z<-3.3&&abs(rest.x)>.17||rest.y<-.3&&abs(rest.x)>.62&&rest.y>-.6;
  if(fin)size=vec2(.31,1.7);
  vec2 g=q/size+(fin?vec2(0.,.35):vec2(0.));
  float row=floor(g.y);
  if(!fin)g.x+=.5*mod(row,2.);
  vec2 cell=floor(g),f=(.5-abs(fract(g)-.5))*size;
  sheet=hash(cell+3.7);panel=hash(cell+9.1);
  float d=min(f.x,f.y);
  seam=line(d,.0055,px);
  float run=f.x<f.y?q.y:q.x;
  float hatch=abs(d-.105);
  if(panel>.62&&min(size.x,size.y)>.4)seam=max(seam,.7*line(hatch,.004,px)*step(.105-.02,d));
  float show=1.-smoothstep(.014,.034,px);
  if(show>0.){
   vec2 dot_=vec2(d-.028,(fract(run/.058)-.5)*.058);
   rivet=show*(1.-smoothstep(.0048,.0048+max(px,.003),length(dot_)));
  }
  if(burn>0.){
   // Sheets are gone, with curled and ragged edges, showing the frames inside.
   float ragged=noise(rest.zy*7.+rest.x*3.)*.12+noise(rest.zx*19.)*.05;
   float lost=step(1.-burn*.3,fract(sheet*7.3+panel*3.1));
   if(lost>0.&&d>.09*(2.-burn)-.09+ragged-.035)discard;
   float cut=rest.z-(${breakAt}-.12)+.34*(noise(rest.xy*9.)-.5);
   if(abs(cut)<.085*min(1.,burn*3.))discard;
  }
 }
 vec2 w=rest.z*vec2(.7,1.)+vec2(rest.y,rest.x)*1.3+rest.xy*.6;
 float broad=noise(w*1.3),mid=.68*noise(vec2(rest.z*4.+rest.y*3.,rest.y*4.7-rest.x*4.-rest.z*2.))+.32*noise(vec2(rest.z*9.-rest.x*6.,rest.y*10.+rest.z*5.)),fineN=noise(vec2(rest.z*17.+rest.y*5.,rest.x*19.-rest.y*13.));
 // Everything finer than a pixel settles to its average.
 fineN=mix(.5,fineN,1.-smoothstep(.018,.045,px));
 float detail=1.-smoothstep(.012,.05,px);
 // Streaks blown aft along the airframe.
 float streak=mix(.5,noise(vec2(rest.z*1.5,(abs(rest.x)+rest.y*1.7)*17.)),1.-smoothstep(.022,.06,px));
 float grain=mix(.5,noise(vec2(rest.z*61.,rest.y*57.+rest.x*49.)),1.-smoothstep(.004,.016,px));
 float height=0.;
 if(painted)height=.012*mid*(skin?1.:.3)+.02*broad-.006*seam*detail+.004*rivet+.0016*grain;
 n=bump(n,height);

 vec3 c;float gloss=.25,shine=18.,mirror=.05;
 if(painted){
  // Faded two-tone desert paint over primer over alloy.
  float camo=smoothstep(.38,.62,noise(rest.zy*vec2(.5,.8)+rest.x*.4+2.3)+.1*(fineN-.5));
  c=mix(vec3(.345,.304,.238),vec3(.247,.232,.196),camo);
  c*=.88+.24*panel*float(skin)+.12*(mid-.5)+.1*(grain-.5)+.14*(streak-.5);
  if(skin)c=mix(c,c*vec3(1.09,.98,.86),step(.7,sheet)*.7);
  // A worn ochre band on the abdomen and one round the collar.
  float band=step(-3.68,rest.z)*step(rest.z,-3.29)*step(abs(rest.x),.4)+step(1.01,rest.z)*step(rest.z,1.12);
  c=mix(c,vec3(.52,.285,.105)*(.8+.4*mid),band*float(skin)*smoothstep(.3,.46,mid*.6+streak*.5)*.85);
  // Chips start at edges, seams and rivets.
  float exposed=wear*.62+seam*.2+rivet*.25+.3*smoothstep(.55,.9,broad);
  vec2 tilt=mat2(.8,.6,-.6,.8)*vec2(rest.z,rest.y*.8+rest.x*.7);
  float flake=.34*noise(tilt*23.)+.3*noise(tilt*vec2(51.,58.)+7.)+.2*noise(tilt*117.);
  float chip=smoothstep(.79,.85,exposed*.58+flake+.08*mid)*smoothstep(.05,.3,exposed);
  chip=mix(chip,.12*exposed,1.-detail);
  float scratch=smoothstep(.83,.9,noise(vec2(rest.z*3.1+rest.y*2.,(rest.y-abs(rest.x)*.7)*83.)))*detail*.4*smoothstep(.4,.7,broad);
  c=mix(c,vec3(.31,.2,.135),smoothstep(.62,.82,exposed*.58+flake+.08*mid)*.4);
  c=mix(c,vec3(.47,.44,.39)*(.8+.4*grain),max(chip,scratch));
  gloss=.2+.5*chip;shine=mix(14.,40.,chip);mirror=.035+.13*chip;
  c*=1.-.62*seam-.1*rivet;
 }else if(m==${gun}){c=vec3(.135,.127,.115)*(.75+.5*mid);c=mix(c,vec3(.45,.42,.37),wear*smoothstep(.35,.75,fineN)*.75);gloss=.5;shine=30.;mirror=.09;
 }else if(m==${steel}){c=vec3(.42,.4,.37)*(.65+.6*streak);gloss=.95;shine=52.;mirror=.3;
 }else if(m==${rubber}){c=vec3(.052,.047,.043)*(.7+.7*mid);gloss=.12;shine=8.;mirror=.02;
 }else if(m==${nozzle}){
  // Straw, bronze and blue bands left by the heat.
  float heat=smoothstep(-.72,-1.18,rest.z)+.2*(mid-.5);
  c=mix(vec3(.33,.27,.21),vec3(.36,.205,.11),smoothstep(.0,.45,heat));c=mix(c,vec3(.165,.165,.19),smoothstep(.45,.9,heat));
  c*=.6+.7*streak;gloss=.7;shine=30.;mirror=.2;
 }else if(m==${bronze}){c=vec3(.40,.262,.125)*(.6+.7*mid);gloss=.8;shine=44.;mirror=.2;
 }else if(m==${cloth}){c=vec3(.21,.18,.15)*(.7+.6*fineN);mirror=.0;gloss=.05;
 }else if(m==${cabin}){c=vec3(.07,.066,.06);gloss=.3;
 }else if(m==${tubes}){
  // Seven launch tubes in a face plate.
  vec2 h=suv/.108,near=vec2(9.);
  h.x/=.866;float col=floor(h.x+.5);h.y+=.5*mod(col,2.);
  near=vec2((h.x-col)*.866,h.y-floor(h.y+.5));
  float hole=1.-smoothstep(.33,.33+max(.05,px*9.),length(near));
  float lip=smoothstep(.26,.36,length(near))*(1.-smoothstep(.38,.46,length(near)));
  c=mix(vec3(.3,.27,.22),vec3(.02),hole*(1.-smoothstep(.17,.18,length(suv))))+.18*lip;
 }else if(m==${louvre}){
  float slat=fract(suv.y/.085),soft=1.-smoothstep(.02,.07,px);
  c=vec3(.2,.185,.155)*(.8+.4*mid);
  c*=mix(.62,.14+.95*smoothstep(.1,.75,slat)*(1.-smoothstep(.9,1.,slat)),soft);
  n=normalize(n+mat3(modelMatrix)*vec3(0.,0.,.55)*soft*smoothstep(.1,.5,slat));
 }else if(m==${fan}){
  float a=atan(suv.y,suv.x);
  c=vec3(.2,.19,.17)*(.25+.9*abs(fract(a*2.86)-.5)*2.)*(.3+2.*length(suv));gloss=.6;mirror=.12;
 }else c=vec3(.1);

 // Soot from the nozzles and dust settled on whatever faces up.
 float soot=smoothstep(-.95,-1.6,rest.z)*(1.-smoothstep(-2.6,-4.6,rest.z))*smoothstep(.15,.75,streak*.7+mid*.45)*float(painted);
 soot=max(soot,smoothstep(-.35,-.9,rest.z)*smoothstep(.5,.9,abs(rest.x))*float(skin)*(.35+.6*streak)*step(rest.z,-.2)*step(-1.3,rest.z));
 c=mix(c,vec3(.055,.048,.042),soot*.68);
 float settle=smoothstep(.25,.95,n.y+.5*(mid-.5))*.6+.26*(1.-open)*smoothstep(-.2,.5,n.y);
 settle+=.24*smoothstep(.5,.85,streak)*smoothstep(-.6,.2,n.y);
 float dust=clamp(settle*(.3+.7*broad+.3*fineN)*(m==${rubber}||m==${cabin}||m==${tubes}||m==${fan}?.25:1.),0.,.72);
 c=mix(c,vec3(.60,.468,.318)*(.85+.3*fineN),dust*(1.-.6*burn));
 gloss*=1.-dust*.8;mirror*=1.-dust*.8;

 float scorch=0.;
 if(burn>0.){
  // Char spreads from the engines. Bare alloy shows where paint has flaked.
  float near=1.-smoothstep(.5,3.9,length(at-vec3(0.,.1,-.6)));
  scorch=smoothstep(.38,.62,burn*(.18+.42*near)+.5*(mid-.5)+.6*(broad-.5)+.14*(fineN-.5));
  vec3 ash=mix(vec3(.058,.051,.046),vec3(.30,.275,.245),smoothstep(.5,.85,fineN*.5+mid*.3+streak*.25));
  c=mix(c*(1.-.22*burn),ash,scorch*.9);
  gloss*=1.-.7*scorch;mirror*=1.-.8*scorch;
 }
 // Glints on parts thinner than a pixel would sparkle, so dull them far away.
 float far=smoothstep(12.,38.,length(cameraPosition-p));
 gloss*=1.-.75*far;mirror*=1.-.5*far;shine=mix(shine,10.,far);
 n=normalize(mix(n,normalize(v)*(inside?-1.:1.),.8*far));
 float ao=mix(open*(1.-.5*seam),.5+.5*open,.35*far);
 if(inside){
  // Frames and stringers behind a missing sheet.
  float ribs=max(smoothstep(.36,.44,abs(fract(rest.z*3.6)-.5)),smoothstep(.4,.46,abs(fract(suv.x*4.)-.5)));
  c=mix(vec3(.022,.019,.017),vec3(.19,.155,.12),ribs)*(.6+.6*mid);ao*=.6;mirror=0.;gloss=.05;
 }
 float facing=max(0.,dot(n,sun)),lit=0.;
 if(facing>0.){
  lit=visibility(n)*block(vec3(0.,.1,.3),vec3(.7,.74,1.6))*block(vec3(0.,.0,2.5),vec3(.6,.66,1.7))*mix(.35,1.,open);
  lit*=block(vec3(.79,.18,-.2),vec3(.28,.31,1.25))*block(vec3(-.79,.18,-.2),vec3(.28,.31,1.25));
 }
 vec3 warm=vec3(1.66,1.36,.97);
 vec3 r=reflect(-eye,n);
 float rim=pow(1.-max(0.,dot(n,eye)),4.);
 vec3 light=c*(fill(n)*1.12*ao+warm*facing*lit);
 light+=around(r)*(mirror+rim*(.05+.32*mirror+.12*gloss))*ao;
 light+=warm*gloss*.5*pow(max(0.,dot(n,normalize(sun+eye))),shine)*lit;
 if(m==${lamp})light=rest.z<-4.?vec3(.62,.1,.045)*(1.-burn)+.03:mix(vec3(.05,.04,.035),vec3(.92,.36,.11),(.16+.3*power)*(1.-burn)*smoothstep(.26,.02,length(suv)));
 if(m==${nozzle}&&inside)light=mix(light,vec3(.5,.18,.05),.3*power*(1.-burn));
 // Embers creep along the edge of the char.
 light+=vec3(1.,.3,.05)*burn*smoothstep(.12,.0,abs(scorch-.5))*smoothstep(.66,.86,fineN)*.75*detail;
 gl_FragColor=vec4(haze(light),1.);
}`

const glassFragment=`
uniform float burn;
varying vec3 rest;
varying vec2 suv;
${lighting}
void main(){
 vec3 eye=normalize(cameraPosition-p),n=normalize(v);
 if(!gl_FrontFacing)n=-n;
 float smear=noise(rest.zy*vec2(2.,3.4)+rest.x),fine=noise(vec2(rest.z*23.,rest.x*21.+rest.y*17.));
 n=normalize(n+.03*(vec3(noise(rest.zy*3.),smear,noise(rest.xz*3.))-.5));
 float crack=0.;
 if(burn>0.){
  // Shattered panes: cells drop out and cracks catch the light.
  vec2 g=vec2(rest.z*3.3+smear,atan(rest.y,rest.x)*3.1+fine*.25),i=floor(g),f=abs(fract(g)-.5);
  if(hash(i)<burn*.62)discard;
  crack=burn*smoothstep(.43,.5,max(f.x,f.y));
 }
 float edge=pow(1.-max(0.,dot(n,eye)),4.),glint=pow(max(0.,dot(n,normalize(sun+eye))),260.);
 vec3 c=around(reflect(-eye,n))*(.24+.76*edge);
 float dust=smoothstep(.35,.95,smear*.7+.35*fine)*(.12+.3*max(0.,n.y))+.32*smoothstep(.12,-.1,rest.y-.3);
 float a=clamp(.5+.5*edge,0.,1.);
 vec3 tint=vec3(.075,.062,.042);
 vec3 light=tint*a*.6+c;
 light=mix(light,vec3(.66,.535,.38)*(.5+.75*max(0.,dot(n,sun))),dust*.62);
 a=mix(a,1.,dust*.45);
 light+=vec3(1.,.9,.68)*(glint*1.6+pow(max(0.,dot(n,normalize(sun+eye))),24.)*.12)+crack*.45;
 a=max(a,crack);
 gl_FragColor=vec4(haze(light/a)*a,a);
}`

const wingVertex=ghosts=>`
attribute vec4 data;
${beating}
uniform float shutter;
varying vec4 cell;
varying vec2 metres;
varying vec3 along;
varying float wing,fast;
void main(){
 int w=int(data.z+.5);
 float t=beatTime+shutter*((float(gl_InstanceID)+.5)/${ghosts}.-.5);
 cell=data;wing=data.z;metres=vec2(abs(position.x),position.z);
 vec3 q=flex(position,w,data.x,t);
 // Take the surface frame from two nearby points, bends and all.
 float side=hinge[w].w;
 vec3 u=flex(position+vec3(side*.05,0.,0.),w,data.x+.0106,t)-q;
 vec3 r=flex(position+vec3(0.,0.,.05),w,data.x,t)-q;
 vec3 m=normalize(cross(r,u))*side;
 if(data.w>.5)m=normalize(m*data.y+normalize(r)*.5);
 // Metres between two slices. Whatever is thinner than that must thin out.
 fast=length(flex(position,w,data.x,t+shutter/${ghosts}.)-q);
 p=(modelMatrix*vec4(q,1.)).xyz;v=mat3(modelMatrix)*m;along=mat3(modelMatrix)*normalize(u);
 ${project}
}`
const wingFragment=(ghosts,mobile)=>`
uniform float burn;
uniform vec4 survive;
varying vec4 cell;
varying vec2 metres;
varying vec3 along;
varying float wing,fast;
${lighting}
float line(float d,float w,float px){return clamp((w-d)/px+.5,0.,1.)*min(1.,2.*w/px);}
// Distance to the walls of an irregular net, in cells.
float net(vec2 q){
 vec2 i=floor(q),f=fract(q);
 float a=9.,b=9.;
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
  vec2 g=vec2(float(x),float(y)),k=i+g;
  float h=fract(sin(dot(k,vec2(12.99,78.23)))*4375.5);
  vec2 o=g+vec2(.5)+.62*(vec2(h,fract(h*57.3))-.5)-f;
  float d=dot(o,o);
  if(d<a){b=a;a=d;}else b=min(b,d);
 }
 return .5*(sqrt(b)-sqrt(a));
}
void main(){
 float s=cell.x,c=cell.y;
 vec3 eye=normalize(cameraPosition-p),n=normalize(v);
 if(dot(n,eye)<0.)n=-n;
 float px=max(length(fwidth(metres))*.75,1e-4);
 float vein=0.,A,stain=0.,web=0.,keep=1.;
 if(burn>0.){
  int w=int(wing+.5);
  float end=mix(1.02,survive[w],min(1.,burn*1.6));
  float ragged=noise(vec2(metres.y*5.,wing*7.))*.15+noise(vec2(metres.y*19.,wing))*.03;
  if(s>end+ragged-.12)discard;
  // Rents run between the veins, from the rear edge inwards.
  float rent=noise(vec2(metres.x*2.3+wing*5.,metres.y*1.1))*.75+.3*c+.1*noise(metres*13.);
  if(cell.w<.5&&rent+.6*smoothstep(end-.3,end,s)*step(end,.99)>1.12-.42*burn&&c>.16)discard;
 }
 bool spar=cell.w>.5;
 float thin=smoothstep(.0,.3,c);
 if(spar){vein=1.;A=.985;}
 else{
  // Long veins fan from the root, closely pleated by the leading edge.
  float bow=c+.13*sin(s*3.)*c*(1.-c);
  float chord=1.*mix(.5,.95,smoothstep(0.,.4,s));
  float wide=px/chord;
  float fan=0.;
  fan=max(fan,line(abs(bow-.12),.017*(1.-.5*s),wide));
  fan=max(fan,line(abs(bow-.235-.05*s),.014*(1.-.5*s),wide));
  float k=s-.16;
  fan=max(fan,line(abs(bow-(.36+.5*k*k)),.0105,wide));
  fan=max(fan,line(abs(bow-(.5+.62*k*k*step(0.,k))),.0095,wide));
  fan=max(fan,line(abs(bow-(.66+.95*k*k*step(0.,k))),.0085,wide));
  fan=max(fan,line(abs(bow-(.83+1.5*k*k*step(0.,k))),.008,wide));
  // Rungs between the front veins; an open net behind them.
  float rung=abs(fract(metres.x*6.4+.15*c)-.5)/6.4;
  float ladder=line(rung,.0085,px)*(1.-smoothstep(.22,.27,bow-.05*s));
  ${mobile?`vec2 h=metres*vec2(5.2,6.8);h.y+=.22*noise(metres*3.);h.x+=.5*mod(floor(h.y),2.);
  vec2 f=.5-abs(fract(h)-.5);float gap=min(f.x+.18*abs(fract(h.y)-.5),f.y)/6.;`:`float gap=net(vec2(metres.x*(6.2+3.*s),metres.y*9.6)+wing*3.)/8.4;`}
  web=line(gap,.0062,px)*smoothstep(.2,.28,bow-.05*s);
  float border=line(1.-c,.022,wide);
  // Dark joint half way out and a stained cell near the tip.
  float nodus=(1.-smoothstep(.0,.014,abs(s-.505+.05*c)))*(1.-smoothstep(.2,.3,c));
  stain=smoothstep(.845,.852,s)*(1.-smoothstep(.918,.925,s))*(1.-smoothstep(.13,.15,c));
  vein=max(max(fan,ladder),max(web*.88,max(border,nodus)));
  vein=max(vein,(1.-smoothstep(.0,.05,s))*.9);
  A=.36;
 }
 // Smoked resin: clear face on, denser at a glancing angle and by the root.
 float view=abs(dot(n,eye)),edge=pow(1.-view,3.);
 float cloud=noise(metres*vec2(1.3,2.6)+wing*4.);
 float dirt=noise(metres*vec2(7.,9.)+wing);
 vec3 film=mix(vec3(.30,.245,.17),vec3(.385,.325,.235),cloud);
 float toSun=dot(n,sun),same=max(0.,toSun),through=max(0.,-toSun);
 float gaze=max(0.,dot(-eye,sun));
 vec3 warm=vec3(1.24,1.045,.78);
 vec3 light=film*(fill(n)*1.15+warm*.62*same);
 // Backlit, the membrane glows amber and the net stands out black.
 light+=vec3(.98,.61,.25)*through*(.30+.75*pow(gaze,5.))*(.7+.5*cloud);
 vec3 r=reflect(-eye,n);
 float film_=.5+.5*cos(6.283*(view*1.7+cloud*.9+s*.6));
 vec3 sheen=mix(vec3(.86,.93,.90),vec3(1.05,.86,.72),film_);
 light+=around(r)*sheen*(.09+.62*edge);
 float hot=pow(max(0.,dot(n,normalize(sun+eye))),36.);
 light+=vec3(1.,.86,.62)*hot*.75;
 float dust=(1.-smoothstep(.1,.75,s))*.35*dirt+.2*smoothstep(.62,.9,dirt);
 light=mix(light,vec3(.62,.49,.34)*(.42+.75*abs(toSun)),dust);
 vec3 rib=(spar?mix(vec3(.12,.108,.092),vec3(.34,.3,.24),smoothstep(.55,.85,noise(metres*vec2(9.,40.)))):vec3(.10,.076,.052));
 rib=rib*(fill(n)*1.2+warm*same)+vec3(.55,.32,.12)*through*.18+around(r)*edge*.2;
 if(spar)rib+=vec3(1.,.86,.62)*.35*pow(max(0.,1.-pow(dot(normalize(along),normalize(sun+eye)),2.)),60.)*step(0.,toSun);
 light=mix(light,vec3(.27,.105,.035)*(.6+.8*same+.9*through),stain*.92);
 A=mix(A,.93,stain);
 A=clamp(A+.42*edge+dust*.4+.12*same,0.,.96);
 float blur=smoothstep(.02,.13,fast);
 // Fast veins melt into their average.
 if(!spar)vein=mix(vein,.2+.25*(1.-c),blur*.85);
 light=mix(light,rib,vein);A=mix(A,mix(.965,.62,blur),vein);
 if(spar)A=mix(.985,.16,smoothstep(.015,.09,fast));
 A*=1.-blur*max(spar?0.:max(.85*smoothstep(.55,1.,c),.6*(1.-smoothstep(.0,.14,c))),.86*smoothstep(.62,.98,s));
 if(burn>0.){
  float singe=smoothstep(.35,.75,noise(metres*2.1+wing*3.)+.3*burn-.15)*burn;
  light=mix(light,vec3(.035,.03,.027),singe*.86);A=mix(A,.95,singe*.6);
 }
 // Share the opacity between the slices of the shutter.
 float a=1.-pow(1.-A,1./${ghosts}.);
 gl_FragColor=vec4(haze(light)*a,a);
}`

// The film a beating wing leaves behind over a longer exposure.
const sweepVertex=`
attribute vec3 data;
${beating}
varying vec2 st;
varying vec3 across;
void main(){
 int w=int(data.z+.5);
 st=data.xy;
 float side=hinge[w].w,s=data.x,r=mix(${root}+.5,${tip}-.04,s),t=beatTime-data.y*.062+.006;
 vec3 q=flex(vec3(side*r,0.,-.12),w,s,t);
 vec3 u=flex(vec3(side*(r+.05),0.,-.12),w,s,t)-q,k=flex(vec3(side*r,0.,-.12),w,s,t+.001)-q;
 across=mat3(modelMatrix)*cross(u,k)/max(length(u)*length(k),1e-6);
 p=(modelMatrix*vec4(q,1.)).xyz;
 ${project}
}`
const sweepFragment=`
uniform float flap,burn;
varying vec2 st;
varying vec3 across;
${lighting}
void main(){
 vec3 eye=normalize(cameraPosition-p);
 float face=abs(dot(normalize(across+1e-5),eye));
 float a=flap*(1.-burn)*face*(.12*pow(1.-st.y,1.3)+.42*smoothstep(.0,.05,st.y)*(1.-smoothstep(.08,.22,st.y)))*smoothstep(0.,.16,st.x)*(1.-smoothstep(.93,1.,st.x));
 a*=1.-.35*st.x;
 float gaze=pow(max(0.,dot(-eye,sun)),4.);
 vec3 c=mix(vec3(.30,.245,.18),vec3(.74,.55,.33),gaze*.8);
 gl_FragColor=vec4(haze(c)*a,a);
}`

// Thin exhaust in flight; a rolling black column once hit.
const smokeVertex=count=>`
uniform float beatTime,power,burn;
varying vec2 uvq,seedUV;
varying vec4 tint;
void main(){
 float id=float(gl_InstanceID),u=id/${count}.;
 vec3 seed=vec3(hash(vec2(id,5.)),hash(vec2(id,13.)),hash(vec2(id,27.)));
 float age=fract(u+beatTime*mix(1.9,.42,burn)),side=mod(id,2.)*2.-1.;
 vec3 from=mix(vec3(side*.82,.2,-1.3),vec3((seed.x-.5)*1.1,.55,-.9+seed.z*1.4),burn);
 vec3 back=normalize(mat3(modelMatrix)*vec3(0.,0.,-1.));
 p=(modelMatrix*vec4(from,1.)).xyz;
 p+=back*age*mix(2.7,1.6+2.*seed.y,burn)+vec3(0.,burn*(age*5.5+.6*age*age),0.);
 p+=(seed-.5)*age*mix(.3,1.5,burn);
 float r=mix(.13+.42*age,.34+1.75*age,burn);
 float a=mix(.13*power*(1.-age)*smoothstep(0.,.08,age),.78*(1.-age)*smoothstep(0.,.06,age),burn);
 vec3 c=mix(vec3(.30,.25,.20),mix(vec3(.045,.038,.034),vec3(.25,.21,.175),age),burn);
 c=mix(c,vec3(1.15,.48,.12),burn*(1.-smoothstep(.03,.13,age)));
 uvq=position.xy;seedUV=seed.xy*12.;
 vec4 view=viewMatrix*vec4(p,1.);
 view.xy+=uvq*r;
 tint=vec4(haze(c),a*smoothstep(.3,2.,-view.z));
 gl_Position=projectionMatrix*view;
}`
const smokeFragment=`
varying vec2 uvq,seedUV;
varying vec4 tint;
void main(){
 float d=dot(uvq,uvq);
 if(d>1.||tint.a<.002)discard;
 vec2 q=uvq*2.2+seedUV;
 float f=noise(q)*.55+noise(q*2.3)*.3+noise(q*5.1)*.15;
 float a=smoothstep(.02,.75,1.-d+(f-.5)*1.1)*(1.-d*d)*tint.a;
 vec3 c=tint.rgb*(.72+.5*f+.16*dot(uvq,normalize((viewMatrix*vec4(sun,0.)).xy+1e-4)));
 gl_FragColor=vec4(c*a,a);
}`

export function createThopter(kit){
 const mobile=!!kit.mobile,fine=!mobile,ghosts=mobile?5:10,puffs=mobile?14:22
 const object=new T.Group()
 const bones=Array.from({length:6},()=>new T.Matrix4())
 const own={
  bones:{value:bones},burn:{value:0},power:{value:0},flap:{value:0},beatTime:{value:0},shutter:{value:1/140},
  hinge:{value:wings.map(w=>new T.Vector4(w.x,w.y,w.z,w.s))},phase:{value:wings.map(w=>new T.Vector2(w.sweep,w.phase))},
  ruin:{value:ruins.map(r=>new T.Vector4(...r))},survive:{value:new T.Vector4(...survive)}
 }
 function add(g,vertexShader,fragmentShader,order=0){
  const material=new T.ShaderMaterial({
   uniforms:{...kit.uniforms,...own},vertexShader:kit.common+vertexShader,fragmentShader:kit.common+kit.shade+fragmentShader,
   side:T.DoubleSide,transparent:!!order,depthWrite:!order
  })
  if(order)Object.assign(material,{blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,premultipliedAlpha:true})
  material.forceSinglePass=true
  const mesh=new T.Mesh(g,material)
  mesh.frustumCulled=false;mesh.renderOrder=order
  object.add(mesh)
  return mesh
 }
 const wide=n=>n>65535?Uint32Array:Uint16Array
 const b=body(fine),solid=new T.BufferGeometry(),count=b.xyz.length/3
 solid.setAttribute('position',new T.Float32BufferAttribute(b.xyz,3))
 solid.setAttribute('normal',new T.BufferAttribute(Int8Array.from(b.normal,x=>Math.round(x*127)),3,true))
 solid.setAttribute('info',new T.BufferAttribute(Uint8Array.from(b.info),4))
 solid.setAttribute('skinUV',new T.Float32BufferAttribute(b.uv,2))
 solid.setIndex(new T.BufferAttribute(new (wide(count))(b.index),1))
 add(solid,bodyVertex,bodyFragment)

 // Canopy glass over the cabin.
 const glass=shell(),rows=[]
 for(let i=0,n=fine?12:7;i<=n;i++){
  const z=mix(cabinFrom,cabinTo,i/n),a=brow(z),m=fine?18:10
  rows.push(Array.from({length:m+1},(_,j)=>around(z,mix(a,Math.PI-a,j/m))))
 }
 glass.hold();glass.skin(rows,{out:i=>[0,0,rows[i][0][2]]})
 const pane=new T.BufferGeometry()
 pane.setAttribute('position',new T.Float32BufferAttribute(glass.xyz,3))
 pane.setAttribute('normal',new T.Float32BufferAttribute(glass.normal,3))
 pane.setAttribute('info',new T.BufferAttribute(Uint8Array.from(glass.info),4))
 pane.setAttribute('skinUV',new T.Float32BufferAttribute(glass.uv,2))
 pane.setIndex(glass.index)
 add(pane,bodyVertex,glassFragment,1)

 const film=membranes(fine),wing=new T.InstancedBufferGeometry()
 wing.setAttribute('position',new T.Float32BufferAttribute(film.xyz,3))
 wing.setAttribute('data',new T.Float32BufferAttribute(film.data,4))
 wing.setIndex(film.index);wing.instanceCount=ghosts
 add(wing,wingVertex(ghosts),wingFragment(ghosts,mobile),2)

 const arc=[],arcIndex=[],along=fine?7:4,slices=fine?14:9
 for(let w=0;w<4;w++){
  const base=arc.length/3
  for(let i=0;i<=along;i++)for(let j=0;j<=slices;j++)arc.push(i/along,j/slices,w)
  for(let i=0;i<along;i++)for(let j=0;j<slices;j++){
   const q=base+i*(slices+1)+j,r=q+slices+1
   arcIndex.push(q,r,q+1,q+1,r,r+1)
  }
 }
 const sweep=new T.BufferGeometry()
 sweep.setAttribute('position',new T.Float32BufferAttribute(arc,3))
 sweep.setAttribute('data',new T.Float32BufferAttribute(arc,3))
 sweep.setIndex(arcIndex)
 const trail=add(sweep,sweepVertex,sweepFragment,2)

 const quad=new T.InstancedBufferGeometry()
 quad.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
 quad.setIndex([0,1,2,0,2,3]);quad.instanceCount=puffs
 add(quad,smokeVertex(puffs),smokeFragment,3)

 const euler=new T.Euler(),shift=new T.Matrix4()
 return {object,update(s){
  const burn=clamp(s.wrecked||0),flap=(s.flap??1)*(1-burn)
  own.burn.value=burn;own.power.value=flap;own.flap.value=flap;own.beatTime.value=s.time
  wings.forEach((w,i)=>{
   const a=omega*s.time+w.phase,[droop,,,back]=ruins[i]
   const up=lift+droop*burn+stroke*flap*Math.sin(a),pitch=-feather*flap*Math.cos(a)*.35-.05
   bones[i+1].makeRotationFromEuler(euler.set(pitch,-w.s*(w.sweep+burn*back),w.s*up,'ZYX')).setPosition(w.x,w.y,w.z)
  })
  // The tail snaps, drops and swings out from the break.
  bones[5].makeRotationFromEuler(euler.set(-.62*burn,.5*burn,.42*burn,'YXZ')).setPosition(.1*burn,.3-.16*burn,breakAt-.13*burn)
  bones[5].multiply(shift.makeTranslation(0,-.3,-breakAt))
  trail.visible=flap>.02
  object.position.set(s.x,s.y,s.z)
  object.rotation.set(-s.pitch,s.heading,s.roll,'YXZ')
  object.updateMatrixWorld(true)
 },dispose(){
  object.removeFromParent()
  for(const mesh of object.children){mesh.geometry.dispose();mesh.material.dispose()}
  object.clear()
 }}
}
