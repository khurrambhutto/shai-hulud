import * as T from 'three'
import {terrain} from './desert.js'
// The spice harvester: about 8 m long, 5 m wide and 5 m tall, +z forward, on the
// sand at y=0. One mesh carries the whole machine. Bones move the parts that
// spin or break off, and the vertex shader runs the tracks.
const tau=Math.PI*2
const armour=0,iron=1,rubber=2,steel=3,glass=4,lamp=5,signal=6,rust=7
const chassis=0,hull=1,hood=2,cutter=3,stackL=4,stackR=5,cab=6,tank=7,mast=8,sand=9,flung=10
const bones=16
// Track loop: straight run, end radius, axle height, and the two axle groups.
const run=.76,bend=.5,axle=.545,loop=4*run+tau*bend,trackX=1.86,bogies=[1.16,-2.12]
const drumY=.76,drumZ=3.28

// Geometry. Every surface knows its place on its own panel: metres from the
// centre and half the panel size. The shader hangs seams, rivets and wear on that.
function builder(lo){
 const pos=[],nor=[],quilt=[],info=[],rig=[],index=[]
 let M=new T.Matrix4(),N=new T.Matrix3(),seed=7,tone=0,fixed=null
 const a=new T.Vector3(),b=new T.Vector3()
 const B={lo,mat:armour,bone:hull,dark:1,lines:0,open:false,motion:[0,0,0]}
 const rnd=B.rnd=(from=0,to=1)=>{seed=seed*16807%2147483647;return from+(to-from)*seed/2147483647}
 const start=()=>{tone=fixed??rnd()}
 B.tone=(value,f)=>{fixed=value;f();fixed=null}
 B.set=(o,f)=>{const old={...B};Object.assign(B,o);f();Object.assign(B,old)}
 B.at=(x,y,z,rx,ry,rz,f)=>{
  const keep=M,keepN=N
  M=new T.Matrix4().makeRotationFromEuler(new T.Euler(rx,ry,rz)).setPosition(x,y,z).premultiply(keep)
  N=new T.Matrix3().setFromMatrix4(M)
  f();M=keep;N=keepN
 }
 // Stand the local y axis along the line from p to q.
 B.along=(p,q,f)=>{
  a.set(...p);b.set(...q).sub(a)
  const len=b.length(),turn=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),b.normalize())
  const keep=M,keepN=N
  M=new T.Matrix4().makeRotationFromQuaternion(turn).setPosition(...p).premultiply(keep)
  N=new T.Matrix3().setFromMatrix4(M)
  f(len);M=keep;N=keepN
 }
 function vert(x,y,z,nx,ny,nz,u,v,eu,ev,dark=1){
  a.set(x,y,z).applyMatrix4(M);b.set(nx,ny,nz).applyMatrix3(N).normalize()
  pos.push(a.x,a.y,a.z);nor.push(b.x,b.y,b.z);quilt.push(u,v,eu,ev)
  info.push(B.mat,tone,B.dark*dark,B.lines);rig.push(B.bone,...B.motion)
  return pos.length/3-1
 }
 const quad=(i,j,k,l)=>index.push(i,j,k,i,k,l)
 // A box. The bevel strips join face corners, so shading rolls around the edge.
 B.box=(w,h,d,bevel=0)=>{
  start()
  const H=[w/2,h/2,d/2],base=pos.length/3
  bevel=Math.min(bevel,.7*Math.min(...H))
  for(let i=0;i<3;i++)for(const s of [-1,1]){
   const j=(i+1)%3,k=(i+2)%3
   for(const [p,q] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
    const P=[],Q=[0,0,0]
    P[i]=s*H[i];P[j]=p*(H[j]-bevel);P[k]=q*(H[k]-bevel);Q[i]=s
    vert(...P,...Q,P[j],P[k],H[j],H[k])
   }
   const f=pos.length/3-4
   if(i!==1||s>0||!B.open)quad(f,f+1,f+2,f+3)
  }
  if(!bevel)return
  const F=(i,s,p,q)=>base+i*8+(s>0?4:0)+(q<0?(p<0?0:1):p>0?2:3)
  for(let k=0;k<3;k++)for(const s of [-1,1])for(const t of [-1,1]){
   const i=(k+1)%3,j=(k+2)%3
   quad(F(i,s,t,-1),F(i,s,t,1),F(j,t,1,s),F(j,t,-1,s))
  }
  for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1])index.push(F(0,x,y,z),F(1,y,z,x),F(2,z,x,y))
 }
 // A thick plate with the outline [z,y], from x0 to x1, chamfered on both faces.
 B.slab=(outline,x0,x1,bevel=.02)=>{
  start()
  const n=outline.length,area=outline.reduce((s,[z,y],i)=>{const [w,q]=outline[(i+1)%n];return s+z*q-w*y},0)
  const line=area>0?outline:[...outline].reverse()
  const out=line.map(([z,y],i)=>{const [w,q]=line[(i+1)%n],l=Math.hypot(w-z,q-y);return [(q-y)/l,(z-w)/l,l]})
  const inner=line.map(([z,y],i)=>{
   const p=out[(i+n-1)%n],q=out[i],k=bevel/Math.max(.35,1+p[0]*q[0]+p[1]*q[1])
   return [z-k*(p[0]+q[0]),y-k*(p[1]+q[1])]
  })
  const zs=line.map(p=>p[0]),ys=line.map(p=>p[1])
  const cz=(Math.min(...zs)+Math.max(...zs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2
  const ez=Math.max(...zs)-cz,ey=Math.max(...ys)-cy
  const faces=T.ShapeUtils.triangulateShape(inner.map(p=>new T.Vector2(...p)),[])
  const caps=[x0,x1].map((x,s)=>{
   const base=pos.length/3
   for(const [z,y] of inner)vert(x,y,z,s?1:-1,0,0,z-cz,y-cy,ez,ey)
   for(const [i,j,k] of faces)index.push(base+i,base+j,base+k)
   return base
  })
  for(let i=0;i<n;i++){
   const j=(i+1)%n,[nz,ny,l]=out[i],e=Math.abs(x1-x0)/2,side=Math.sign(x1-x0)
   const row=(x,u)=>[vert(x,line[i][1],line[i][0],0,ny,nz,u,-l/2,e,l/2),vert(x,line[j][1],line[j][0],0,ny,nz,u,l/2,e,l/2)]
   const p=row(x0+side*bevel,-e),q=row(x1-side*bevel,e)
   quad(p[0],p[1],q[1],q[0])
   quad(caps[0]+i,caps[0]+j,p[1],p[0]);quad(q[0],q[1],caps[1]+j,caps[1]+i)
  }
 }
 // Spin the outline [radius,y] around the y axis, with a crease at every point.
 B.lathe=(outline,sides=16,shade)=>{
  start()
  for(let i=1;i<outline.length;i++){
   const [r,y]=outline[i-1],[R,Y]=outline[i],l=Math.hypot(R-r,Y-y)
   if(l<1e-6)continue
   const nr=(Y-y)/l,ny=(r-R)/l,rim=Math.max(r,R),base=pos.length/3,a=r<1e-6,b=R<1e-6
   for(let k=0;k<=sides;k++){
    const t=k/sides*tau,c=Math.cos(t),s=Math.sin(t)
    vert(r*c,y,r*s,nr*c,ny,nr*s,t*rim,-l/2,60,l/2,shade?.[i-1])
    vert(R*c,Y,R*s,nr*c,ny,nr*s,t*rim,l/2,60,l/2,shade?.[i])
    if(!k)continue
    const o=base+2*k
    if(!b)index.push(o-2,o-1,o+1)
    if(!a)index.push(o-2,o+1,o)
   }
  }
 }
 // A can standing on y=0, with a rounded top and no hidden bottom.
 B.can=(r,h,sides=14,e=.02)=>{const lines=B.lines;if(r>.09&&!lines)B.lines=2;B.lathe(lo||r<.12?[[r,0],[r,h],[0,h]]:[[r,0],[r,h-e],[r-e,h],[0,h]],sides);B.lines=lines}
 // A hose or pipe through the points. Ribs make it a corrugated duct.
 B.tube=(points,r,sides=8,steps=12,ribs=0)=>{
  start()
  const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)),false,'catmullrom',.5)
  const n=ribs?ribs*3:steps,frame=path.computeFrenetFrames(n,false),l=path.getLength(),base=pos.length/3
  for(let i=0;i<=n;i++){
   const c=path.getPointAt(i/n),fn=frame.normals[i],fb=frame.binormals[i],ft=frame.tangents[i]
   const k=ribs?i%3:1,R=k||!ribs?r:r*.84,lean=ribs&&k?(k===1?-.62:.62):0
   for(let j=0;j<=sides;j++){
    const t=j/sides*tau,x=Math.cos(t),y=Math.sin(t)
    const d=[0,1,2].map(q=>fn.getComponent(q)*x+fb.getComponent(q)*y)
    vert(c.x+R*d[0],c.y+R*d[1],c.z+R*d[2],d[0]+lean*ft.x,d[1]+lean*ft.y,d[2]+lean*ft.z,t*r,(i/n-.5)*l,60,l/2,k?1:.42)
    if(i&&j){const o=base+i*(sides+1)+j;quad(o-1,o,o-sides-1,o-sides-2)}
   }
  }
 }
 // A thin bar for railings, rungs and braces.
 B.bar=(p,q,r,sides=3)=>B.along(p,q,l=>{
  start()
  const base=pos.length/3
  for(let k=0;k<=sides;k++){
   const t=k/sides*tau,c=Math.cos(t),s=Math.sin(t)
   vert(r*c,0,r*s,c,0,s,t*r,-l/2,1,l/2);vert(r*c,l,r*s,c,0,s,t*r,l/2,1,l/2)
   if(k)quad(base+2*k-2,base+2*k-1,base+2*k+1,base+2*k)
  }
 })
 // An armour plate laid on the surface S(u,v), standing thick metres off it.
 B.plate=(S,u0,u1,v0,v1,nu,nv,thick,gap=.022,bevel=.026)=>{
  start()
  const du=new T.Vector3(),dv=new T.Vector3(),h=1e-3
  const point=(u,v,rise)=>{
   const c=S(u,v)
   du.copy(S(u+h,v)).sub(S(u-h,v));dv.copy(S(u,v+h)).sub(S(u,v-h))
   const n=new T.Vector3().crossVectors(du,dv).normalize()
   return {c:c.addScaledVector(n,rise),n}
  }
  const um=(u0+u1)/2,vm=(v0+v1)/2
  point(um,vm,0)
  const lu=du.length()/(2*h),lv=dv.length()/(2*h),eu=(u1-u0)*lu/2,ev=(v1-v0)*lv/2
  // The grid stops short of the edge by the gap and then the bevel.
  const ring=(inset,rise,flat,side=0)=>{
   const iu=inset/lu,iv=inset/lv,list=[]
   const put=(i,j)=>{
    const u=T.MathUtils.lerp(u0+iu,u1-iu,i/nu),v=T.MathUtils.lerp(v0+iv,v1-iv,j/nv),{c,n}=point(u,v,rise)
    const pu=i===0?-side:i===nu?side:0,pv=j===0?-side:j===nv?side:0
    if(!flat){
     const du2=S(u+h,v).sub(S(u-h,v)).normalize(),dv2=S(u,v+h).sub(S(u,v-h)).normalize()
     const m=new T.Vector3()
     if(i===0)m.sub(du2);if(i===nu)m.add(du2);if(j===0)m.sub(dv2);if(j===nv)m.add(dv2)
     n.copy(m.normalize())
    }
    return vert(c.x,c.y,c.z,n.x,n.y,n.z,(u-um)*lu+pu,(v-vm)*lv+pv,eu-gap,ev-gap)
   }
   if(flat){for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++)list.push(put(i,j));return list}
   for(let i=0;i<nu;i++)list.push(put(i,0))
   for(let j=0;j<nv;j++)list.push(put(nu,j))
   for(let i=nu;i>0;i--)list.push(put(i,nv))
   for(let j=nv;j>0;j--)list.push(put(0,j))
   return list
  }
  const top=ring(gap+bevel,thick,true),w=nu+1,rim=[]
  for(let j=0;j<nv;j++)for(let i=0;i<nu;i++)quad(top[j*w+i],top[j*w+i+1],top[j*w+w+i+1],top[j*w+w+i])
  for(let i=0;i<nu;i++)rim.push(top[i])
  for(let j=0;j<nv;j++)rim.push(top[j*w+nu])
  for(let i=nu;i>0;i--)rim.push(top[nv*w+i])
  for(let j=nv;j>0;j--)rim.push(top[j*w])
  const wall=ring(gap,thick-bevel),foot=ring(gap,-.03,false,thick),n=rim.length
  for(let i=0;i<n;i++){
   const j=(i+1)%n
   quad(rim[i],rim[j],wall[j],wall[i]);quad(wall[i],wall[j],foot[j],foot[i])
  }
 }
 B.sheet=(S,u0,u1,v0,v1,nu,nv)=>{
  start()
  const base=pos.length/3,h=1e-3,um=(u0+u1)/2,vm=(v0+v1)/2
  const lu=S(um+h,vm).distanceTo(S(um-h,vm))/(2*h),lv=S(um,vm+h).distanceTo(S(um,vm-h))/(2*h)
  for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
   const u=T.MathUtils.lerp(u0,u1,i/nu),v=T.MathUtils.lerp(v0,v1,j/nv),c=S(u,v)
   const n=S(u+h,v).sub(S(u-h,v)).cross(S(u,v+h).sub(S(u,v-h))).normalize()
   vert(c.x,c.y,c.z,n.x,n.y,n.z,u*lu,v*lv,60,60)
   if(i&&j){const o=base+j*(nu+1)+i;quad(o-1,o,o-nu-1,o-nu-2)}
  }
 }
 // Darken corners and recesses: march rays through a coarse grid of the machine.
 function occlude(){
  const cell=.1,X=60,Y=58,Z=92,ox=-3,oy=-.2,oz=-4.6,grid=new Uint8Array(X*Y*Z)
  const at=(x,y,z)=>{
   const i=Math.floor((x-ox)/cell),j=Math.floor((y-oy)/cell),k=Math.floor((z-oz)/cell)
   return i<0||j<0||k<0||i>=X||j>=Y||k>=Z?-1:(k*Y+j)*X+i
  }
  for(let t=0;t<index.length;t+=3){
   const i=index[t],j=index[t+1],k=index[t+2]
   if(rig[i*4+1]<0)continue
   const [ax,ay,az]=pos.slice(3*i,3*i+3),[bx,by,bz]=pos.slice(3*j,3*j+3),[cx,cy,cz]=pos.slice(3*k,3*k+3)
   const n=Math.min(60,Math.ceil(Math.max(Math.hypot(bx-ax,by-ay,bz-az),Math.hypot(cx-ax,cy-ay,cz-az))/.08))||1
   for(let u=0;u<=n;u++)for(let v=0;v<=n-u;v++){
    const p=u/n,q=v/n,c=at(ax+(bx-ax)*p+(cx-ax)*q,ay+(by-ay)*p+(cy-ay)*q,az+(bz-az)*p+(cz-az)*q)
    if(c>=0)grid[c]=1
   }
  }
  const rays=Array.from({length:lo?36:56},(_,i,n=lo?36:56)=>{
   const y=1-2*(i+.5)/n,r=Math.sqrt(1-y*y),t=i*2.39996
   return [r*Math.cos(t),y,r*Math.sin(t)]
  })
  for(let i=0;i<pos.length/3;i++){
   if(rig[i*4+1]<0)continue
   const nx=nor[3*i],ny=nor[3*i+1],nz=nor[3*i+2]
   const x=pos[3*i]+nx*.16,y=pos[3*i+1]+ny*.16,z=pos[3*i+2]+nz*.16
   let open=0,all=0
   for(const [dx,dy,dz] of rays){
    const w=dx*nx+dy*ny+dz*nz
    if(w<.08)continue
    all+=w
    let lit=1
    for(let s=.07;s<1.7;s+=.11){
     if(y+dy*s<-.05){lit=.55;break}
     const c=at(x+dx*s,y+dy*s,z+dz*s)
     if(c<0)break
     if(grid[c]){lit=.62*(s/1.7);break}
    }
    open+=lit*w
   }
   info[4*i+2]*=.1+.9*open/all
  }
 }
 B.finish=()=>{
  occlude()
  const g=new T.BufferGeometry(),f=(list,n)=>new T.Float32BufferAttribute(list,n)
  g.setAttribute('position',f(pos,3))
  g.setAttribute('normal',new T.BufferAttribute(Int8Array.from(nor,x=>Math.round(x*127)),3,true))
  g.setAttribute('quilt',f(quilt,4))
  g.setAttribute('info',f(info,4))
  g.setAttribute('rig',f(rig,4))
  g.setIndex(pos.length/3>65535?new T.Uint32BufferAttribute(index,1):new T.Uint16BufferAttribute(index,1))
  g.boundingSphere=new T.Sphere(new T.Vector3(0,2.2,0),6)
  return g
 }
 return B
}

// Half sections of the hull, from the skirt over the shoulder to the ridge.
const sections=[
 [-3.85,[1.15,1.62],[1.5,1.86],[1.56,2.3],[1.16,2.68],[.62,2.8],[0,2.82]],
 [-2.8,[1.5,1.5],[2,1.86],[2.08,2.5],[1.52,3],[.8,3.16],[0,3.19]],
 [-1.2,[1.56,1.44],[2.16,1.88],[2.28,2.86],[1.66,3.56],[.86,3.8],[0,3.84]],
 [.4,[1.56,1.44],[2.18,1.92],[2.34,3.22],[1.74,4.14],[.9,4.46],[0,4.5]],
 [1.5,[1.48,1.5],[2.08,1.98],[2.26,3.4],[1.7,4.38],[.88,4.7],[0,4.74]],
 [2.3,[1.32,1.66],[1.88,2.05],[2.08,3.34],[1.54,4.24],[.8,4.54],[0,4.58]]
]
function section(z,k){
 let i=0
 while(i<sections.length-2&&z>sections[i+1][0])i++
 const get=(j,c)=>sections[T.MathUtils.clamp(j,0,sections.length-1)][k+1][c]
 const t=(z-sections[i][0])/(sections[i+1][0]-sections[i][0])
 return [0,1].map(c=>{
  const a=get(i-1,c),b=get(i,c),d=get(i+1,c),e=get(i+2,c)
  return b+.5*t*(d-a+t*(2*a-5*b+4*d-e+t*(3*(b-d)+e-a)))
 })
}
// Facet k of the hull on one side. The prow leans out over the cutter.
const facet=(k,side,rise=0)=>(z,v)=>{
 const [x,y]=section(z,k),[X,Y]=section(z,k+1),px=x+(X-x)*v,py=y+(Y-y)*v
 const lean=T.MathUtils.smoothstep(z,.3,2.3)*(py-2.6)*.3
 const l=Math.hypot(X-x,Y-y)
 return new T.Vector3(side*(px+rise*(Y-y)/l),py+rise*(x-X)/l,z+lean)
}

function build(lo){
 const B=builder(lo),{at,box,slab,lathe,can,tube,bar,along,plate,sheet,set,rnd,tone}=B
 const sides=lo?8:13,both=f=>{f(-1);f(1)}
 // Small machinery scattered over a wall. Local y points out of the wall.
 function clutter(w,d,count,tall=.16){
  for(let i=0;i<count;i++){
   const x=rnd(-w,w)*.5,z=rnd(-d,d)*.5,h=rnd(.03,tall),kind=rnd()
   at(x,h/2,z,0,0,0,()=>set({mat:kind<.16?steel:kind<.3?rust:kind<.38?signal:iron,open:true},()=>{
    if(kind<.62)box(rnd(.07,.3),h,rnd(.06,.26),lo||kind<.45?0:.014)
    else if(kind<.82)at(0,-h/2,0,0,0,0,()=>can(rnd(.035,.09),h*1.2,lo?5:8,.012))
    else at(0,0,0,0,0,Math.PI/2,()=>at(0,-.15,0,0,0,0,()=>can(rnd(.025,.06),rnd(.2,.36),lo?4:6,.01)))
   }))
  }
 }
 // A railing through the points, with posts and a knee rail.
 function railing(points,h=.21,step=.27){
  set({mat:signal},()=>{
   for(let i=1;i<points.length;i++){
    const p=points[i-1],q=points[i],n=Math.max(1,Math.round(Math.hypot(...p.map((x,k)=>q[k]-x))/(lo?step*2.2:step)))
    const up=(p,k)=>[p[0],p[1]+h*k,p[2]]
    bar(up(p,1),up(q,1),.011);if(!lo)bar(up(p,.52),up(q,.52),.008)
    for(let k=i>1?1:0;k<=n;k++){const c=p.map((x,j)=>x+(q[j]-x)*k/n);bar(c,up(c,1),.01)}
   }
  })
 }
 function ladder(p,q,w=.075){
  const across=Math.abs(p[0]-q[0])>.6?[0,0,1]:[Math.abs(q[2]-p[2])>.02||w<0?1:0,0,Math.abs(q[2]-p[2])>.02||w<0?0:1]
  w=Math.abs(w)
  const off=(c,s)=>c.map((x,k)=>x+across[k]*s*w)
  const n=Math.round(Math.hypot(...p.map((x,k)=>q[k]-x))/(lo?.16:.075))
  set({mat:signal},()=>{
   both(s=>bar(off(p,s),off(q,s),.01))
   for(let i=1;i<n;i++){const c=p.map((x,k)=>x+(q[k]-x)*i/n);bar(off(c,-1),off(c,1),.007,3)}
  })
 }
 // A louvred opening in the local xz plane, facing y.
 function grille(w,d,n,frame=.045){
  set({mat:iron},()=>{
   set({dark:.25},()=>at(0,-.05,0,0,0,0,()=>box(w,.02,d)))
   both(s=>{at(s*w/2,0,0,0,0,0,()=>box(frame,.1,d+frame,lo?0:.012));at(0,0,s*d/2,0,0,0,()=>box(w+frame,.1,frame,lo?0:.012))})
   for(let i=0;i<n;i++)set({open:lo},()=>at(0,0,((i+.5)/n-.5)*d,.7,0,0,()=>box(w-.02,.012,d/n*1.05)))
  })
 }
 function light(r=.055){
  set({mat:iron},()=>lathe([[r*.7,-.08],[r*1.2,-.02],[r*1.2,.03],[r,.02]],lo?5:8))
  set({mat:lamp},()=>lathe([[r,.01],[0,.022]],lo?5:8))
 }

 // Running gear. Two long loops a side, each under its own armoured truck.
 both(side=>{
  const x=side*trackX
  for(const z of bogies)set({bone:chassis,mat:iron},()=>{
   const n=lo?12:21,thrown=side<0&&z>0
   for(let i=0;i<n;i++)set({mat:rust,bone:thrown?sand:chassis,motion:[thrown?-2:-1,i/n,z],open:true,dark:.9},()=>tone(rnd(),()=>{
    const pitch=loop/n
    // Shoe: a cast pad with a grouser bar, and the two hinge lugs under it.
    at(x,.045,0,0,0,0,()=>box(.98,.07,pitch*.9))
    if(!lo||i%2)at(x,.09,-pitch*.24,0,0,0,()=>box(.94,.06,pitch*.22))
   }))
   // Sprocket, idler and road wheels, turning with the ground.
   const wheel=(r,y,wz,w,holes)=>set({motion:[r,y,wz]},()=>at(x,y,wz,0,0,Math.PI/2,()=>at(0,-w/2,0,0,0,0,()=>{
    if(holes&&!lo)lathe([[0,.06],[r*.7,.06],[r*.78,0],[r,0],[r,w],[r*.78,w],[r*.7,w-.06],[0,w-.06]],12,[.4,.4,1,1,1,1,.4,.4])
    else lathe([[0,0],[r,0],[r,w],[0,w]],lo?6:8,[.4,1,1,.4])
   })))
   both(e=>wheel(bend-.015,axle,z+e*run,.86,8))
   if(!lo)for(let i=0;i<4;i++)wheel(.17,axle-bend+.17,z+(i-1.5)*.36,.8,0)
   // Side frame, bearing caps and skirt.
   both(e=>{
    const f=x+e*.36,o=x+e*.475
    set({lines:1},()=>slab([[z-.98,.5],[z-.72,.26],[z+.72,.26],[z+.98,.5],[z+.86,.78],[z-.86,.78]],f,o,.022))
    // Only the outer frame shows its bearing caps.
    if(e!==side)return
    set({mat:rust},()=>{for(let i=0;i<4;i++)at(o,axle-bend+.17,z+(i-1.5)*.36,0,0,-e*Math.PI/2,()=>{can(.115,.045,lo?5:9,.012)})})
    set({mat:steel},()=>both(q=>at(o,axle,z+q*run,0,0,-e*Math.PI/2,()=>{can(.17,.06,lo?7:12,.02)})))
   })
   // Armoured mudguard over the loop and hanging skirt plates outside it.
   const guard=(u,v)=>{
    const t=T.MathUtils.clamp(u,-1.45,1.45),R=.72
    const c=Math.abs(t)<.8?[t+z,axle+R]:[z+Math.sign(t)*(.8+R*Math.sin((Math.abs(t)-.8)*1.35)),axle+R*Math.cos((Math.abs(t)-.8)*1.35)]
    return new T.Vector3(x+v,c[1],c[0])
   }
   set({mat:armour,lines:1},()=>both(e=>plate((u,v)=>guard(u,-v),e<0?-1.42:0,e<0?0:1.42,-.56,.56,lo?2:5,1,.05)))
   set({mat:armour,lines:1},()=>{for(let i=0;i<(lo?2:3);i++){
    if(z<0&&i===2&&side>0)continue
    at(x+side*.6,1.03+(i%2)*.012,z+(i-(lo?.5:1))*(lo?.9:.6),0,0,side*.05,()=>slab(lo?[[-.42,.2],[.42,.2],[.36,-.23],[-.36,-.23]]:[[-.28,.2],[.28,.2],[.28,-.13],[.2,-.23],[-.2,-.23],[-.28,-.13]],-.02,.025,.012))
   }})
   // King pin and the yoke that carries the hull.
   at(x-side*.12,1.2,z,0,0,0,()=>{lathe([[.42,0],[.42,.09],[.36,.12],[.3,.12],[.3,.6]],lo?7:14)})
   if(!lo)set({mat:steel},()=>both(e=>along([x-side*.3,1.18,z+e*.78],[x-side*.42,1.62,z+e*.34],l=>{can(.05,l,8);at(0,l*.45,0,0,0,0,()=>set({mat:iron},()=>can(.075,l*.55,8)))})))
  })
 })
 // Chassis girders, cross tubes and the gear that hangs below the hull.
 set({bone:chassis,mat:iron},()=>{
  both(s=>{
   at(s*1.16,1.42,-.5,0,0,0,()=>box(.26,.42,5.9,.03))
   if(!lo)for(let i=0;i<16;i++)at(s*1.3,1.42,-3.2+i*.36,0,0,0,()=>box(.05,.34,.035))
   set({mat:rust},()=>at(s*1.18,1.66,-.5,0,0,0,()=>box(.4,.05,5.95,.015)))
  })
  for(const z of [-3.1,-2.12,-.5,1.16,2.2])at(-1.5,1.38,z,0,0,-Math.PI/2,()=>can(.15,3,lo?8:12))
  at(0,1.3,-.6,0,0,0,()=>box(1.5,.5,4.4,.06))
  at(0,1.04,-.6,Math.PI,0,0,()=>clutter(1.4,4,lo?3:10,.26))
  both(s=>at(s*.62,1.02,-.5,Math.PI/2,0,0,()=>at(0,-.7,0,0,0,0,()=>can(.2,1.4,sides))))
 })

 // Dark inner hull. It shows in the gaps and where armour is missing.
 set({mat:iron,dark:.62},()=>{
  both(s=>{for(let k=0;k<5;k++)sheet(facet(k,s,-.05),-3.84,2.05,0,1,lo?4:12,1)})
  at(0,2.2,-3.78,0,0,0,()=>box(2.9,1.1,.1));at(0,3.02,1.5,0,0,0,()=>box(3.8,2.6,.1))
  at(0,1.62,-.8,0,0,0,()=>box(2.9,.12,5.8))
 })
 // Ribs and pipe runs between the armour courses.
 if(!lo)set({mat:rust},()=>both(s=>{for(const z of [-3.3,-1.95,-.5,.85])for(let k=1;k<4;k++){
  const S=facet(k,s,.015),p=S(z,.04),q=S(z,.96);bar(p.toArray(),q.toArray(),.035)
 }}))
 // Armour. Each course is cut at its own stations, and thickness steps
 // from plate to plate so that the overlaps throw real shadows.
 const course=(k,s,cuts,v0,v1,thick,skip=[],bone={})=>{
  for(let i=1;i<cuts.length;i++)if(!skip.includes(i))set({mat:armour,lines:1,bone:bone[i]??hull},()=>{
   const n=lo&&(k===0||k===4)?1:lo?2:3,S=facet(k,s,.02)
   // Mirror v on one side so that normals point outwards.
   plate(s>0?(z,v)=>S(z,1-v):S,cuts[i-1],cuts[i],s>0?1-v1:v0,s>0?1-v0:v1,n,1,thick+(i%2)*.035,.02,lo?.03:.026)
  })
 }
 both(s=>{
  course(0,s,[-3.8,-2.5,-1.2,.1,1.3,2.1],.05,1,.05)
  course(1,s,[-3.82,-2.95,-2.05,-.35,.75,1.55,2.28],0,.52,.085,s>0?[3]:[3,4])
  course(1,s,[-3.82,-2.6,-1.3,-.35,1.1,2.3],.52,1,.12,s>0?[]:[3],s>0?{4:flung+1}:{4:flung+2})
  course(2,s,[-3.84,-2.95,-1.7,-.1,1.25,2.36],0,1,.15,[],s>0?{3:flung,4:hull}:{4:flung+3})
  course(3,s,[-3.84,-2.2,-1.15,.35,1.5,2.4],0,1,.09,s>0?[2]:[],s>0?{4:flung+4}:{})
  course(4,s,[-3.84,-2.9,-1.6,-.4,.9,2.44],0,1,.06,[2,3])
  // Heavy lip around the prow.
  set({mat:armour,lines:1},()=>{for(let k=1;k<5;k++)plate((z,v)=>facet(k,s,.13)(z,s>0?1-v:v),2.02,2.42,0,1,1,1,.07,.004,.03)})
  // Side intake where the lower course is open, with pipes across it.
  const wall=facet(1,s,.02),p=wall(-1.2,.26)
  at(p.x,p.y,p.z,0,0,-s*(Math.PI/2-.1),()=>at(0,0,0,0,Math.PI/2,0,()=>grille(1.56,.46,lo?4:9)))
  if(s<0){const q=wall(.2,.26);at(q.x,q.y,q.z,0,0,-s*(Math.PI/2-.1),()=>clutter(.4,.95,lo?6:16,.14))}
  // Raised hatches, vents and conduit on the outer skin.
  const on=(k,z,v,rise,f)=>{
   const S=facet(k,s,rise),c=S(z,v),n=S(z+.01,v).sub(S(z-.01,v)).cross(S(z,v+.01).sub(S(z,v-.01))).normalize()
   if(n.x*s<0)n.negate()
   along(c.toArray(),c.clone().add(n).toArray(),f)
  }
  set({lines:0},()=>{
   on(2,-2.3,.5,.18,()=>{box(.5,.07,.42,.02);at(0,.05,0,0,0,0,()=>can(.13,.03,lo?8:12))})
   on(2,.55,.55,.2,()=>box(.72,.05,.46,.02))
   on(2,1.75,.5,.17,()=>set({mat:signal,lines:3},()=>box(.5,.03,.5,.012)))
   on(1,1.85,.7,.16,()=>box(.4,.06,.34,.02));on(1,-3.2,.72,.14,()=>box(.5,.07,.3,.02))
   on(3,-3,.5,.12,()=>box(.5,.08,.6,.025));on(1,.4,.78,.17,()=>set({mat:iron},()=>{can(.17,.08,lo?9:14)}))
   if(!lo)for(const [k,z,v] of [[1,-1.8,.8],[1,1.3,.66],[2,-.9,.3],[2,-3.3,.6],[3,.9,.5],[1,-2.4,.28],[1,1.2,.24]])on(k,z,v,.13,()=>{box(rnd(.12,.24),.06,rnd(.12,.24));at(.02,.03,0,0,0,0,()=>can(.03,.03,6))})
  })
  const line=(k,v,z0,z1,r,rise,mat=iron)=>{
   const pts=[];for(let i=0;i<=7;i++)pts.push(facet(k,s,rise)(z0+(z1-z0)*i/7,v).toArray())
   set({mat},()=>{
    tube(pts,r,lo?4:6,lo?5:9)
    for(let i=1;i<7;i+=lo?3:1)at(...pts[i],0,0,0,()=>box(r*2.9,r*2.9,.045))
   })
  }
  line(1,.53,-3.5,2,.04,.2);line(1,.58,-2.9,.9,.024,.2,rust);line(2,.04,-3.4,1.9,.05,.17,rust)
  if(!lo)line(3,.03,-3.6,.9,.032,.14)
  // Catwalk over the tracks.
  const deck=1.72,out=s*2.5
  set({mat:iron,bone:hull},()=>{
   at(s*2.27,deck,-.62,0,0,0,()=>box(.46,.035,5.3,.01))
   if(!lo)for(let i=0;i<14;i++)bar([s*1.7,1.5,-3.1+i*.38],[out,deck-.02,-3.1+i*.38],.018)
  })
  set({bone:hull},()=>{
   railing([[out-s*.42,deck,-3.27],[out,deck,-3.27],[out,deck,2.03]])
   ladder([out,.5,-.48],[out,deck,-.48]);ladder([s*2.44,deck,1.72],[s*2.38,3.2,1.72])
  })
  // Pressure tanks lying on the catwalk, one of them torn loose in a wreck.
  for(const [z,r] of [[-2.75,.17],[-2.1,.17]])set({mat:z<-2.5?signal:armour,bone:s>0&&z>-2.5?tank:hull},()=>
   at(s*2.27,deck+.21,z,Math.PI/2,0,0,()=>at(0,-.28,0,0,0,0,()=>{
    lathe([[0,0],[r*.5,.012],[r*.85,.05],[r,.12],[r,.44],[r*.85,.51],[r*.5,.548],[0,.56]],lo?7:12)
    set({mat:iron},()=>{for(const y of [.14,.38])at(0,y,0,0,0,0,()=>lathe([[r+.014,0],[r+.014,.045]],lo?7:12))})
   })))
 })
 // Open roof bays: cooling fans, pipes and valves below the armour line.
 const roof=z=>section(z,5)[1]
 at(0,roof(-2.2)-.04,-2.22,.36,0,0,()=>{
  both(s=>at(s*.38,0,0,0,0,0,()=>{
   set({mat:iron},()=>lathe([[.36,0],[.36,.14],[.33,.16],[.29,.16],[.29,.02]],lo?12:22))
   set({mat:iron,dark:.3},()=>lathe([[.29,.02],[0,.02]],lo?12:18))
   for(let i=0;i<6;i++)at(0,.07,0,0,i*tau/6,0,()=>at(.15,0,0,.5,0,0,()=>set({mat:steel},()=>box(.27,.012,.1))))
   set({mat:iron},()=>{can(.06,.13,8);for(let i=0;i<3;i++)at(0,.17,0,0,i*Math.PI/3,0,()=>box(.68,.015,.02))})
  }))
 })
 at(0,roof(-1)-.05,-1,.34,0,0,()=>{
  clutter(1.4,1.1,lo?4:18,.2)
  set({mat:rust},()=>both(s=>tube([[s*.7,.05,-.5],[s*.6,.2,-.3],[s*.4,.22,0],[s*.5,.2,.3],[s*.72,.04,.52]],.055,lo?6:9,lo?8:14)))
 })
 // Roof deck.
 both(s=>{
  const p=z=>[s*.84,section(z,4)[1]+.1,z]
  railing([p(-.42),p(.2),p(1.2)])
 })
 at(0,roof(.9)+.05,.86,.17,0,0,()=>{
  set({mat:armour,lines:1},()=>{
   slab([[-.62,0],[.7,0],[.62,.24],[.3,.36],[-.42,.36],[-.62,.26]],-.5,.5,.03)
   at(0,.36,-.08,0,0,0,()=>{can(.22,.07,sides)})
  })
  set({mat:iron},()=>{for(let i=0;i<(lo?3:6);i++)at(0,.17,.695-i*.004,0,0,0,()=>at((i-(lo?1:2.5))*(lo?.3:.15),0,0,-.3,0,0,()=>box(lo?.2:.1,.17,.03)))})
 })
 // Lugs and hooks for the carrier that flies the machine out.
 both(s=>{for(const z of [1.52,-1.42]){
  const [x,y]=section(z,3)
  set({mat:signal,lines:1},()=>at(s*(x-.12),y+.02,z,0,0,s*.2,()=>{
   slab([[-.36,0],[.36,0],[.2,.34],[.12,.42],[-.12,.42],[-.2,.34]],-.09,.09,.02)
   set({mat:steel},()=>at(-.12,.28,0,0,0,-Math.PI/2,()=>can(.075,.24,lo?6:10)))
   set({mat:armour},()=>box(.4,.12,.86,.03))
  }))
 }})
 set({bone:mast,mat:iron},()=>{
  const y=roof(-.1)+.05
  at(.34,y,-.1,0,0,0,()=>{can(.07,.12,8);bar([0,.1,0],[0,.95,-.04],.013,5);bar([-.12,.6,0],[.12,.6,0],.008);bar([-.08,.72,0],[.08,.72,0],.008);at(0,.95,-.04,0,0,0,()=>set({mat:lamp},()=>can(.02,.035,6,.005)))})
  at(-.42,y-.02,.2,0,0,0,()=>{can(.05,.2,8);at(0,.24,0,.95,.5,0,()=>lathe([[0,0],[.1,.02],[.17,.07],[.2,.13],[.185,.13],[.1,.05],[0,.035]],sides))})
  bar([.62,y,.5],[.66,y+.72,.42],.008,3)
 })

 // Prow: a wall of machinery behind the lip, two intake ducts, the cab.
 at(0,2.95,1.56,Math.PI/2,0,0,()=>clutter(3.3,2.1,lo?14:52,.24))
 both(s=>{
  set({mat:rubber,bone:hull},()=>tube([[s*1.24,3.84,1.62],[s*1.23,3.88,2.1],[s*1.18,3.4,2.46],[s*1.02,2.5,2.52],[s*.92,2.02,2.62],[s*.9,1.7,2.74]],.265,lo?7:13,0,lo?6:12))
  set({mat:iron},()=>{
   at(s*1.24,3.84,1.66,Math.PI/2,0,0,()=>{lathe([[.25,0],[.35,0],[.35,.1],[.3,.12],[.3,.2],[.25,.2]],sides)})
   at(s*1.75,2.2,1.86,0,0,0,()=>{if(lo)lathe([[.14,-.24],[.2,-.14],[.2,.44],[.18,.54],[.08,.6],[0,.7]],7)
    else lathe([[0,-.26],[.14,-.24],[.2,-.14],[.2,.06],[.23,.07],[.23,.13],[.2,.14],[.2,.36],[.23,.37],[.23,.43],[.2,.44],[.18,.54],[.08,.6],[.08,.7],[0,.7]],sides)})
  })
  set({mat:rust},()=>{
   tube([[s*1.75,2.85,1.86],[s*1.74,3.06,1.9],[s*1.6,3.2,1.8],[s*1.55,3.4,1.6]],.05,lo?6:8,lo?6:12)
   if(!lo)tube([[s*.36,1.7,1.7],[s*.4,2.2,1.9],[s*.52,2.7,1.95],[s*.5,3.2,1.66]],.06,lo?6:8,lo?6:14)
   if(!lo)for(let i=0;i<4;i++)tube([[s*(.6+i*.07),1.72,1.62],[s*(.62+i*.08),2.3,1.74+i*.03],[s*(.56+i*.09),2.95,1.8],[s*(.7+i*.05),3.75,1.62]],.022,4,8)
  })
 })
 at(0,2.36,1.78,Math.PI/2,0,0,()=>grille(.56,.78,lo?4:11))
 // The cab is only 70 cm wide, set deep under the brow, to make the rest huge.
 set({bone:cab},()=>at(0,3.42,2.14,0,0,0,()=>{
  set({mat:armour,lines:1},()=>{
   slab([[-.55,-.25],[.2,-.25],[.36,-.06],[.36,0],[-.55,0]],-.38,.38,.02)
   slab([[-.55,.33],[.4,.31],[.5,.34],[.44,.43],[-.55,.46]],-.42,.42,.02)
  })
  set({mat:glass},()=>slab([[-.4,0],[.33,0],[.4,.32],[-.4,.32]],-.335,.335,.012))
  set({mat:iron},()=>{
   for(let i=0;i<6;i++)bar([(i/5-.5)*.68,0,.345],[(i/5-.5)*.7,.32,.412],.014)
   both(s=>{for(const z of [-.05,.14])bar([s*.345,0,z],[s*.345,.32,z],.013)})
   bar([-.35,.15,.375],[.35,.15,.375],.01)
  })
  railing([[-.46,-.04,.2],[-.46,-.04,.5],[.46,-.04,.5],[.46,-.04,.2]],.16,.16)
  set({mat:iron},()=>at(0,-.05,.3,0,0,0,()=>box(.96,.025,.44)))
  for(const x of [-.3,-.1,.1,.3])at(x,.42,.48,Math.PI/2+.25,0,0,()=>light(.042))
 }))
 both(s=>{
  at(s*.6,4.42,2.72,Math.PI/2+.3,0,0,()=>light(.07));at(s*.8,4.37,2.7,Math.PI/2+.3,0,0,()=>light(.07))
  at(s*2.02,3.02,2.42,Math.PI/2+.2,0,0,()=>light(.07))
 })

 // Cutter: ranging arms, chain cases, rams and the hood over the drum.
 set({bone:hood},()=>{
  both(s=>{
   const x=s*2.2
   set({mat:armour,lines:1},()=>slab([[1.55,1.66],[1.8,1.98],[2.35,1.72],[3.05,1.24],[3.62,1.02],[3.68,.72],[3.44,.5],[3.05,.52],[2.62,1.02],[1.75,1.34]],x-s*.09,x+s*.14,.03))
   set({mat:rust},()=>at(x+s*.13,drumY,drumZ,0,0,-s*Math.PI/2,()=>{lathe([[0,.05],[.12,.05],[.14,.02],[.27,.03],[.29,0]],sides)}))
   set({mat:iron},()=>at(x-s*.1,1.68,1.8,0,0,-s*Math.PI/2,()=>{can(.17,.32,sides)}))
   // Lift rams.
   set({mat:iron},()=>along([s*1.86,2.62,2],[s*2.12,1.5,2.9],l=>{can(.105,l*.56,lo?8:12);at(0,l*.5,0,0,0,0,()=>can(.125,.09,lo?8:12));set({mat:steel},()=>can(.052,l,8))}))
  })
  // Hood plates follow the drum and flare at the front.
  const R=1.04,shell=(u,v)=>{
   const r=R+.07*T.MathUtils.smoothstep(v,2,2.4)
   return new T.Vector3(-u,drumY+r*Math.sin(v),drumZ-r*Math.cos(v))
  }
  const cuts=[-2.06,-1.24,-.42,.42,1.24,2.06]
  for(let i=1;i<cuts.length;i++)set({mat:armour,lines:1},()=>plate(shell,cuts[i-1],cuts[i],.12,2.34,1,lo?5:8,.05+(i%2)*.03,.012,.02))
  if(!lo)set({mat:rust},()=>{for(const u of cuts.slice(1,-1))tube([.2,.75,1.3,1.8,2.3].map(v=>{const c=shell(u,v);return [c.x,c.y+.1*Math.sin(v),c.z-.1*Math.cos(v)]}),.034,5,8)})
  both(s=>set({mat:iron},()=>at(s*.9,1.78,2.72,.12,0,0,()=>{lathe([[.27,-.14],[.38,-.12],[.38,-.04],[.3,-.02],[.3,.1],[.27,.1]],sides)})))
  both(s=>set({mat:signal,lines:3},()=>slab([[2.42,1.7],[3.06,1.25],[3.02,1.16],[2.36,1.58]],s*2.335,s*2.365,.01)))
  at(0,1.9,2.98,-.35,0,0,()=>clutter(1,.3,lo?4:12,.14))
  set({mat:iron},()=>at(0,1.36,2.2,0,0,0,()=>box(3.9,.24,.24,.03)))
  // Beam from the chassis to the arms.
  both(s=>set({mat:iron},()=>slab([[1.7,1.3],[2.7,1.42],[2.7,1.62],[1.7,1.64]],s*1.02,s*1.2,.02)))
  for(const s of [-1,1])at(s*1.55,1.95,3.12,Math.PI/2-.2,0,0,()=>light(.07))
 })
 // The drum: twin opposed flights carry sand to the middle. Picks ride the
 // flights and lean into the cut.
 set({bone:cutter,mat:rust},()=>at(0,drumY,drumZ,0,0,-Math.PI/2,()=>{
  const half=1.98,r=.52,rim=.7
  lathe([[.2,-half+.12],[.44,-half+.1],[.47,-half],[r+.05,-half],[r+.05,-half+.07],[r,-half+.09],[r,half-.09],[r+.05,half-.07],[r+.05,half],[.47,half],[.44,half-.1],[.2,half-.12]],lo?11:24,[.5,.5,.8,1,1,.6,.6,1,1,.8,.5,.5])
  both(s=>{for(let start=0;start<3;start++){
   const turns=.95,n=lo?8:20,flight=(u,v)=>{
    const t=start*tau/3+u*turns*tau*s
    return new T.Vector3(v*Math.cos(t),s*(half-.05-u*(half-.12)),v*Math.sin(t))
   }
   sheetPair(flight,n)
   const picks=lo?6:11
   for(let i=0;i<picks;i++){
    const u=(i+.35)/picks,t=start*tau/3+u*turns*tau*s
    at(0,s*(half-.05-u*(half-.12)),0,0,-t,0,()=>at(rim,0,0,0,0,-Math.PI/2+s*.16*(i%3-1),()=>at(0,0,0,.62,0,0,()=>{
     // Local y points out of the drum, tipped towards the turn.
     at(0,.01,0,0,0,0,()=>box(.1,.13,.13))
     set({mat:steel},()=>lathe(lo?[[.05,.06],[0,.235]]:[[.05,.06],[.032,.13],[0,.235]],lo?4:5))
    })))
   }
  }})
 }))
 function sheetPair(S,n){
  set({dark:.8},()=>{sheet(S,0,1,.5,.71,n,1);sheet((u,v)=>S(u,.71).add(new T.Vector3(0,.055*v,0)),0,1,0,1,n,1)})
 }

 // Stern: radiators, exhaust stacks, tailings chute, ladder.
 at(0,2.32,-3.86,-Math.PI/2,0,0,()=>{
  both(s=>at(s*.72,0,.02,0,0,0,()=>grille(.98,.78,lo?5:13)))
  at(0,0,0,0,0,0,()=>set({mat:armour,lines:1},()=>box(.34,.14,1,.03)))
 })
 at(0,1.72,-3.82,-Math.PI/2,0,0,()=>clutter(2.4,.36,lo?6:18,.2))
 set({mat:iron,bone:chassis},()=>{
  slab([[-3.2,1.52],[-3.9,1.2],[-4.12,.86],[-4,.8],[-3.72,1.02],[-3.2,1.2]],-.52,.52,.02)
  both(s=>slab([[-3.2,1.7],[-3.95,1.34],[-4.18,.9],[-4,.72],[-3.7,.92],[-3.2,1.1]],s*.52,s*.58,.012))
 })
 set({bone:hull},()=>{ladder([.02,1.8,-3.98],[.02,2.92,-3.98],-.08);both(s=>railing([[s*.2,2.92,-3.8],[s*1.12,2.8,-3.8]],.2,.3))})
 both(s=>set({bone:s>0?stackL:stackR},()=>{
  // An armoured trunk on each side, raked aft, with the pipes standing out of it.
  at(s*1.18,2.82,-2.44,0,0,-s*.07,()=>{
   set({mat:armour,lines:1},()=>{
    slab([[-1.02,-.1],[.92,-.02],[.86,.62],[.3,1.62],[-.72,1.36],[-1.0,.5]],-.23,.23,.035)
    slab([[.2,1.54],[.34,1.68],[.3,1.78],[-.8,1.5],[-.8,1.38],[-.68,1.32]],-.28,.28,.025)
    slab([[-.72,.1],[.66,.14],[.62,.46],[-.74,.42]],s*.22,s*.28,.02)
   })
   at(s*.24,.86,-.24,0,0,-s*Math.PI/2,()=>at(0,0,0,0,Math.PI/2,0,()=>grille(.92,.5,lo?4:8,.05)))
   set({mat:iron},()=>{for(const [z,y,r,h] of [[.06,1.64,.15,.62],[-.3,1.56,.125,.52],[-.6,1.47,.1,.42]])at(0,y,z,-.32,0,0,()=>
    lathe(lo?[[r,-.1],[r,h],[r-.025,h],[r-.04,h-.3],[0,h-.3]]:[[r+.03,-.1],[r+.03,.12],[r,.14],[r,h-.1],[r+.025,h-.08],[r+.025,h],[r-.015,h],[r-.03,h-.3],[0,h-.3]],lo?8:14,lo?[1,1,.7,.12,.05]:[1,1,1,1,.8,.75,.7,.12,.05]))})
   set({mat:rust},()=>tube([[s*.26,0,.62],[s*.3,.5,.6],[s*.3,1.05,.3],[s*.16,1.5,.1]],.035,lo?4:6,lo?5:9))
  })
 }))
 return B.finish()
}

// Machines of one detail level share their geometry.
const shared=new Map()
function borrow(lo){
 let entry=shared.get(lo)
 if(!entry)shared.set(lo,entry={geometry:build(lo),users:0})
 entry.users++
 return {geometry:entry.geometry,release(){
  if(--entry.users)return
  entry.geometry.dispose();shared.delete(lo)
 }}
}

const place=`
attribute vec4 quilt,info,rig;
uniform mat4 bones[${bones}];
uniform float travel,wreck;
varying vec4 panel;
varying vec3 local;
varying float shadeAO;
flat varying vec3 kind;
// Rest position and normal to world space.
void place(){
 vec3 q=position,n=normal;
 int bone=int(rig.x+.5);
 if(rig.y>0.){
  float a=travel/rig.y,c=cos(a),s=sin(a);
  mat2 turning=mat2(c,s,-s,c);
  q.yz=turning*(q.yz-rig.zw)+rig.zw;n.yz=turning*n.yz;
 }
 float ao=info.z;
 if(rig.y<0.){
  // Lay the shoe on the loop. s runs back along the ground, then up and over.
  float s=fract(rig.z+travel/${loop.toFixed(4)})*${loop.toFixed(4)};
  const float R=${bend.toFixed(3)},H=${run.toFixed(3)};
  float arc=3.14159265*R;
  vec2 o,at;
  if(s<2.*H){o=vec2(-1,0);at=vec2(0,H-s);}
  else if(s<2.*H+arc){float t=(s-2.*H)/R;o=vec2(-cos(t),-sin(t));at=vec2(0,-H);}
  else if(s<4.*H+arc){o=vec2(1,0);at=vec2(0,s-3.*H-arc);}
  else{float t=(s-4.*H-arc)/R;o=vec2(cos(t),sin(t));at=vec2(0,H);}
  vec2 g=vec2(-o.y,o.x);
  vec3 q0=q,n0=n;
  q.yz=at+o*(R+q0.y)+g*q0.z+vec2(${axle.toFixed(3)},rig.w);
  n.yz=o*n0.y+g*n0.z;
  ao*=mix(.5,1.,smoothstep(.9,.3,o.x));
  if(rig.y<-1.5&&wreck>0.){
   // The thrown track ends up strung out across the sand.
   float u=rig.z*5.4,bow=.55*sin(u*.9)+.16*u;
   float a=.5*cos(u*.9)+.16,c=cos(a),d=sin(a);
   vec3 flatQ=vec3(q0.x-(${(-trackX).toFixed(2)}),q0.y,q0.z);
   flatQ.xz=mat2(c,-d,d,c)*flatQ.xz;
   flatQ+=vec3(-2.65-bow,.05+.05*sin(rig.z*41.),2.9-u);
   vec3 flatN=n0;flatN.xz=mat2(c,-d,d,c)*flatN.xz;
   float w=smoothstep(.1,.9,wreck);
   q=mix(q,flatQ,w);n=normalize(mix(n,flatN,w)+.001);
  }
 }else if(wreck>0.&&bone!=${cutter}){
  // Buckle the skin and bend the railings.
  vec3 d=vec3(noise(position.yz*1.7+3.),noise(position.xz*1.9+11.),noise(position.xy*1.6+23.))-.5;
  vec3 e=vec3(noise(position.yz*5.+7.),noise(position.xz*5.),noise(position.xy*5.+31.))-.5;
  q+=wreck*(d*.24+e*.09)*(bone==${chassis}?.4:1.);
  n=normalize(n+wreck*(d.zxy*.2+e*.3));
  // The back breaks just behind the middle, and the stern drops off the frame.
  if(bone==${hull}){
   float snap=.3*wreck*smoothstep(-.7,-1.15,position.z),co=cos(snap),si=sin(snap);
   q.yz=mat2(co,-si,si,co)*(q.yz-vec2(3.4,-.9))+vec2(3.4,-.9);
   n.yz=mat2(co,-si,si,co)*n.yz;
   q.x+=.22*wreck*smoothstep(-.7,-1.2,position.z);
  }
 }
 mat4 b=modelMatrix*bones[bone];
 p=(b*vec4(q,1.)).xyz;
 v=mat3(b)*n;
 panel=quilt;local=position+(rig.y<0.?vec3(0.,rig.z*2.4-.3,rig.z*7.):vec3(0.));
 kind=vec3(info.xy,info.w);shadeAO=ao;
}
`
const paint=`
varying vec4 panel;
varying vec3 local;
varying float shadeAO;
flat varying vec3 kind;
uniform float wreck,heat;
uniform highp sampler2DShadow ownShadow;
uniform mat4 ownVP;
float ownLight(vec3 n){
 vec3 q=(ownVP*vec4(p+n*.035,1.)).xyz*.5+.5;
 if(max(abs(q.x-.5),abs(q.y-.5))>.495)return 1.;
 q.z-=.0012;
 float lit=0.;
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)lit+=texture(ownShadow,q+vec3(float(i),float(j),0.)*ownTexel);
 return lit/9.;
}
// Tilt a normal by the screen-space slope of a height in metres.
vec3 bump(vec3 n,float h){
 vec3 a=dFdx(p),b=dFdy(p),u=cross(b,n),w=cross(n,a);
 float d=dot(a,u);
 return normalize(abs(d)*n-sign(d)*(dFdx(h)*u+dFdy(h)*w));
}
void main(){
 int mat=int(kind.x+.5);
 float tone=kind.y;
 // Interpolated normals shorten across a bevel, which marks every edge.
 float bevel=smoothstep(.985,.8,length(v));
 vec3 n=normalize(v),eye=normalize(cameraPosition-p);
 if(dot(n,eye)<-.02)n=-n;
 vec3 flatN=n;
 vec2 uv=panel.xy,half_=panel.zw;
 vec2 gap=half_-abs(uv);
 float edge=abs(min(gap.x,gap.y));
 // Metres per pixel. Each layer of detail fades out before it can shimmer.
 float px=max(length(dFdx(local)),length(dFdy(local)));
 #define SHOW(f) (1.-smoothstep(.22,.62,px*f))
 vec2 q=uv+tone*vec2(37.,91.);
 float n1=.6*noise(q*1.3)+.4*noise(q.yx*vec2(3.1,-2.7)+17.),n2=mix(.5,noise(q*7.3+5.),SHOW(7.)),n3=px<.02?mix(.5,noise(q*31.),SHOW(31.)):.5,n4=px<.0053?mix(.5,noise(q*118.),SHOW(118.)):.5;
 bool painted=mat==${armour}||mat==${signal};
 // Broad sheet dents, casting grain.
 float height=.02*(n2-.5)+.0035*(n3-.5)+.0009*(n4-.5);
 if(mat==${armour})height=.009*n1+.004*(n2-.5)+.0008*(n3-.5);
 if(mat==${rubber})height=.002*(n3-.5);
 float groove=0.,rivet=0.;
 if(kind.z>.5&&kind.z<1.5){
  // Weld seams split big plates into sheets, and rivets follow their edges.
  vec2 cell=vec2(.56,.47)+.2*fract(tone*vec2(7.,13.));
  vec2 s=abs(fract(uv/cell+.5*fract(tone*5.))-.5)*cell;
  s=.5*cell-s;
  float line=min(s.x,half_.y>.34?s.y:9.);
  groove=(1.-smoothstep(.004,.009+px*.8,line))*SHOW(28.)*step(.06,edge);
  }
 if(kind.z>.5){
  vec2 r=gap.x<gap.y?vec2(gap.x,uv.y):vec2(gap.y,uv.x);
  bool big=kind.z>1.5&&kind.z<2.5;
  float every=big?.13:.105;
  r=vec2(r.x-(big?.042:.05),(fract(r.y/every)-.5)*every);
  float d=length(r)*(big?.6:1.),k=SHOW(20.);
  rivet=(1.-smoothstep(.009,.016,d))*k*step(.075,min(half_.x,half_.y));
  height+=(big?.012:.006)*rivet-.006*groove;
 }
 n=bump(n,height);
 // Paint and bare materials.
 vec3 c=mix(vec3(.17,.16,.146),vec3(.33,.305,.262),tone*tone*.6+.4*tone);
 float gloss=.32,metal=0.;
 if(mat==${iron}){c=mix(vec3(.125,.113,.1),vec3(.2,.176,.15),tone);gloss=.4;}
 if(mat==${rubber}){c=vec3(.15,.133,.115);gloss=.22;}
 if(mat==${steel}){c=vec3(.46,.42,.36);gloss=.75;metal=.6;}
 if(mat==${signal})c=mix(vec3(.45,.235,.105),vec3(.52,.33,.16),tone);
 if(mat==${rust}){c=mix(vec3(.17,.118,.086),vec3(.265,.185,.13),n2);gloss=.34;}
 if(kind.z>2.5){
  float band=abs(fract((uv.x+uv.y)*4.6)-.5);
  c=mix(c,vec3(.075,.068,.06),smoothstep(.25-px*4.6,.25+px*4.6,band)*SHOW(4.));
 }
 c*=.7+.42*n1+.2*n2;
 // Chips start at edges and grow with the grain. Rust sits inside them.
 float rim=exp(-max(edge,0.)*26.)*.36+bevel*.42*smoothstep(.3,.62,n1);
 float wear=n2*.5+n3*.36+n4*.14;
 float chip=smoothstep(.6,.74,wear+rim*.62-.03);
 rim*=smoothstep(.03,.16,min(half_.x,half_.y));
 float corrosion=smoothstep(.5,.74,(.6*noise(q*2.3+9.)+.4*noise(q.yx*vec2(5.7,-5.1)))*.62+n3*.38+.12*rim);
 if(painted){
  c=mix(c,mix(vec3(.31,.165,.09),vec3(.2,.115,.075),n3),corrosion*.55*smoothstep(.4,.7,n1));
  vec3 bare=mix(vec3(.3,.17,.1),vec3(.52,.47,.4),smoothstep(.35,.8,n4*.4+bevel*.7));
  c=mix(c,bare,chip*.85);gloss=mix(gloss,.6,chip);
 }else if(mat!=${glass}&&mat!=${lamp}){
  c=mix(c,vec3(.5,.44,.36),smoothstep(.5,.95,bevel+.35*(n3-.5))*(mat==${rubber}?.12:.5));
  c=mix(c,vec3(.285,.155,.085),corrosion*(mat==${steel}?.35:.4)*(mat==${rubber}?.3:1.));
 }
 // Scratches along two directions.
 float drag=noise(vec2(q.x*2.1+q.y*.7,q.y*95.-q.x*22.))*SHOW(48.);
 c+=(painted?.13:mat==${rubber}?0.:.06)*smoothstep(.86,.95,drag)*step(.4,n1);
 // Oil and rust run down upright faces from the seams.
 float upright=1.-smoothstep(.45,.85,abs(flatN.y));
 float across=abs(flatN.x)>abs(flatN.z)?local.z:local.x;
 float run=mix(.45,noise(vec2(across*11.+tone*40.,local.y*.75)),SHOW(9.))*.6+mix(.45,noise(vec2(across*39.,local.y*1.6+tone*9.)),SHOW(39.))*.4;
 float streak=smoothstep(.5,.78,run)*upright;
 c*=1.-.62*streak;
 // Pale salt and dust washed down between the oil runs.
 if(painted)c=mix(c,vec3(.52,.44,.335),.34*upright*smoothstep(.5,.78,mix(.5,noise(vec2(across*17.+tone*70.+8.,local.y*.9)),SHOW(17.)))*smoothstep(.25,.7,n1));
 c=mix(c,vec3(.33,.19,.1),.3*smoothstep(.62,.8,1.-run)*upright*float(painted));
 c*=1.-.75*groove;c*=1.-.25*smoothstep(.016,.03,edge)*(1.-smoothstep(.03,.075,edge))*step(.5,kind.z);
 // Sand lies on top faces, fills recesses and coats everything near the ground.
 float drift=.6*noise(vec2(local.z*.9+tone*9.,local.x*1.7))+.4*n1;
 float lie=smoothstep(.5,1.02,flatN.y+.3*(drift-.5)+.1*(n3-.5));
 lie*=mix(.5,1.,smoothstep(.34,.06,edge))*(.45+.6*drift);
 float film=(1.-smoothstep(.3,2.1,local.y+.9*(n1-.5)))*(.3+.4*n2)+.1+.08*n1;
 if(mat==${glass}||mat==${lamp}){lie*=.3;film*=.35;}
 float dusty=max(lie*.86,film*(mat==${steel}?.45:.8));
 vec3 dust=mix(vec3(.6,.47,.325),vec3(.74,.6,.43),n3);
 dusty*=smoothstep(.05,.4,shadeAO+.25*n1);c=mix(c,dust,dusty);gloss*=1.-.8*dusty;metal*=1.-.7*dusty;
 c*=mix(.34,1.,smoothstep(.08,.5,shadeAO));
 // Fire: soot, scale and paint burnt to bare orange steel at its edge.
 float glow=0.,shut=1.;
 if(wreck>0.){
  float f=noise(local.xz*.9+local.y*.6+4.)*.55+noise(local.zy*2.3+7.)*.3+n2*.15;
  float burnt=smoothstep(.62,.38,f+.55*(1.-wreck)-.1*smoothstep(3.,4.4,local.y));
  float ring=smoothstep(.0,.45,burnt)*(1.-smoothstep(.45,.95,burnt));
  c=mix(c,vec3(.36,.2,.11),ring*.65);
  c=mix(c,vec3(.032,.028,.026)+.085*smoothstep(.55,.8,n3)*n1,burnt*.93);
  if(painted){
   // A blast hole in some plates, torn bright at the lip and scorched around.
   vec2 at=(vec2(fract(tone*17.3),fract(tone*31.7))-.5)*1.3*half_;
   vec2 away=uv-at;
   float turn=atan(away.y,away.x);
   float ragged=.16*(noise(vec2(turn*1.9+tone*50.,tone*9.))-.5)+.1*(noise(vec2(turn*6.+tone*20.,2.))-.5)+.05*(n3-.5);
   // Hide the join where the angle wraps.
   ragged*=smoothstep(3.14,2.7,abs(turn));
   float wide=(.12+.2*fract(tone*53.))*step(.42,fract(tone*7.7))*step(.3,min(half_.x,half_.y));
   float d=length(away)+ragged-wide,open=step(.01,wide)*smoothstep(.45,.8,wreck);
   c=mix(c,vec3(.03,.026,.024),open*exp(-max(d,0.)*5.)*(.6+.4*sin(turn*23.+n2*6.)));
   c=mix(c,vec3(.4,.33,.265),open*(1.-smoothstep(.0,.02,abs(d-.008)))*smoothstep(.25,.7,n2)*.8);
   float torn=open*(1.-smoothstep(-.006,.004,d));
   c=mix(c,vec3(.006),torn);dusty*=1.-torn;shut=1.-torn;
   glow=torn*.32*smoothstep(-.06,-.22,d)*smoothstep(.45,.8,n2);
  }
  gloss*=1.-.8*burnt;metal*=1.-burnt;
  float vein=abs(noise(q*6.+3.)-.5);
  glow+=(1.-smoothstep(.0,.035,vein))*burnt*smoothstep(.6,.72,n1)*.8;
  glow*=heat*(.65+.35*sin(clock*9.+tone*40.));
 }
 float ao=clamp(shadeAO,0.,1.);
 ao*=.55+.45*smoothstep(-.01,.05,edge+bevel);
 // The sun, blocked by the machine itself, the worm, and the dunes.
 vec4 ground=texture2D(field,(p.xz+origin+.25)/256.);
 float up=max(0.,p.y-ground.r);
 float facing=dot(n,sun),light=0.;
 if(facing>0.)light=facing*ownLight(flatN)*visibility(flatN)*smoothstep(0.,1.,ground.a+up*.16);
 vec3 fill=vec3(.44,.45,.455)*(.78+.42*n.y)+vec3(.27,.19,.115)*max(0.,.35-n.y)*exp(-up*.16)+.1*max(0.,dot(n,vec3(.73,.45,.5)));
 light*=shut;
 vec3 lit=c*(fill*ao*1.06+vec3(1.5,1.29,1.)*light);
 vec3 h=normalize(eye+sun);
 float shine=mix(8.,70.,gloss*gloss),fres=pow(1.-max(0.,dot(n,eye)),4.);
 float spec=pow(max(0.,dot(n,h)),shine)*light*(.12+1.15*gloss*gloss);
 vec3 tint=mix(vec3(1.),c*2.,metal);
 lit+=vec3(1.,.83,.6)*tint*spec;
 lit+=sky(reflect(-eye,n))*tint*ao*shut*(fres*(.09+.3*gloss)+metal*.2);
 if(mat==${glass}){
  // Dark panes with a lit bridge behind them.
  float room=smoothstep(.0,.2,uv.y+.12)*.5+.25;
  lit=mix(vec3(.03,.035,.037),vec3(1.05,.7,.36)*room,.72*(1.-wreck))*(1.-dusty)+c*dusty*(.4+light);
  lit+=sky(reflect(-eye,n))*(.07+.75*fres)*(1.-.6*dusty)*ao;
 }
 if(mat==${lamp})lit=mix(lit,vec3(1.04,.95,.78),(1.-smoothstep(0.,1.,wreck))*(.55+.45*max(0.,dot(n,eye))));
 lit+=glow*vec3(1.25,.36,.07);
 gl_FragColor=vec4(haze(lit),1.);
}`

// Lit billows. The emitter sets centre q, radius r, colour c and opacity a.
const puff={
 vertex:(count,emit)=>`
 uniform float age,pace,wreck;
 varying vec2 st,swirl;
 varying vec4 tint;
 varying vec3 way;
 varying float size;
 void main(){
  float id=float(gl_InstanceID);
  vec3 seed=vec3(hash(vec2(id,5.)),hash(vec2(id,13.)),hash(vec2(id,27.)));
  vec3 q=vec3(0),c=vec3(1);
  float r=0.,a=0.,t=0.,stretch=1.;
  ${emit}
  p=(modelMatrix*vec4(q,1.)).xyz;
  st=position.xy;swirl=seed.xy*17.+vec2(0.,-t*1.6);
  size=r;
  vec4 view=viewMatrix*vec4(p,1.);
  view.xy+=st*r*vec2(1.,stretch);
  way=mat3(viewMatrix)*sun;
  tint=vec4(c,a*smoothstep(.4,2.5,-view.z));
  if(a<=0.)view=vec4(0.,0.,1.,1.);
  gl_Position=projectionMatrix*view;
 }`,
 fragment:(grounded)=>`
 varying vec2 st,swirl;
 varying vec4 tint;
 varying vec3 way;
 varying float size;
 void main(){
  float d=dot(st,st);
  if(d>1.)discard;
  if(size<.07){gl_FragColor=vec4(haze(tint.rgb),tint.a*(1.-smoothstep(.55,1.,d)));return;}
  vec2 q=st*1.5+swirl;
  float w=noise(q*1.3);
  q+=vec2(w,noise(q*1.7+4.))*.9;
  float f=noise(q*1.6)*.5+noise(q*3.7)*.29+noise(q*8.3)*.21;
  float body=(1.-d)*1.05+(f-.5)*1.5;
  float a=smoothstep(${grounded?'.0,1.25':'.12,.95'},body)*(1.-d*d);
  ${grounded?`vec3 at=p+vec3(st*size,0.)*mat3(viewMatrix);
  a*=smoothstep(-.1,.55,at.y-texture2D(field,(at.xz+origin+.25)/256.).r);`:''}
  // Light each billow as a lumpy ball, with the sun leaking through thin parts.
  vec3 n=normalize(vec3(st+(vec2(f,w)-.5)*1.1,.75*sqrt(1.-d)+.15));
  float sunny=clamp(.5+.62*dot(n,way),0.,1.);
  vec3 c=tint.rgb*(${grounded?.66:.42}+${grounded?.6:.92}*sunny*${grounded?'vec3(1.05,.99,.93)':'vec3(1.08,1.,.88)'}+.22*(f-.5));
  ${grounded?'':'c+=vec3(.16,.12,.07)*pow(max(0.,-way.z),3.)*(1.-a);'}
  gl_FragColor=vec4(haze(c),a*tint.a);
 }`
}

export function createHarvester(kit){
 const object=new T.Group(),lo=!!kit.mobile,{geometry,release}=borrow(lo)
 const pose=Array.from({length:bones},()=>new T.Matrix4())
 const size=lo?512:1024
 const map=new T.WebGLRenderTarget(size,size,{depthTexture:new T.DepthTexture(size,size)})
 map.depthTexture.compareFunction=T.LessEqualCompare
 map.depthTexture.magFilter=map.depthTexture.minFilter=T.LinearFilter
 const own={
  bones:{value:pose},travel:{value:0},wreck:{value:0},heat:{value:0},age:{value:0},pace:{value:0},
  ownShadow:{value:map.depthTexture},ownVP:{value:new T.Matrix4()},spot:{value:new T.Vector4()}
 }
 const uniforms={...kit.uniforms,...own}
 const texel='#define ownTexel '+(1.1/size).toFixed(6)+'\n'
 const meshes=[]
 function add(g,vertexShader,fragmentShader,more={}){
  const material=new T.ShaderMaterial({uniforms,vertexShader:kit.common+vertexShader,fragmentShader:kit.common+fragmentShader,side:T.DoubleSide,...more})
  material.forceSinglePass=true
  const mesh=new T.Mesh(g,material)
  object.add(mesh);meshes.push(mesh)
  return mesh
 }
 const project='gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);'
 const body=add(geometry,place+`void main(){place();${project}}`,texel+kit.shade+paint)

 // The game's shadow map stops 20 m from the worm, so the machine keeps its
 // own. It is redrawn only when the machine turns against the sun or breaks.
 const darkness=new T.Scene(),lamp=new T.OrthographicCamera(-1,1,1,-1,1,60)
 darkness.matrixWorldAutoUpdate=false
 const caster=new T.Mesh(geometry,new T.ShaderMaterial({
  uniforms,vertexShader:kit.common+place+`void main(){place();${project}}`,fragmentShader:'void main(){gl_FragColor=vec4(1.);}',
  side:T.DoubleSide,colorWrite:false
 }))
 caster.frustumCulled=false;caster.matrixAutoUpdate=false
 darkness.add(caster)
 const sunward=kit.uniforms.sun.value,middle=new T.Vector3(),seen={turn:new T.Quaternion(),wreck:-1,travel:1e9}
 let stale=true
 function cast(renderer){
  if(!stale)return
  stale=false
  const target=renderer.getRenderTarget(),clear=renderer.autoClear
  renderer.autoClear=true
  renderer.setRenderTarget(map);renderer.render(darkness,lamp)
  renderer.setRenderTarget(target);renderer.autoClear=clear
 }
 body.onBeforeRender=cast

 // A real shadow on the dunes: a patch of sand down-sun of the machine that
 // looks itself up in the same map. It takes the colour the dunes have in shade.
 const patch=new T.PlaneGeometry(1,1,lo?9:16,lo?18:40).rotateX(-Math.PI/2)
 const drape=add(patch,`
  uniform vec4 spot;
  varying float reach;
  void main(){
   vec2 down=-normalize(sun.xz),side=vec2(down.y,-down.x);
   float u=position.x*2.,w=(position.z+.5);
   reach=w*spot.w-spot.z;
   vec2 xz=modelMatrix[3].xz+side*u*spot.z+down*reach;
   p=vec3(xz.x,0.,xz.y);
   vec4 land=texture2D(field,(p.xz+origin+.25)/256.);
   p.y=land.r+spot.y+.02;
   vec4 view=viewMatrix*vec4(p,1.);
   // Draw the patch slightly nearer so that coarse sand does not cut through.
   view.xyz*=1.-min(.02,.34/length(view.xyz));
   gl_Position=projectionMatrix*view;
  }`,`
  uniform vec4 spot;
  uniform highp sampler2DShadow ownShadow;
  uniform mat4 ownVP;
  varying float reach;
  void main(){
   vec3 q=(ownVP*vec4(p+vec3(0.,.03,0.),1.)).xyz*.5+.5;
   if(max(abs(q.x-.5),abs(q.y-.5))>.49)discard;
   // Penumbra widens away from the machine.
   float wide=(.0011+.00055*max(0.,reach)),a=0.,turn=hash(gl_FragCoord.xy)*6.28;
   for(int i=0;i<12;i++){
    float r=sqrt((float(i)+.5)/12.),t=float(i)*2.4+turn;
    a+=1.-texture(ownShadow,q+vec3(cos(t)*r*wide,sin(t)*r*wide,-.0016));
   }
   a/=12.;
   vec2 xz=p.xz+origin;
   float patchiness=noise(xz*.104)*.68+noise(xz*.042)*.32;
   vec3 c=mix(vec3(.208,.164,.143),vec3(.276,.221,.183),patchiness);
   c=mix(c,c*vec3(.9,1.,1.16),(1.-smoothstep(-3.,-.64,p.y))*.76)+.012*noise(xz*2.);
   gl_FragColor=vec4(haze(c),a*spot.x*.93);
  }`,{transparent:true,depthWrite:false})
 drape.renderOrder=1;drape.frustumCulled=false;drape.onBeforeRender=cast

 const quads=(count,emit,grounded)=>{
  const g=new T.InstancedBufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
  g.setIndex([0,1,2,0,2,3]);g.instanceCount=count
  const mesh=add(g,puff.vertex(count,emit),puff.fragment(grounded),{transparent:true,depthWrite:false})
  mesh.renderOrder=3;mesh.frustumCulled=false
  return mesh
 }
 const smokes=lo?44:84,grains=lo?30:80,clouds=lo?40:76
 quads(smokes,`
  // Most puffs leave the big front stack on each side, so they join up.
  float k=floor(id*.5),s=mod(id,2.)<.5?-1.:1.,row=mod(k,4.)<2.?0.:mod(k,4.)-1.;
  float life=3.1;
  t=fract((k+.5*step(0.,s)+.35*seed.x)/${smokes/2}.+age/life);
  vec3 from=vec3(s*1.3,row<.5?5.02:row<1.5?4.84:4.65,row<.5?-2.56:row<1.5?-2.9:-3.16);
  q=from+vec3(0.,3.*(1.-exp(-t*1.5)),-.2*t);
  // The machine drives out from under its own smoke.
  q.z-=pace*t*life*.5;
  q+=(seed-.5)*vec3(1.1,.9,1.1)*t+vec3(.5,0.,0.)*t*t;
  r=.2+1.35*pow(t,.62);
  a=.6*smoothstep(0.,.025,t)*pow(1.-t,1.25);
  c=mix(vec3(.115,.1,.09),vec3(.4,.335,.275),smoothstep(0.,.75,t));
  if(wreck>0.){
   // Broken pipes die and the hull burns.
   t=fract((id+seed.x)/${smokes}.+age*.24);
   vec3 fire=mix(vec3(-.7,2.5,1.),vec3(.8,2.7,-1.4),step(.5,seed.y));
   vec3 w=fire+vec3((seed.x-.5)*1.1+t*t*1.5,8.6*(1.-exp(-t*1.5)),(seed.z-.5)*1.1-t*1.2);
   q=mix(q,w,wreck);r=mix(r,.36+2.*t,wreck);
   a=mix(a,.86*smoothstep(0.,.07,t)*pow(1.-t,1.1),wreck);
   c=mix(c,mix(vec3(.045,.038,.034),vec3(.29,.245,.205),t*t),wreck);
   c+=wreck*vec3(1.5,.5,.09)*(1.-smoothstep(.0,.09,t))*step(.45,seed.z);
  }
 `,false)
 quads(clouds+grains,`
  float live=(1.-wreck)*smoothstep(0.,2.5,pace);
  bool grain=id>=${clouds}.;
  if(grain){
   // Clods and grit thrown over the drum.
   t=fract(seed.z+age*(.9+seed.y*.5));
   float s=t*1.05;
   q=vec3((seed.x-.5)*4.3,.35+s*(1.7+3.1*seed.y)-4.9*s*s,4.05+s*(.8+2.2*seed.z));
   q.z-=pace*s*.35;q.x+=(seed.x-.5)*s*2.4;
   r=.009+.022*seed.y*seed.y*seed.y;stretch=1.6+seed.x;a=live*(1.-smoothstep(.75,1.,t));
   c=mix(vec3(.4,.3,.205),vec3(.72,.57,.4),seed.x);
  }else{
   float part=mod(id,5.),life=1.7+seed.y;
   t=fract(id*.618034+age/life);
   float push=1.-exp(-t*2.6);
   if(part<3.){
    // Half boils up in front of the drum, half spills out at its ends.
    bool end=seed.z>.55;
    q=end?vec3((seed.x>.5?1.:-1.)*(2.25+1.3*push),.1+.75*push*seed.y,3.2-pace*t*life*.75):
     vec3((seed.x-.5)*4.6,.05+push*(.35+.85*seed.y),3.9+push*.75-pace*t*life*.3);
    r=.34+(end?1.35:1.)*push;a=1.;
   }else{
    float s=part<4.?-1.:1.;
    q=vec3(s*(1.9+.6*seed.x),.05+push*(.25+.75*seed.z),(seed.z>.4?-3.:.1)-pace*t*life*.85);
    q.x+=s*t*.9;r=.3+1.5*push;a=.85;
   }
   a*=live*smoothstep(0.,.08,t)*pow(1.-t,1.1);
   c=mix(vec3(.63,.505,.36),vec3(.76,.63,.455),seed.y);
  }
 `,true)

 // Where each part goes in a wreck: pivot, landing place, tumble, and how high
 // it is thrown. Landing heights follow the sand.
 const debris=[
  [flung,[1.95,3.3,-.9],[5.1,.25,-1.7],[.25,.5,3.75],2.4],
  [flung+1,[2.25,2.9,.4],[4.3,.2,2.2],[.2,-.7,1.45],1.6],
  [flung+2,[-2.25,2.9,.4],[-4.4,.18,.4],[.15,.5,-1.75],1.7],
  [flung+3,[-1.95,3.6,.6],[-3.9,.4,-2.5],[-.5,1.1,-2.9],2.6],
  [flung+4,[1.2,4.1,.9],[2.9,.35,4.6],[2.7,.4,.35],3],
  [tank,[2.27,1.93,-2.1],[3.7,.16,-3.9],[.1,1.2,.2],1.1],
  [mast,[0,4.35,0],[-1.6,.5,4.9],[1.35,.3,.5],2.2]
 ]
 const e=new T.Euler(),turn=new T.Quaternion(),still=new T.Quaternion(),unit=new T.Vector3(1,1,1),at=new T.Vector3(),m=new T.Matrix4()
 const swing=(bone,parent,pivot,rx,ry,rz,dx=0,dy=0,dz=0)=>{
  pose[bone].makeRotationFromEuler(e.set(rx,ry,rz)).setPosition(pivot[0]+dx,pivot[1]+dy,pivot[2]+dz)
  pose[bone].multiply(m.makeTranslation(-pivot[0],-pivot[1],-pivot[2]))
  if(parent!=null)pose[bone].premultiply(pose[parent])
 }
 let travel=0,spin=0,cooled=0
 return {object,update(s,dt){
  const w=s.wrecked,u=T.MathUtils.smootherstep(w,0,1)
  travel+=s.speed*dt;spin+=(1.5+s.speed*.85)*dt*(1-w)
  cooled=w?cooled+dt:0
  own.travel.value=travel%(loop*1000);own.wreck.value=w;own.age.value=s.time;own.pace.value=s.speed
  own.heat.value=w*Math.exp(-.28*cooled)
  object.position.set(s.x,s.y,s.z)
  object.rotation.set(-s.pitch,s.heading,s.roll,'YXZ')
  object.updateMatrix();object.matrixWorld.copy(object.matrix)
  // It goes down by the nose, onto the side that lost its track.
  swing(chassis,null,[0,0,0],.1*u,0,.13*u,0,-.24*u,0)
  swing(hull,chassis,[0,1.6,0],.07*u,-.07*u,.06*u,-.12*u,-.26*u,.1*u)
  swing(hood,chassis,[0,1.6,1.8],.2*u,.17*u,-.1*u,.1*u,.08*u,.12*u)
  swing(cutter,null,[0,drumY,drumZ],0,-.42*u,-.07*u,.7*u,-.22*u,1*u)
  pose[cutter].multiply(m.makeTranslation(0,drumY,drumZ)).multiply(m.makeRotationX(spin)).multiply(m.makeTranslation(0,-drumY,-drumZ))
  // Same hinge as the broken back in the shader.
  const stern=pose[hull].clone().multiply(new T.Matrix4().makeTranslation(.22*u,3.4,-.9)).multiply(new T.Matrix4().makeRotationX(-.3*w)).multiply(new T.Matrix4().makeTranslation(0,-3.4,.9))
  swing(stackL,null,[1.2,2.9,-2.3],-.3*u,.2*u,-.95*u,.1*u,-.12*u,0)
  pose[stackL].premultiply(stern)
  swing(stackR,null,[-1.2,2.9,-2.3],-.24*u,0,.2*u)
  pose[stackR].premultiply(stern)
  swing(cab,hull,[0,3.2,1.7],.36*u,.12*u,.18*u,0,-.24*u,.05*u)
  pose[sand].identity()
  if(w){
   const c=Math.cos(s.heading),d=Math.sin(s.heading),o=kit.uniforms.origin.value,base=terrain(s.x+o.x,s.z+o.y)
   for(const [bone,pivot,to,tumble,high] of debris){
    const X=s.x+o.x+to[0]*c+to[2]*d,Z=s.z+o.y-to[0]*d+to[2]*c
    // Cancel the vehicle's own tilt: the sand is known in world space.
    const land=to[1]+terrain(X,Z)-base+to[2]*-Math.sin(s.pitch)+to[0]*-Math.sin(s.roll)
    at.set(T.MathUtils.lerp(pivot[0],to[0],w),T.MathUtils.lerp(pivot[1],land,w*w)+high*4*w*(1-w)*(1-.5*w),T.MathUtils.lerp(pivot[2],to[2],w))
    turn.setFromEuler(e.set(tumble[0]*w,tumble[1]*w,tumble[2]*w))
    pose[bone].compose(at,turn,unit).multiply(m.makeTranslation(-pivot[0],-pivot[1],-pivot[2]))
   }
  }else for(const [bone] of debris)pose[bone].copy(pose[hull])

  // Aim the private shadow map along the sun, wide enough for the debris.
  const reach=6.1+3*u
  middle.set(s.x,s.y+2.2,s.z)
  lamp.left=lamp.bottom=-reach;lamp.right=lamp.top=reach;lamp.updateProjectionMatrix()
  lamp.position.copy(middle).addScaledVector(sunward,30);lamp.lookAt(middle);lamp.updateMatrixWorld()
  own.ownVP.value.multiplyMatrices(lamp.projectionMatrix,lamp.matrixWorldInverse)
  if(seen.wreck!==w||seen.turn.angleTo(object.quaternion)>.004||Math.abs(seen.travel-travel-spin)>.12){
   stale=true;seen.wreck=w;seen.turn.copy(object.quaternion);seen.travel=travel+spin
  }
  // Fade the ground patch out where the sand itself is lifted into the haze.
  const lift=s.y-terrain(s.x+kit.uniforms.origin.value.x,s.z+kit.uniforms.origin.value.y)
  const buried=T.MathUtils.clamp(-lift/5,0,1)
  own.spot.value.set((1-T.MathUtils.smoothstep(Math.hypot(s.x,s.z),70,84))*(1-buried),0,reach,2*reach+13)
  object.updateMatrixWorld(true)
  caster.matrixWorld.copy(object.matrixWorld)
 },dispose(){
  object.removeFromParent()
  for(const mesh of meshes){
   mesh.material.dispose()
   if(mesh.geometry!==geometry)mesh.geometry.dispose()
  }
  caster.material.dispose();map.depthTexture.dispose();map.dispose();release()
  object.clear();darkness.clear()
 }}
}
