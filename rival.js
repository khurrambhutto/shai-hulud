import * as T from 'three'

// The Old One. Its body, throat and teeth are the player worm's own mesh from
// kit.worm(), sculpted once at full resolution. The relief is kept in a small
// map, so the drawn mesh can be much coarser and still light like the original.
const cols=160,rows=334,step=.12
const bodyRows=436,mouthRows=81,teeth=4368
const mouthAt=bodyRows*cols*3,teethAt=mouthAt+mouthRows*cols*3
const tau=Math.PI*2
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x))
const mix=(a,b,t)=>a+(b-a)*t
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
const bell=x=>Math.exp(-x*x)
function hash(x,y,z){
 let h=Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(z,1440662683)
 h=Math.imul(h^h>>>13,1274126177)
 return ((h^h>>>16)>>>0)/4294967296
}
function noise(x,y,z){
 const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z)
 let u=x-i,v=y-j,w=z-k
 u*=u*(3-2*u);v*=v*(3-2*v);w*=w*(3-2*w)
 const edge=(b,c)=>{const a=hash(i,j+b,k+c);return a+(hash(i+1,j+b,k+c)-a)*u}
 const near=mix(edge(0,0),edge(1,0),v)
 return mix(near,mix(edge(0,1),edge(1,1),v),w)
}
const fbm=(x,y,z)=>.56*noise(x,y,z)+.29*noise(x*2.1+7,y*2.1,z*2.1)+.15*noise(x*4.3,y*4.3+3,z*4.3)
// The same scars and folds every time.
function dice(seed){
 return ()=>{
  seed=seed+0x6d2b79f5|0
  let t=Math.imul(seed^seed>>>15,1|seed)
  t=t+Math.imul(t^t>>>7,61|t)^t
  return ((t^t>>>14)>>>0)/4294967296
 }
}

// Old wounds as strokes in metres around and along the body.
function wounds(){
 const rnd=dice(41),strokes=[],pits=[],folds=[]
 for(let i=0;i<17;i++){
  const a=rnd()*tau,s=i<6?1.2+rnd()*7:rnd()*37,turn=.25+rnd()*1.1,flip=rnd()<.5?-1:1
  // Some came from claws and run side by side.
  const claws=i%3===0?3:1,length=1.1+rnd()*2.3
  for(let k=0;k<claws;k++)strokes.push({
   a:a+k*.2,s:s+k*.16,x:Math.cos(turn)*flip,y:Math.sin(turn),length:length*(1-.18*k),
   width:.1+.09*rnd(),depth:.1+.12*rnd(),bend:rnd()*2-1
  })
 }
 for(let i=0;i<75;i++)pits.push({a:rnd()*tau,s:rnd()*39,r:.16+.42*rnd()**2,depth:.05+.09*rnd()})
 for(let s=1.75;s<41;s+=.95+1.75*rnd())folds.push({s,depth:.15+.27*rnd(),rim:.07+.15*rnd()})
 return {strokes,pits,folds}
}
const around=a=>a-tau*Math.round(a/tau)
// Radius and forward shift of the torn lip, shared by the hide and the throat.
function lip(a,s){
 const x=Math.cos(a)*3,y=Math.sin(a)*3
 const near=1-smooth(0,2.6,s)
 const bite=smooth(.6,.82,noise(x*.7+3,y*.7,9.5))
 const swell=(fbm(x*.55,y*.55,4)-.5)*.5-.16*bite
 const shift=(fbm(x*.6+5,y*.6,2)-.5)*.95+.55*bite
 return [swell*near,shift*near*near]
}
const bulk=s=>1+.38*smooth(4,32,s)

function sculpt(worm){
 const {strokes,pits,folds}=wounds(),size=rows*cols
 const xyz=new Float32Array(size*3),height=new Float32Array(size),radius=new Float32Array(size)
 const molt=new Float32Array(size),scar=new Float32Array(size),wear=new Float32Array(size)
 for(let r=0,i=0;r<rows;r++){
  const s=r*step
  // Only what can reach this row.
  const ridges=folds.filter(f=>Math.abs(f.s-s)<2.1),cuts=strokes.filter(w=>Math.abs(w.s-s)<4),dents=pits.filter(w=>Math.abs(w.s-s)<1.8*w.r)
  let mean=0
  for(let c=0,k=r*cols*3;c<cols;c++,k+=3)mean+=Math.hypot(worm[k],worm[k+1])/6500/cols
  for(let c=0;c<cols;c++,i++){
   const k=i*3,ux=worm[k],uy=worm[k+1],l=Math.hypot(ux,uy)||1
   const a=Math.atan2(uy,ux),x=ux/l*3,y=uy/l*3
   const own=(l/6500-mean)*1.15
   let h=own+(fbm(x*.34,y*.34,s*.3)-.5)*.62
   // Overlapping plates: each ends in a raised, partly broken rim over a deep fold.
   const wander=s+(noise(x*.42,y*.42,s*.22)-.5)*1.25+(noise(x*1.3,y*1.3,s*.8)-.5)*.3
   let crest=0
   for(const f of ridges){
    const d=wander-f.s
    if(d<-1.2||d>.9)continue
    const whole=smooth(.3,.52,noise(x*.95+f.s,y*.95,f.s*3.1))
    const open=.35+.65*noise(x*.6,y*.6+f.s,f.s)
    const rim=smooth(-1.1,-.12,d)*(1-smooth(-.1,.07,d))
    h+=f.rim*rim*whole-f.depth*open*bell((d-.13)/.17)
    crest=Math.max(crest,rim*rim*whole)
   }
   // Bark-like fissures along the body.
   const bark=Math.abs(2*noise(x*1.5+3,y*1.5,s*.42+(noise(x,y,s)-.5)*.5)-1)
   const split=Math.abs(2*noise(x*2.9,y*2.9+8,s*.95)-1)
   h-=.13*(1-smooth(0,.2,bark))+.055*(1-smooth(0,.24,split))
   h+=.05*(noise(x*3.6,y*3.6,s*3.6)-.5)
   let healed=0
   for(const w of cuts){
    const dy=s-w.s,dx=around(a-w.a)*3
    if(Math.abs(dx)>4)continue
    const t=(dx*w.x+dy*w.y)/w.length
    if(t*t>1.3)continue
    const off=dx*w.y-dy*w.x+w.bend*.35*t*t+.12*(noise(x*2,y*2,s*2)-.5)
    const fade=1-smooth(.55,1.1,Math.abs(t)),wide=w.width*(.45+.55*fade)
    h+=fade*(w.depth*.45*bell((Math.abs(off)-wide*1.9)/(wide*.9))-w.depth*bell(off/wide))
    healed=Math.max(healed,fade*bell(off/(wide*1.35)))
   }
   for(const w of dents){
    const dy=s-w.s,dx=around(a-w.a)*3,d=Math.sqrt(dx*dx+dy*dy)/w.r
    if(d>1.8)continue
    h+=w.depth*(.75*bell((d-1)/.24)-(1-smooth(.35,.95,d)))
    healed=Math.max(healed,.55*bell((d-1)/.2))
   }
   // How far inside the moult this point is. Noise tears the outline, leaves
   // islands of old hide behind and keeps more of it along the back.
   const top=smooth(.55,.98,y/3)
   let bare=Math.min(s-9,21-s)+(fbm(x*.5+11,y*.5,s*.5)-.5)*4.2+(noise(x*2.7,y*2.7,s*2.7)-.5)*.85
   bare=Math.min(bare,s-7.3,22.9-s)
   const island=fbm(x*.62+20,y*.62,s*.62+4)
   bare=Math.min(bare,(.655-.1*top-island)*9+(noise(x*3.1,y*3.1+6,s*3.1)-.5)*.7)
   const raw=smooth(-.1,.14,bare)
   if(raw){
    const crease=Math.abs(2*noise(x*.7,y*.7,s*2.1+noise(x*1.1,y*1.1,s))-1)
    const under=own*.35+(fbm(x*.34,y*.34,s*.3)-.5)*.45-.16-.075*(1-smooth(0,.3,crease))
    h=mix(h,under+.18*(h-own),raw)
   }
   h+=.15*bell((bare+.2)/.2)*(.4+noise(x*2,y*2,s*2))
   const [swell,shift]=lip(a,s)
   const near=smooth(0,1.4,s)
   const rad=mean*bulk(s)+mix(own*.6+.35*(h-own),h,near)+swell
   radius[i]=rad;height[i]=h+swell*.5
   molt[i]=bare;scar[i]=healed*(1-raw);wear[i]=crest
   xyz[k]=ux/l*rad;xyz[k+1]=uy/l*rad;xyz[k+2]=worm[k+2]/560+shift
  }
 }
 return {xyz,height,radius,molt,scar,wear}
}
// Wraps around the body and stops at the ends.
function blur(src,n){
 const a=new Float32Array(src.length),b=new Float32Array(src.length)
 for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
  let sum=0
  for(let d=-n;d<=n;d++)sum+=src[r*cols+(c+d+cols)%cols]
  a[r*cols+c]=sum/(2*n+1)
 }
 for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
  let sum=0
  for(let d=-n;d<=n;d++)sum+=a[clamp(r+d,0,rows-1)*cols+c]
  b[r*cols+c]=sum/(2*n+1)
 }
 return b
}
function texture(data,w,h,wrap=T.RepeatWrapping){
 const t=new T.DataTexture(data,w,h,T.RGBAFormat)
 t.wrapS=T.RepeatWrapping;t.wrapT=wrap
 t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter
 t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true
 return t
}
const byte=x=>clamp(Math.round(x*255),0,255)
// Relief: normal around and along the body, cavity, distance into the moult.
// Marks: healed scars, worn plate rims.
function maps({xyz,height,molt,scar,wear}){
 const relief=new Uint8Array(rows*cols*4),marks=new Uint8Array(rows*cols*4)
 const fine=blur(height,2),broad=blur(height,8)
 for(let r=0,i=0;r<rows;r++)for(let c=0;c<cols;c++,i++){
  const e=(r*cols+(c+1)%cols)*3,w=(r*cols+(c+cols-1)%cols)*3
  const s=(Math.min(r+1,rows-1)*cols+c)*3,n=(Math.max(r-1,0)*cols+c)*3
  const ax=xyz[e]-xyz[w],ay=xyz[e+1]-xyz[w+1],az=xyz[e+2]-xyz[w+2]
  const bx=xyz[s]-xyz[n],by=xyz[s+1]-xyz[n+1],bz=xyz[s+2]-xyz[n+2]
  let x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx
  const l=Math.hypot(x,y,z)||1,q=Math.hypot(xyz[i*3],xyz[i*3+1])||1
  const cx=xyz[i*3]/q,cy=xyz[i*3+1]/q
  relief[i*4]=byte(.5+.5*(y*cx-x*cy)/l)
  relief[i*4+1]=byte(.5+.5*z/l)
  relief[i*4+2]=byte(.5+(height[i]-fine[i])*2.4+(height[i]-broad[i])*1.05)
  relief[i*4+3]=byte(.5+.2*molt[i])
  marks[i*4]=byte(scar[i]);marks[i*4+1]=byte(wear[i])
 }
 return [texture(relief,cols,rows,T.ClampToEdgeWrapping),texture(marks,cols,rows,T.ClampToEdgeWrapping)]
}
// Tiling hide: large cracked cells crossed by finer wrinkles, as on an elephant.
// Mipmaps fade it out with distance, so it cannot shimmer.
function hide(){
 const n=256,height=new Float32Array(n*n),tone=new Float32Array(n*n)
 const tiled=(x,y,f,z)=>{
  const i=Math.floor(x*f),j=Math.floor(y*f)
  let u=x*f-i,v=y*f-j
  u*=u*(3-2*u);v*=v*(3-2*v)
  const at=(a,b)=>hash((i+a)%f,(j+b)%f,z)
  return mix(mix(at(0,0),at(1,0),u),mix(at(0,1),at(1,1),u),v)
 }
 const cells=(x,y,f,z)=>{
  const i=Math.floor(x*f),j=Math.floor(y*f)
  let a=9,b=9
  for(let dj=-1;dj<2;dj++)for(let di=-1;di<2;di++){
   const ci=(i+di+f)%f,cj=(j+dj+f)%f
   const d=Math.hypot(i+di+hash(ci,cj,z)-x*f,(j+dj+hash(ci,cj,z+1)-y*f)*1.25)
   if(d<a){b=a;a=d}else if(d<b)b=d
  }
  return b-a
 }
 const wrap=x=>x-Math.floor(x)
 for(let j=0,k=0;j<n;j++)for(let i=0;i<n;i++,k++){
  const u=i/n,v=j/n
  const x=wrap(u+.05*(tiled(u,v,5,1)-.5)+.02*tiled(u,v,16,2)),y=wrap(v+.05*(tiled(u,v,5,3)-.5)+.02*tiled(u,v,16,4))
  const big=smooth(0,.2,cells(x,y,8,5)),small=smooth(0,.26,cells(x,y,22,7))
  const wrinkle=smooth(0,.35,Math.abs(2*tiled(x,wrap(y*3),12,9)-1))
  const rough=tiled(u,v,64,11)*.6+tiled(u,v,128,12)*.4
  tone[k]=.55*tiled(u,v,6,13)+.45*tiled(u,v,24,14)
  height[k]=.5*big+.27*small*(.4+.6*big)+.13*wrinkle+.1*rough
 }
 const out=new Uint8Array(n*n*4)
 for(let j=0,k=0;j<n;j++)for(let i=0;i<n;i++,k++){
  const at=(a,b)=>height[(j+b+n)%n*n+(i+a+n)%n]
  out[k*4]=byte(.5+.62*(at(1,0)-at(-1,0)))
  out[k*4+1]=byte(.5+.62*(at(0,1)-at(0,-1)))
  out[k*4+2]=byte(height[k]);out[k*4+3]=byte(tone[k])
 }
 return texture(out,n,n)
}

// kind 0 hide, 1 throat, 2 tooth, 3 torn hide, 4 shed skin
function flesh(worm,mobile){
 const shape=sculpt(worm),{xyz,radius,molt}=shape
 const position=[],normal=[],place=[],look=[],index=[]
 let count=0
 function vertex(x,y,z,nx,ny,nz,u,v,kind,weight,tone){
  position.push(x,y,z);normal.push(nx*127,ny*127,nz*127);place.push(u,v);look.push(kind,weight,tone)
  return count++
 }
 // The local axes are mirrored in the world, so front faces wind the other way.
 function face(a,b,c,x,y,z){
  a*=3;b*=3;c*=3
  const ux=position[b]-position[a],uy=position[b+1]-position[a+1],uz=position[b+2]-position[a+2]
  const vx=position[c]-position[a],vy=position[c+1]-position[a+1],vz=position[c+2]-position[a+2]
  const out=(uy*vz-uz*vy)*x+(uz*vx-ux*vz)*y+(ux*vy-uy*vx)*z
  if(out>0)index.push(a/3,c/3,b/3);else index.push(a/3,b/3,c/3)
 }
 const stride=mobile?2:1,ring=cols/stride+1
 function tube(list,put,side){
  const base=count
  for(const r of list)for(let c=0;c<=cols;c+=stride)put(r,c)
  for(let j=0;j<list.length-1;j++)for(let i=0;i<ring-1;i++){
   // By position in the grid, since the lip and plate rims fold over.
   const a=base+j*ring+i,b=a+1,c=a+ring,d=c+1
   if(side>0)index.push(a,c,b,b,c,d);else index.push(a,b,c,b,d,c)
  }
 }
 const span=(from,to,by)=>{const out=[];for(let r=from;r<to;r+=by)out.push(r);return out}
 tube([0,1,...span(2,200,mobile?4:2),...span(200,rows-1,mobile?8:4),rows-1],(r,c)=>{
  const k=(r*cols+c%cols)*3
  vertex(xyz[k],xyz[k+1],xyz[k+2],0,0,0,c/cols,r*step,0,0,0)
 },1)
 // Throat, with gum ridges between the rows of teeth.
 const gullet=(a,s)=>{
  const [swell,shift]=lip(a,s)
  // Fold the lip over into a thick rim before the first teeth.
  const roll=.34*Math.sqrt(smooth(-.12,.5,s))*(1-smooth(.6,2.2,s))
  return [swell-roll,shift,.07*Math.sin(s*7.5+.6*Math.sin(3*a))*smooth(.2,.7,s)*(1-smooth(3,5,s))]
 }
 const inner=(r,c)=>{
  const k=mouthAt+(r*cols+c%cols)*3
  if(!r){const j=c%cols*3;return [xyz[j],xyz[j+1],xyz[j+2]]}
  const x=worm[k]/6500,y=worm[k+1]/6500,z=worm[k+2]/560,l=Math.hypot(x,y)||1
  const [swell,shift,ridge]=gullet(Math.atan2(y,x),z),q=r<80?Math.max(.02,l+swell+ridge)/l:0
  const u=x/l*3,v=y/l*3,rough=1-smooth(.4,2,z)
  const knot=(noise(u*1.7,v*1.7,l*3)-.5)*.3+(noise(u*4.1,v*4.1,l*5)-.5)*.13
  return [x*q,y*q,z+shift+knot*rough]
 }
 const run=new Float32Array(cols+1)
 tube(mobile?[0,2,5,8,12,16,21,26,32,40,52,66,80]:[0,1,2,4,6,8,10,13,16,19,22,26,30,35,40,48,56,68,80],(r,c)=>{
  const o=inner(r,c),b=inner(Math.min(r+2,80),c),a=inner(Math.max(r-2,0),c),e=inner(r,c+2),w=inner(r,(c+cols-2)%cols)
  const ax=e[0]-w[0],ay=e[1]-w[1],az=e[2]-w[2],bx=b[0]-a[0],by=b[1]-a[1],bz=b[2]-a[2]
  let x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx
  const l=-(Math.hypot(x,y,z)||1)
  // Texture by distance over the lip, or it would smear where the lip turns in.
  if(r){const b=inner(Math.max(0,r-(mobile?4:2)),c);run[c]+=Math.hypot(o[0]-b[0],o[1]-b[1],o[2]-b[2])}
  vertex(...o,x/l,y/l,z/l,c/cols,r?run[c]:0,1,Math.max(0,worm[mouthAt+(r*cols+c%cols)*3+2]/560),0)
 },-1)
 // Lamprey hooks: thick, uneven and bent inwards, set in the bare gum.
 function fangs(){
  const n=mobile?48:104
  for(let t=0;t<n;t++){
   const row=t%3,a=(t+.8*rnd())*tau/n,c=Math.round(a/tau*cols)%cols
   if(rnd()<.16)continue
   const o=inner([3,7,11][row],c),l=Math.hypot(o[0],o[1]),ux=o[0]/l,uy=o[1]/l
   const size=(.26+.56*rnd()**2)*(1.15-.12*row),wide=size*(.19+.07*rnd()),snapped=rnd()<.22?.5:1
   const lean=(rnd()-.5)*.35,tone=rnd(),first=count
   // Out of the gum towards the open air, then over towards the throat. Turn
   // each section to face along the curve.
   for(const [f,w] of [[-.35,1.35],[.52*snapped,.78],[snapped,snapped<1?.2:.03]]){
    const x=-size*(.12*f+.5*f*Math.abs(f)),z=-size*(1.05*f-.38*f*f)
    let dx=.12+Math.abs(f),dz=1.05-.76*f
    const l=Math.hypot(dx,dz)
    dx/=l;dz/=l
    for(let i=0;i<5;i++){
     const e=i*tau/5,d=Math.cos(e),h=Math.sin(e),side=d*wide*w+lean*size*f,r=x+h*dz*wide*w
     vertex(o[0]+ux*r-uy*side,o[1]+uy*r+ux*side,o[2]+z-h*dx*wide*w,
      ux*h*dz-uy*d,uy*h*dz+ux*d,-h*dx,tone,.1,2,Math.max(0,f),1)
    }
   }
   for(let j=0;j<2;j++)for(let i=0;i<5;i++){
    const a=first+j*5+i,b=first+j*5+(i+1)%5,c=a+5,d=b+5
    const o=[0,1,2].map(j=>normal[a*3+j]+normal[b*3+j])
    face(a,b,c,...o);face(b,d,c,...o)
   }
  }
 }
 // The bristles are the player's too, thicker, with worn gaps and snapped tips.
 const rnd=dice(9),keep=mobile?.34:.55
 for(let t=0;t<teeth;t++){
  const k=teethAt+t*27,p=[]
  for(let j=0;j<9;j++)p.push([worm[k+j*3]/6500,worm[k+j*3+1]/6500,worm[k+j*3+2]/560])
  const root=[0,1,2].map(j=>(p[0][j]+p[1][j]+p[2][j])/3),a=Math.atan2(root[1],root[0])
  const x=Math.cos(a)*3,y=Math.sin(a)*3
  const gap=smooth(.6,.7,noise(x*.9,y*.9+30,root[2]*.8))
  const roll=rnd(),chance=rnd(),girth=rnd(),cut=rnd(),tone=rnd()
  if(roll>keep||chance<gap*(mobile?.45:.85))continue
  const [swell,shift]=gullet(a,root[2])
  const move=[x/3*swell,y/3*swell,shift+.12]
  const thick=(1.35+girth*1.5)*(mobile?1.25:1),long=.8+.25*cut
  const broken=cut<.16?.45:1
  const first=count,rings=[]
  for(let j=0;j<3;j++){
   const mid=[0,1,2].map(i=>(p[j*3][i]+p[j*3+1][i]+p[j*3+2][i])/3)
   const at=mid.map((v,i)=>root[i]+(v-root[i])*long*(j===2?broken:1)+move[i])
   if(j===2){
    // Droop and tangle the ends.
    at[0]+=(rnd()-.5)*.16;at[1]+=(rnd()-.5)*.16-.05
   }
   rings.push(at)
   const ends=j===2?1:3
   for(let i=0;i<ends;i++){
    const d=ends===1?[0,0,0]:[0,1,2].map(n=>p[j*3+i][n]-mid[n]),w=Math.hypot(...d)||1
    // Shift the root into the gum so the wide end is hidden.
    const sink=j?0:.12
    vertex(at[0]+d[0]*thick+x/3*sink,at[1]+d[1]*thick+y/3*sink,at[2]+d[2]*thick,
     ends===1?-x/3:d[0]/w,ends===1?-y/3:d[1]/w,ends===1?-.3:d[2]/w,tone,root[2],2,j===2?broken:j/2,0)
   }
  }
  for(let i=0;i<3;i++){
   const n=(i+1)%3,v=first
   const o=[0,1,2].map(j=>(position[(v+i)*3+j]+position[(v+n)*3+j])/2-(position[v*3+j]+position[(v+1)*3+j]+position[(v+2)*3+j])/3)
   face(v+i,v+n,v+3+i,...o);face(v+n,v+3+n,v+3+i,...o);face(v+3+i,v+3+n,v+6,...o)
  }
 }
 fangs()
 // Torn flaps curl off the ragged edge of the old hide over the raw skin.
 const edge=[]
 for(let r=50;r<205;r++)for(let c=0;c<cols;c++){
  const i=r*cols+c
  if(molt[i]<0&&molt[i]>-.55)edge.push(i)
 }
 const total=mobile?56:104,long=mobile?2:4,broad=mobile?3:4
 for(let t=0;t<total&&edge.length;t++){
  const i=edge[Math.floor(rnd()*edge.length)],r=Math.floor(i/cols),c=i%cols
  // Uphill in the moult field points out over the bare skin.
  let gx=molt[r*cols+(c+2)%cols]-molt[r*cols+(c+cols-2)%cols],gy=molt[(r+2)*cols+c]-molt[(r-2)*cols+c]
  const g=Math.hypot(gx,gy)||1
  gx/=g;gy/=g
  const pale=rnd()<.34,length=(.35+.8*rnd()**1.7)*(pale?1.25:1),wide=(.35+.75*rnd())*(pale?.7:1)
  // Dead skin rolls back on itself. Each edge tears to its own ragged points.
  const curl=1.1+rnd()*2.1,skew=(rnd()-.5)*.8
  const reach=Array.from({length:broad+1},()=>.55+.45*rnd())
  const jag=Array.from({length:(long+1)*(broad+1)},()=>rnd()-.5)
  const base=radius[i],a0=c*tau/cols,s0=r*step
  const surface=(a,s)=>{
   const x=((a/tau*cols)%cols+cols)%cols,y=clamp(s/step,0,rows-2),i=Math.floor(x),j=Math.floor(y)
   const row=j=>mix(radius[j*cols+i],radius[j*cols+(i+1)%cols],x-i)
   return mix(row(j),row(j+1),y-j)
  }
  const at=(u,v)=>{
   const f=v/long*reach[u],e=f*curl
   const w=((u/broad-.5)*(1-.35*f)+skew*f*f+jag[v*(broad+1)+u]*.3*f)*wide
   const along=(Math.sin(e)/curl-.14)*length,lift=(1-Math.cos(e))/curl*length*.62+.05*Math.sin(u*2.4+t)*f
   const a=a0+(gx*along-gy*w)/base,s=s0+gy*along+gx*w
   const q=mix(surface(a,s),base,.5*smooth(.3,1,f))+lift-.05*(1-smooth(0,.4,f))
   return [Math.cos(a)*q,Math.sin(a)*q,s,a,f]
  }
  for(const side of [1,-1]){
   const from=count
   for(let v=0;v<=long;v++)for(let u=0;u<=broad;u++){
    const o=at(u,v),b=at(u,Math.min(v+1,long)),a=at(u,Math.max(v-1,0)),e=at(Math.min(u+1,broad),v),w=at(Math.max(u-1,0),v)
    const ax=e[0]-w[0],ay=e[1]-w[1],az=e[2]-w[2],bx=b[0]-a[0],by=b[1]-a[1],bz=b[2]-a[2]
    let x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx
    const l=(Math.hypot(x,y,z)||1)*side
    vertex(o[0],o[1],o[2],x/l,y/l,z/l,(o[3]/tau+1)%1,o[2],pale?4:3,o[4],side)
   }
   for(let v=0;v<long;v++)for(let u=0;u<broad;u++){
    const a=from+v*(broad+1)+u,b=a+1,c=a+broad+1,d=c+1
    const o=[0,1,2].map(j=>(normal[a*3+j]+normal[b*3+j]+normal[c*3+j]+normal[d*3+j]))
    face(a,b,c,...o);face(b,d,c,...o)
   }
  }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(position,3))
 g.setAttribute('normal',new T.BufferAttribute(Int8Array.from(normal),3,true))
 g.setAttribute('place',new T.Float32BufferAttribute(place,2))
 g.setAttribute('look',new T.Float32BufferAttribute(look,3))
 g.setIndex(index)
 return [g,...maps(shape)]
}

// A grid that catches the cast shadow, then a collar of thrown-up sand along
// both flanks. Both are draped over the dunes in the vertex shader.
function sandGeometry(mobile){
 const position=[],index=[]
 function patch(w,h,put){
  const base=position.length/3
  for(let j=0;j<=h;j++)for(let i=0;i<=w;i++)position.push(...put(i/w,j/h))
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   const a=base+j*(w+1)+i,b=a+w+1
   index.push(a,b,a+1,a+1,b,b+1)
  }
 }
 const n=mobile?30:46
 patch(n,n,(u,v)=>[u,v,0])
 for(const side of [-1,1])patch(mobile?5:7,mobile?52:84,(u,v)=>[u,v,side])
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(position,3))
 g.setIndex(index)
 return g
}
function dustGeometry(mobile){
 const g=new T.InstancedBufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
 g.setIndex([0,1,2,0,2,3])
 g.instanceCount=mobile?26:64
 return g
}

const samples=80
const project='gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);'
const spine=`
uniform sampler2D path;
uniform vec4 state,band; // last ring, hit, time, alpha
vec3 ringAt(float s,int row){
 float u=clamp(s,0.,state.x)*2.;
 int i=int(min(u,${samples-2}.));
 return mix(texelFetch(path,ivec2(i,row),0).xyz,texelFetch(path,ivec2(i+1,row),0).xyz,u-float(i));
}
float girth(float s){
 float t=1.-clamp((state.x-s)/7.,0.,1.);
 return mix(3.05,2.4,smoothstep(26.,39.,s))*sqrt(1.-t*t);
}
float sandAt(vec2 xz){
 float y=texture2D(field,(xz+origin+.25)/256.).r,far=smoothstep(78.,179.,length(xz));
 if(far>0.)y+=far*(4.+7.*noise((xz+origin)*.017)+3.*noise((xz+origin)*.042));
 return y;
}
`
// Three rents down each flank open one after another as hit rises. Returns the
// height of the surface and how far inside a rent it is.
const rents=`
vec2 rent(float theta,float s){
 float up=3.*asin(clamp(sin(theta),-1.,1.)),side=sign(cos(theta));
 float jag=0.24*(noise(vec2(up*2.1+side*9.,s*2.1))-.5)+.13*(noise(vec2(up*6.3,s*6.3+side*5.))-.5);
 vec2 r=vec2(0.);
 for(int k=0;k<3;k++){
  float f=float(k);
  float open=smoothstep(.24*f,.46+.24*f,state.y);
  vec2 d=vec2(s-mix(band.x,band.y,.24+.25*f)-.4*side,up-.7+.35*f);
  float l=2.75-.55*f*(1.+.4*side);
  float lean=.55+.33*f,cl=cos(lean),sl=sin(lean);
  float u=(d.x*cl+d.y*sl)/l;
  float w=abs(d.y*cl-d.x*sl+.1*l*sin(u*2.9+f*2.)+jag);
  float wide=(.02+(.72-.13*f)*open)*pow(max(0.,1.-u*u),.75);
  float inside=clamp(1.-w/max(wide,.01),0.,1.)*step(abs(u),1.);
  float rim=(1.-smoothstep(.9,1.15,abs(u)))*exp(-pow((w-wide-.06)/.24,2.));
  r.x+=open*(.17*rim-.72*smoothstep(0.,.8,inside));
  r.y=max(r.y,inside*smoothstep(0.,.12,open));
 }
 return r;
}
`
function beast(kit){
 return [`
 ${kit.common}${spine}${rents}
 attribute vec2 place;
 attribute vec3 look;
 varying vec2 at;
 varying vec3 along,mark;
 varying float above,shade0;
 float fit(float z){
  return z<9.?z*band.x/9.:z<21.?band.x+(z-9.)*(band.y-band.x)/12.:band.y+(z-21.)*(40.-band.y)/19.;
 }
 void main(){
  at=place;mark=look;
  float z=fit(position.z),s=max(z,0.),time=state.z;
  vec3 c=ringAt(s,0),x=normalize(ringAt(s,1)),y=ringAt(s,2);
  y=normalize(y-x*dot(x,y));
  vec3 f=cross(x,y),bend=ringAt(s,3);
  vec2 q=position.xy;
  float r=length(q),head=1.-smoothstep(0.,5.,s);
  // Muscle rolls back along the body, and the mouth works.
  float swell=.028*sin(s*1.05-time*2.3)*(1.-head)+head*.03*sin(time*1.7+3.*sin(atan(q.y,q.x)));
  if(look.x<.5&&state.y>0.&&s>band.x-2.&&s<band.y+2.)r+=rent(place.x*6.2831853,s).x;
  if(look.x>2.5)r+=look.y*state.y*.35;
  float t=1.-clamp((state.x-s)/7.,0.,1.);
  q*=r/max(length(q),.001)*(1.+swell)*sqrt(1.-t*t);
  vec3 o=x*q.x+y*q.y;
  // On a tight bend, squeeze the inside of the ring short of the centre of
  // curvature. Rings bunch up like real folds and cannot cross.
  float k=dot(o,bend);
  if(k>.55)o+=bend/dot(bend,bend)*(.55+.37*(1.-exp((.55-k)/.37))-k);
  p=c+o-f*min(z,0.);
  along=f;
  v=look.x<.5?o/max(length(o),.001):x*normal.x+y*normal.y-f*normal.z;
  if(look.x>2.5){
   float w=look.y*look.y;
   p.y-=w*.3*(1.5-v.y);
   p+=w*(.05*sin(time*7.+position.z*5.+position.x*3.)*(x+y)+f*-.22);
  }
  if(look.x>1.5&&look.x<2.5)p+=look.y*look.y*.03*sin(time*3.+position.x*4.)*y;
  above=p.y-sandAt(p.xz);
  shade0=mix(texture2D(field,(p.xz+origin+.25)/256.).a,1.,smoothstep(.5,6.5,above));
  ${project}
 }`,`
 ${kit.common}${kit.shade}${spine}${rents}
 uniform sampler2D relief,marks,grain;
 varying vec2 at;
 varying vec3 along,mark;
 varying float above,shade0;
 vec3 old0(float tone,float crack){return mix(vec3(.05,.034,.026),vec3(.17,.118,.085),tone)*mix(.35,1.2,crack);}
 void main(){
  vec3 eye=normalize(cameraPosition-p),face=normalize(v),axis=normalize(along);
  vec3 across=normalize(cross(axis,face));
  float s=at.y,theta=at.x*6.2831853;
  vec2 uv=vec2(at.x,(s/.12+.5)/${rows}.);
  vec4 map=texture2D(relief,uv),sign0=texture2D(marks,uv);
  vec4 big=texture2D(grain,vec2(at.x*6.,s/3.1)),fine=texture2D(grain,vec2(at.x*30.+.37,s/.66));
  vec2 crinkle=(big.xy-.5)*1.5+(fine.xy-.5)*.95,supple=(big.xy-.5)*.55+(fine.xy-.5)*1.05;
  float crack=big.z*.62+fine.z*.38,tone=big.w*.6+fine.w*.4;
  float patchy=noise(vec2(theta*3.,s)*.55+3.)*.6+noise(vec2(theta*3.,s)*1.7)*.4;
  bool hide=mark.x<.5;
  vec3 n=face,c;
  float cavity=1.,gloss=.1,raw=0.,wet=0.,deepest=0.;
  if(hide||mark.x>2.5){
   float bare=(map.w-.5)*5.;
   raw=smoothstep(-.1,.12,bare+(big.z-.6)*.75+(fine.z-.6)*.4);
   vec2 g=vec2(0.);
   float wound=0.;
   if(hide){
    g=map.xy*2.-1.;
    if(state.y>0.&&s>7.&&s<23.){
     float e=.05;
     float z=s<9.?s*band.x/9.:s<21.?band.x+(s-9.)*(band.y-band.x)/12.:band.y+(s-21.)*(40.-band.y)/19.;
     vec2 h=rent(theta,z);
     wound=deepest=h.y;
     g+=clamp(vec2(rent(theta+e/3.,z).x-h.x,rent(theta,z+e).x-h.x)/-e,-1.1,1.1)*.75;
    }
    cavity=smoothstep(.06,.62,map.z);cavity=mix(cavity,.5+.5*cavity,raw);
   }
   n=normalize(face*sqrt(max(.12,1.-dot(g,g)))+across*(g.x-mix(crinkle.x,supple.x,raw))-axis*(g.y-mix(crinkle.y,supple.y,raw)));
   // Near-black umber, greyer where the plates rub and over healed scars.
   vec3 old=mix(vec3(.041,.028,.021),vec3(.150,.104,.074),smoothstep(.2,.8,.55*tone+.45*patchy));
   old=mix(old,vec3(.30,.235,.18),sign0.y*smoothstep(.35,.9,tone+.3*crack)*.62);
   old=mix(old,vec3(.335,.262,.222)*(.72+.5*tone),sign0.x*.8);
   old*=mix(.38,1.12,crack);
   // The lifted rim of the old hide dries out and frays.
   old=mix(old,vec3(.36,.27,.19),.5*smoothstep(-.75,-.1,bare)*(1.-raw)*smoothstep(.3,.7,tone));
   // Raw skin, still papered over in places by a waxy half-shed layer.
   float streak=noise(vec2(theta*3.*1.9,s*.55+patchy))*.6+noise(vec2(theta*3.*5.,s*1.3))*.4;
   vec3 skin=mix(vec3(.70,.555,.455),vec3(.60,.35,.275),smoothstep(.4,.8,streak));
   float creases=mix(crack,fine.z,.75);
   skin=mix(skin,vec3(.34,.17,.125),.6*(1.-smoothstep(.12,.6,creases)));
   float film=patchy*.75+.25*streak+.3*(big.z-.6)+.12*(fine.z-.6)-.52;
   skin=mix(skin,vec3(.82,.745,.64)*(.7+.34*creases),.85*smoothstep(-.012,.03,film));
   skin*=1.-.5*exp(-pow((film+.03)/.026,2.));
   skin*=.72+.5*tone;
   // The haze flattens it, so hold it a little brighter far away.
   skin*=.86+.36*smoothstep(18.,46.,length(cameraPosition-p));
   if(hide)skin*=mix(.5,1.,smoothstep(0.,.7,bare)); // under the torn edge
   if(mark.x>3.5){old=vec3(.60,.485,.355)*(.45+.65*crack);raw=0.;}
   else if(mark.x>2.5){
    raw=0.;
    old=mark.z<0.?vec3(.34,.235,.17)*(.45+.65*crack):mix(old,vec3(.24,.18,.13),mark.y*.6);
   }
   c=mix(old,skin,raw);
   gloss=mix(.1,.2,raw);
   if(wound>0.){
    // Wet muscle, strung across the opening and darker with depth.
    float strand=noise(vec2(theta*3.*1.4+s*1.2,(s-theta*2.)*7.));
    vec3 meat=mix(vec3(.215,.052,.036),vec3(.41,.165,.115),smoothstep(.4,.85,strand)*(.4+.8*crack));
    meat=mix(meat,vec3(.035,.008,.008),smoothstep(.12,.6,wound)*(1.-.45*smoothstep(.6,.85,strand)));
    float lipped=smoothstep(0.,.09,wound+.1*(crack-.6));
    c=mix(c,meat,lipped);wet=lipped;cavity=mix(cavity,1.-.65*wound,lipped);raw*=1.-lipped;
   }
   if(state.y>0.&&hide&&s>8.5&&s<21.5){
    // It bleeds down the flank from each rent.
    float column=noise(vec2(s*3.6,cos(theta)*2.)),up=3.*asin(sin(theta));
    float run=smoothstep(.56,.74,column)*smoothstep(-3.4*state.y-1.,.6,up)*(1.-smoothstep(.3,1.3,up));
    run*=state.y*(1.-wet);
    c=mix(c,vec3(.115,.022,.017),run*.85);wet=max(wet,run*.8);
   }
  }else if(mark.x<1.5){
   n=normalize(face+across*crinkle.x*.8-axis*crinkle.y*.8);
   float deep=mark.y,ridge=.5+.5*sin(deep*7.5);
   c=mix(vec3(.075,.035,.028),vec3(.27,.135,.10),crack*(.35+.65*ridge));
   c=mix(old0(tone,crack),c,smoothstep(.25,.85,s+.5*(patchy-.5)));
   c*=exp(-max(0.,deep-.3)*.85);
   gloss=.3;
  }else{
   // Stained at the gum and worn pale at the tip.
   float grime=noise(vec2(at.x*61.,mark.y*5.));
   c=mix(vec3(.15,.085,.05),mix(vec3(.60,.445,.275),vec3(.80,.665,.47),at.x),smoothstep(.0,.8,mark.y+.35*grime-.15));
   c*=(.5+.65*grime)*exp(-s*.62);
   // Fangs are stained in rings and split along their length.
   if(mark.z>.5)c*=(.42+.5*mark.y)*(.72+.4*noise(vec2(mark.y*17.+at.x*50.,1.)));
   gloss=.24;
  }
  if(dot(n,eye)<0.)n=normalize(n-1.05*dot(n,eye)*eye);
  float facing=dot(n,sun);
  float light=facing>0.?facing*shade0*visibility(n):0.;
  float ambient=.46+.18*n.y;
  // Skin is thin over the raw band and glows a little past the terminator.
  vec3 lit=vec3(ambient+.98*light+.09*max(0.,dot(n,vec3(.73,.45,.5))));
  lit+=raw*vec3(.17,.085,.05)*smoothstep(-.45,.35,facing)*shade0;
  c*=lit*mix(.3,1.,cavity);
  vec3 half0=normalize(eye+sun);
  float glint=max(0.,dot(n,half0));
  c+=vec3(1.,.83,.6)*light*(gloss*pow(glint,14.)+wet*.3*(1.-.8*smoothstep(.05,.4,deepest))*pow(glint,48.));
  c+=wet*.05*sky(reflect(-eye,n))*pow(1.-max(0.,dot(n,eye)),2.);
  c+=vec3(.38,.27,.16)*pow(1.-max(0.,dot(n,eye)),3.)*(.08+.6*light)*(1.-wet)*cavity;
  // Sand rests on anything level and packs into the folds above the ground line.
  if(hide||mark.x>2.5){
   float rest=smoothstep(.42,.93,n.y+.25*(1.-cavity)-.2*crack)*smoothstep(.25,.62,patchy+.25*fine.w);
   float splash=(1.-smoothstep(.1,2.3,above+1.3*(patchy-.5)))*smoothstep(.25,.7,tone+.2);
   float sand=max(rest*mix(.62,.3,raw),splash*.72)*(1.-wet);
   c=mix(c,vec3(.78,.638,.448)*(.36+.86*light),sand);
  }
  c*=.52+.48*smoothstep(-.5,1.9,above);
  gl_FragColor=vec4(haze(c),state.w);
 }`]
}
// How much of the sun the body blocks from a point on the sand.
const cast=stride=>`
float blocked(vec3 q,float margin){
 float dark=0.;
 for(int i=0;i<${samples};i+=${stride}){
  float s=float(i)*.5;
  if(s>state.x)break;
  vec3 d=texelFetch(path,ivec2(i,0),0).xyz-q;
  float t=dot(d,sun),r=girth(s)+margin;
  if(t<=0.||r<.1+margin)continue;
  float soft=.12+t*.022;
  dark=max(dark,1.-smoothstep(r-soft,r+soft,length(d-t*sun)));
 }
 return dark;
}
`
function sandShader(kit){
 const block=cast(kit.mobile?4:2)
 return [`
 ${kit.common}${spine}${block}
 uniform vec4 box; // extent across and along the light
 varying vec4 info; // collar, edge, cast shadow, bias
 // Where each ring cuts the ground, fanned outwards, so the collar also closes
 // around the back where the body dives in.
 vec3 collar(float s,float t,float side,out float pile){
  float ahead=min(s,0.);
  vec3 c=ringAt(s,0),x=normalize(ringAt(s,1)),y=normalize(ringAt(s,2)),f=cross(x,y);
  c-=f*ahead;
  float r=max(girth(max(s,0.)),.3),h=c.y-sandAt(c.xz),up=max(y.y,.2);
  h=c.y-sandAt(c.xz-y.xz*clamp(h/up,-r,r));
  float k=h/(up*r),e=clamp(k,-1.,1.),w=sqrt(max(0.,1.-e*e-ahead*ahead/(r*r)));
  vec2 lean=x.xz*side*(w+.04)-y.xz*e;
  vec2 xz=c.xz+x.xz*side*w*r-y.xz*e*r+normalize(lean+vec2(1e-4,0.))*(t*3.9-.75);
  pile=smoothstep(-1.9,-1.05,k)*(1.-smoothstep(.72,1.04,k))*smoothstep(-.6*r,0.,s);
  float lump=noise((xz+origin)*.9)*.6+noise((xz+origin)*2.3)*.4;
  float d=t*3.9-.85,profile=d<0.?1.:exp(-d*d*.8),tall=pile*(.12+.95*lump);
  vec4 g=texture2D(field,(xz+origin+.25)/256.);
  v=normalize(vec3(g.g,1.,g.b)+vec3(lean.x,0.,lean.y)/max(length(lean),.01)*1.6*max(d,0.)*profile*tall);
  return vec3(xz.x,sandAt(xz)+profile*tall-.05,xz.y);
 }
 void main(){
  if(position.z==0.){
   vec2 a=normalize(-sun.xz),b=vec2(-a.y,a.x);
   vec2 q=b*mix(box.x,box.y,position.x)+a*mix(box.z,box.w,position.y);
   p=vec3(q.x,sandAt(q),q.y);
   info=vec4(0.);
   vec4 g=texture2D(field,(q+origin+.25)/256.);
   v=normalize(vec3(g.g,1.,g.b));
  }else{
   float s=mix(-3.4,state.x,position.y),t=position.x,pile;
   p=collar(s,t,position.z,pile);
   info=vec4(1.,smoothstep(0.,.17,t)*smoothstep(1.,.45,t)*smoothstep(.0,.3,pile),0.,0.);
  }
  // Rough outline of the shadow. Only fragments within it look closer.
  info.z=blocked(p,1.6);
  ${project}
 }`,`
 ${kit.common}${kit.shade}${spine}${block}
 varying vec4 info;
 uniform mat4 projectionMatrix;
 void main(){
  vec3 spot=p;
  if(info.x<.5){
   if(info.z<=0.)discard;
   // The patch cuts corners over a crest. Follow the line of sight down to the
   // real sand, and stop if another dune is in the way.
   vec3 eye=normalize(cameraPosition-p);
   float gap=3.,last=0.;
   for(int i=0;i<9;i++){
    vec3 h=p+eye*gap;
    float over=h.y-sandAt(h.xz);
    if(over<=0.){
     if(i==0)discard;
     spot=h+eye*.5*over/(over-last);break;
    }
    last=over;gap-=.5;
   }
   spot.y=sandAt(spot.xz);
  }
  vec2 q=spot.xz+origin;
  float mask=texture2D(field,(q+.25)/256.).a;
  float dark=info.z>0.?blocked(spot+vec3(0.,.1,0.),0.):0.;
  float patchiness=noise(q*.104)*.68+noise(q*.042)*.32;
  vec3 base=mix(vec3(.208,.164,.143),vec3(.276,.221,.183),patchiness);
  // The dune mesh is coarser than the height field, more so far away. Win ties
  // against it without rising through the body.
  vec3 away=cameraPosition-spot;
  float lift=clamp(.2+dot(away,away)*.0004,.2,1.)*(info.x<.5?1.:.6);
  vec4 clip=projectionMatrix*viewMatrix*vec4(spot+lift*normalize(away),1.);
  gl_FragDepth=clip.z/clip.w*.5+.5;
  float a,lump=noise(q*3.1)*.5+noise(q*8.3)*.32+noise(q*21.)*.18;
  if(info.x<.5){
   // Opaque at the core, since two folds of the patch can land on one spot.
   a=dark*mask;
  }else{
   // Fresh sand slumps in clods. Tilt the light by a few sizes of them.
   vec3 n=v;
   float near0=1.-smoothstep(14.,48.,length(cameraPosition-p));
   for(float f=2.3;f<20.;f*=2.7){
    float h=noise(q*f);
    n.xz+=vec2(h-noise(q*f+vec2(.25,0.)),h-noise(q*f+vec2(0.,.25)))*.6*(f<3.?1.:near0);
   }
   n=normalize(n);
   float light=max(0.,dot(n,sun));
   base+=vec3(.84,.666,.436)*pow(light,.59)*mask*(1.-dark)*visibility(n)*(.86+.2*lump);
   base*=.88+.2*lump;
   a=smoothstep(.12,.62,info.y*(.55+.9*lump));
  }
  if(a<.004)discard;
  gl_FragColor=vec4(haze(base),a*state.w);
 }`]
}
function dustShader(kit){
 return [`
 ${kit.common}${spine}
 varying vec4 puff; // corner, seed, strength
 varying float above;
 void main(){
  float id=float(gl_InstanceID),seed=hash(vec2(id,3.7)),turn0=hash(vec2(id,9.1)),time=state.z;
  float life=fract(time*(.42+.3*seed)+turn0),cycle=floor(time*(.42+.3*seed)+turn0);
  float s=hash(vec2(id,cycle))*state.x;
  float side=hash(vec2(cycle+3.,id))<.5?-1.:1.;
  vec3 c=ringAt(s,0),f=cross(ringAt(s,1),ringAt(s,2));
  float r=girth(s),h=c.y-sandAt(c.xz);
  // Only where the hide breaks the surface, thickest where it enters steeply.
  float touch=smoothstep(-r-.6,-r+.5,h)*(1.-smoothstep(r-.4,r+.7,h));
  float steep=.45+.55*smoothstep(.08,.45,abs(f.y));
  float w=sqrt(max(0.,r*r-h*h));
  vec2 d=normalize(f.xz+vec2(.0001,0.));
  // The body moves on and leaves the cloud behind.
  c.xz+=vec2(d.y,-d.x)*side*(w+.2+life*(1.4+1.6*seed))-d*life*5.;
  float size=.7+life*(1.8+2.2*seed);
  p=vec3(c.x,sandAt(c.xz)+.2+life*(1.1+1.5*turn0),c.z);
  vec3 eye=normalize(cameraPosition-p),x=normalize(cross(vec3(0,1,0),eye)),y=cross(eye,x);
  p+=(x*position.x+y*position.y*.8)*size;
  above=p.y-sandAt(p.xz);
  puff=vec4(position.xy,id+cycle*.37,touch*steep*smoothstep(0.,.12,life)*pow(1.-life,1.4)*state.w);
  ${project}
  if(puff.w<.01)gl_Position=vec4(2.,2.,2.,1.);
 }`,`
 ${kit.common}
 varying vec4 puff;
 varying float above;
 void main(){
  float r=length(puff.xy);
  vec2 q=puff.xy*1.7+puff.z*7.3;
  float wisp=noise(q)*.55+noise(q*2.3)*.3+noise(q*5.1)*.15;
  float a=(1.-smoothstep(.25,1.,r+.55*(wisp-.5)))*smoothstep(.2,.75,wisp)*puff.w*.62*smoothstep(-.1,.9,above);
  if(a<.004)discard;
  float light=.5+.5*dot(normalize(vec3(puff.xy,.6)),normalize((viewMatrix*vec4(uSun,0.)).xyz));
  gl_FragColor=vec4(haze(mix(vec3(.49,.36,.26),vec3(.94,.77,.55),light*(.6+.5*wisp))),a);
 }`]
}

export function createRival(kit){
 const object=new T.Group()
 const data=new Float32Array(samples*4*4)
 const path=new T.DataTexture(data,samples,4,T.RGBAFormat,T.FloatType)
 path.needsUpdate=true
 const extra={
  path:{value:path},state:{value:new T.Vector4(39,0,0,1)},band:{value:new T.Vector4(9,21,0,0)},
  box:{value:new T.Vector4()},relief:{value:null},marks:{value:null},grain:{value:null},uSun:kit.uniforms.sun
 }
 const uniforms={...kit.uniforms,...extra}
 function add([vertexShader,fragmentShader],side,transparent,order){
  const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,side,transparent,depthWrite:!transparent})
  material.forceSinglePass=true
  const mesh=new T.Mesh(new T.BufferGeometry(),material)
  mesh.frustumCulled=false;mesh.renderOrder=order
  object.add(mesh)
  return mesh
 }
 const [dustVertex,dustFragment]=dustShader(kit)
 const body=add(beast(kit),T.FrontSide,false,0)
 const sand=add(sandShader(kit),T.DoubleSide,true,1)
 const dust=add([dustVertex,'uniform vec3 uSun;'+dustFragment],T.DoubleSide,true,3)
 let ready=false,gone=false
 // Sculpting takes a moment. Call prepare() while loading; otherwise the first
 // update does it.
 function prepare(){
  if(ready||gone)return
  ready=true
  for(const mesh of object.children)mesh.geometry.dispose()
  const [g,relief,marks]=flesh(kit.worm(),kit.mobile)
  body.geometry=g;sand.geometry=sandGeometry(kit.mobile);dust.geometry=dustGeometry(kit.mobile)
  extra.relief.value=relief;extra.marks.value=marks;extra.grain.value=hide()
 }
 const point=new T.Vector3(),before=new T.Vector3(),after=new T.Vector3()
 const f=new T.Vector3(),x=new T.Vector3(),y=new T.Vector3(),flat=new T.Vector3(),last=new T.Vector3()
 // Catmull-Rom through the rings.
 function along(spine,n,s,out){
  s=clamp(s,0,n-1)
  const i=Math.min(n-2,Math.floor(s)),t=s-i
  const at=(k,j)=>k<0?2*spine[j]-spine[4+j]:k>=n?2*spine[(n-1)*4+j]-spine[(n-2)*4+j]:spine[k*4+j]
  const axis=j=>{
   const a=at(i-1,j),b=at(i,j),c=at(i+1,j),d=at(i+2,j)
   return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))
  }
  return out.set(axis(0),axis(1),axis(2))
 }
 function trace(spine,n){
  const light=kit.uniforms.sun.value,flatSun=Math.hypot(light.x,light.z)
  const ax=-light.x/flatSun,az=-light.z/flatSun
  let low=Infinity,high=-Infinity,x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity
  last.set(0,0,0)
  for(let i=0;i<samples;i++){
   const s=Math.min(i/2,n-1),k=i*4
   along(spine,n,s,point)
   along(spine,n,Math.max(0,s-.5),before);along(spine,n,Math.min(n-1,s+.5),after)
   f.subVectors(before,after)
   if(f.lengthSq()<1e-6)f.set(0,0,1)
   f.normalize()
   // Level across the ring, unless it points straight up or down. Carry the
   // previous ring's side through there so the body never spins.
   flat.set(f.z,0,-f.x)
   const level=flat.length()
   if(level>1e-4)flat.multiplyScalar(1/level)
   if(i){
    last.addScaledVector(f,-last.dot(f)).normalize()
    if(flat.dot(last)<0)flat.negate()
    flat.lerp(last,1-smooth(.12,.4,level))
   }else if(level<=1e-4)flat.set(1,0,0)
   flat.addScaledVector(f,-flat.dot(f)).normalize()
   last.copy(flat)
   const u=Math.min(n-2,Math.floor(s)),a=mix(spine[u*4+3],spine[u*4+7],s-u)
   y.crossVectors(f,flat)
   x.copy(flat).multiplyScalar(Math.cos(a)).addScaledVector(y,-Math.sin(a))
   y.crossVectors(f,x)
   data.set([point.x,point.y,point.z,0],k)
   data.set([x.x,x.y,x.z,0],samples*4+k)
   data.set([y.x,y.y,y.z,0],samples*8+k)
   // Points from the ring to the centre of curvature, one over the radius long.
   if(s>=1&&s<=n-2){
    along(spine,n,s-1,before);along(spine,n,s+1,after)
    const l=(before.distanceTo(after)/2)**2||1
    data.set([(before.x+after.x-2*point.x)/l,(before.y+after.y-2*point.y)/l,(before.z+after.z-2*point.z)/l,0],samples*12+k)
   }else data.fill(0,samples*12+k,samples*12+k+4)
   low=Math.min(low,point.y);high=Math.max(high,point.y)
   const across=-point.x*az+point.z*ax,down=point.x*ax+point.z*az
   x0=Math.min(x0,across);x1=Math.max(x1,across);z0=Math.min(z0,down);z1=Math.max(z1,down)
  }
  const reach=clamp((high-low+3)*flatSun/light.y,8,32)
  extra.box.value.set(x0-3.4,x1+3.4,z0-3.4,z1+reach)
  path.needsUpdate=true
 }
 return {object,prepare,update({spine,time,alpha,bandFrom=9,bandTo=21,hit=0}){
  prepare()
  const n=Math.min(40,Math.floor(spine.length/4))
  object.visible=n>1&&alpha>0
  if(object.visible){
   trace(spine,n)
   extra.state.value.set(n-1,clamp(hit),time,clamp(alpha))
   extra.band.value.set(bandFrom,bandTo,0,0)
   body.material.transparent=alpha<1
  }
  object.updateMatrixWorld(true)
 },dispose(){
  // Only what this rival built. The decoded worm belongs to the caller.
  gone=true
  object.removeFromParent()
  for(const mesh of object.children){mesh.geometry.dispose();mesh.material.dispose()}
  for(const name of ['path','relief','marks','grain'])extra[name].value?.dispose()
  object.clear()
 }}
}
