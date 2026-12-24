import * as T from 'three'
// One wrapped elevation field shared by the mesh, camera, worm and spray.
export const tileSize=256
const N=512, stride=tileSize/N
const data=new Uint16Array(N*N*4)
const heights=new Float32Array(N*N)
const index=(x,z)=>(z&(N-1))*N+(x&(N-1))
// Sines of whole steps around the tile. Most waves only need these.
const wave=Float64Array.from({length:N},(_,k)=>Math.sin(k*2*Math.PI/N))
const sin=k=>wave[k&(N-1)],cos=k=>wave[k+N/4&(N-1)]
// Skew each cross section into a broad windward ramp and a short slip face.
const crest=a=>1-Math.sqrt(.00025+.5-.5*Math.cos(a+.68*(1-Math.cos(a))))
function dune(i,j){
 const x=i*2*Math.PI/N,z=j*2*Math.PI/N
 const a=4*x+.95*Math.sin(2*z+.74*sin(2*i))+.42*cos(4*j+2*i)+.13*sin(8*j+5*i)
 const b=7*x+3*z+1.18*sin(4*i-j)
 const crossing=3*z-x+.57*sin(3*i+j)
 const chain=crest(a)*(7.6+1.7*sin(j+2*i))
 const arms=crest(crossing)*4.6-1.85+1.6*cos(i-j)
 const street=.58+.42*sin(2*i-j)
 return Math.max(chain,arms*street)+1.44*crest(b)+.86*sin(2*i-2*j)
   +.42*sin(8*i+5*j)+.13*sin(17*i-9*j)-3
}
const mask=N-1
const flat=.615*stride,diagonal=.615*stride*Math.SQRT2
function relax(flux,k,n,limit){
 const d=heights[k]-heights[n],excess=Math.abs(d)-limit
 if(excess>0){
  const mass=Math.sign(d)*excess*.16
  flux[k]-=mass;flux[n]+=mass
 }
}
// Lowest and highest sand, for culling.
export const relief=[Infinity,-Infinity]
let baked=false
// Runs on first use, so the page can start compiling shaders beforehand.
export function bake(){
 if(baked)return
 baked=true
 for(let j=0;j<N;j++)for(let i=0;i<N;i++)heights[index(i,j)]=dune(i,j)
 // Relax oversteep cells before baking the light and collision field. Transfer
 // sediment downhill on all eight axes, including over the wrapping seam.
 const flux=new Float32Array(N*N)
 for(let pass=0;pass<36;pass++){
  flux.fill(0)
  for(let j=0;j<N;j++){
   const row=j*N,above=(j-1&mask)*N,below=(j+1&mask)*N
   for(let i=0;i<N;i++){
    const k=row+i,right=i+1&mask
    relax(flux,k,below+i,flat)
    relax(flux,k,above+right,diagonal)
    relax(flux,k,row+right,flat)
    relax(flux,k,below+right,diagonal)
   }
  }
  for(let k=0;k<N*N;k++)heights[k]+=flux[k]
 }
 for(const y of heights){
  if(y<relief[0])relief[0]=y
  if(y>relief[1])relief[1]=y
 }
 const half=T.DataUtils.toHalfFloat
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){
  const k=index(i,j),y=heights[k]
  let lit=1
  for(let d=2;d<=36&&lit>0;d+=2){
   const rise=(heights[index(i-d,j+Math.round(.49*d))]-y)/(d*stride)
   lit=Math.min(lit,T.MathUtils.smoothstep(.345-rise,-.045,.045))
  }
  data[k*4]=half(y)
  data[k*4+1]=half(heights[index(i-1,j)]-heights[index(i+1,j)])
  data[k*4+2]=half(heights[index(i,j-1)]-heights[index(i,j+1)])
  data[k*4+3]=half(lit)
 }
 field.needsUpdate=true
}
export function terrain(x,z){
 if(!baked)bake()
 const u=x/stride,v=z/stride,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j
 return (1-b)*((1-a)*heights[index(i,j)]+a*heights[index(i+1,j)])+
 b*((1-a)*heights[index(i,j+1)]+a*heights[index(i+1,j+1)])
}
export const field=new T.DataTexture(data,N,N,T.RGBAFormat,T.HalfFloatType)
field.wrapS=field.wrapT=T.RepeatWrapping
field.minFilter=field.magFilter=T.LinearFilter
