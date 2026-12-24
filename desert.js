import * as T from 'three'
// One wrapped elevation field shared by the mesh, camera, worm and spray.
export const tileSize=256
const N=512, stride=tileSize/N
const data=new Uint16Array(N*N*4)
const heights=new Float32Array(N*N)
const index=(x,z)=>(z&(N-1))*N+(x&(N-1))
function dune(i,j){
 const x=i*2*Math.PI/N,z=j*2*Math.PI/N
 // Skew each cross section into a broad windward ramp and a short slip face.
 const crest=a=>{
  const skew=a+.68*(1-Math.cos(a))
  return 1-Math.sqrt(.00025+.5-.5*Math.cos(skew))
 }
 const a=4*x+.95*Math.sin(2*z+.74*Math.sin(2*x))+.42*Math.cos(4*z+2*x)+.13*Math.sin(8*z+5*x)
 const b=7*x+3*z+1.18*Math.sin(4*x-z)
 const crossing=3*z-x+.57*Math.sin(3*x+z)
 const chain=crest(a)*(7.6+1.7*Math.sin(z+2*x))
 const arms=crest(crossing)*4.6-1.85+1.6*Math.cos(x-z)
 const street=.58+.42*Math.sin(2*x-z)
 return Math.max(chain,arms*street)+1.44*crest(b)+.86*Math.sin(2*x-2*z)
   +.42*Math.sin(8*x+5*z)+.13*Math.sin(17*x-9*z)-3
}
for(let j=0;j<N;j++)for(let i=0;i<N;i++)heights[index(i,j)]=dune(i,j)
// Relax oversteep cells before baking the light and collision field. Transfer
// sediment downhill on all eight axes, including over the wrapping seam.
const flux=new Float32Array(N*N)
for(let pass=0;pass<36;pass++){
 flux.fill(0)
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){
  const k=index(i,j)
  for(let axis=0;axis<4;axis++){
   const n=index(i+(axis===0?0:1),j+(axis===0?1:axis-2))
   const d=heights[k]-heights[n]
   const excess=Math.abs(d)-.615*stride*(axis%2?Math.SQRT2:1)
   if(excess>0){
    const mass=Math.sign(d)*excess*.16
    flux[k]-=mass;flux[n]+=mass
   }
  }
 }
 for(let k=0;k<N*N;k++)heights[k]+=flux[k]
}
export function terrain(x,z){
 const u=x/stride,v=z/stride,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j
 return (1-b)*((1-a)*heights[index(i,j)]+a*heights[index(i+1,j)])+
 b*((1-a)*heights[index(i,j+1)]+a*heights[index(i+1,j+1)])
}
const half=T.DataUtils.toHalfFloat
for(let j=0;j<N;j++)for(let i=0;i<N;i++){
 const k=index(i,j),y=heights[k]
 let lit=1
 for(let d=2;d<=36;d+=2){
  const rise=(heights[index(i-d,j+Math.round(.49*d))]-y)/(d*stride)
  lit=Math.min(lit,T.MathUtils.smoothstep(.345-rise,-.045,.045))
 }
 data[k*4]=half(y)
 data[k*4+1]=half(heights[index(i-1,j)]-heights[index(i+1,j)])
 data[k*4+2]=half(heights[index(i,j-1)]-heights[index(i,j+1)])
 data[k*4+3]=half(lit)
}
export const field=new T.DataTexture(data,N,N,T.RGBAFormat,T.HalfFloatType)
field.wrapS=field.wrapT=T.RepeatWrapping
field.minFilter=field.magFilter=T.LinearFilter
field.needsUpdate=true
