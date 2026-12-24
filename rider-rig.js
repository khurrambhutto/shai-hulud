// Rigid pieces from export_rider.py. The two sets of limbs have the same
// vertex layout. Keep joints attached by solving for elbows and knees.
import {Vector3,Matrix4,Quaternion,Euler} from 'three'
const v=(...a)=>new Vector3(...a)
const diff=(a,b)=>a.clone().sub(b)
function align(matrix,a,b,start,end,stretch=false){
 const rest=diff(b,a),target=diff(end,start)
 const scale=target.length()/rest.length()
 const axis=rest.normalize()
 matrix.makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(axis,target.normalize()))
 // Lengthen only along the cable, preserving the radius of the wire.
 if(stretch){
  const {x,y,z}=axis,k=scale-1
  matrix.multiply(new Matrix4().set(
   1+k*x*x,k*x*y,k*x*z,0,
   k*y*x,1+k*y*y,k*y*z,0,
   k*z*x,k*z*y,1+k*z*z,0, 0,0,0,1))
 }
 matrix.setPosition(diff(start,a.clone().applyMatrix4(matrix)))
}
function bend(a,mid,b,start,end,pole){
 const upper=a.distanceTo(mid),lower=b.distanceTo(mid)
 const axis=diff(end,start)
 const d=Math.max(.001,axis.length())
 axis.normalize()
 const x=(upper*upper-lower*lower+d*d)/(2*d)
 pole.addScaledVector(axis,-axis.dot(pole)).normalize()
 return start.clone().addScaledVector(axis,x).addScaledVector(pole,Math.sqrt(Math.max(0,upper*upper-x*x)))
}

export function riderRig(count){
 const ids=new Uint8Array(count)
 const bones=Array.from({length:17},()=>new Matrix4())
 const limbs=[-1,1].map((i,n)=>{
  const first=2+n*6,offset=n*19450
  const assign=(a,b,j)=>ids.fill(j,offset+a,offset+b)
  // 0 = trunk, 1 = boots and fixed hardware.
  assign(4128,5248,first+4);assign(5248,7456,first+5)
  assign(7456,8544,14+n);assign(8544,9002,first+5)
  assign(9002,9386,first+4);assign(9386,9716,14+n);assign(9716,9782,first+4)
  assign(13704,14824,first);assign(14824,15944,first+1)
  assign(16488,20392,first+1)
  assign(22024,22664,first+2);assign(22664,23208,1)
  assign(23208,23336,first+2);assign(23336,23360,first+3);assign(23360,23578,1)
  const hip=v(.102*i,.614,-.055),knee=v(.344*i,.373-.014*i,.205+.215*i)
  const ankle=v(.412*i,.102-.028*i,.288*i)
  const shoulder=v(.204*i,1.09,-.161),elbow=v(.343*i,.972+.03*i,.0695-.0135*i)
  const hand=v(.43*i,1.132+.069*i,.301-.031*i)
  const hook=v(1.06*i,.18+.041*i,1.6-.19*i)
  const wire=hand.clone().addScaledVector(diff(hook,hand).normalize(),.12)
  return {i,first,hip,knee,ankle,shoulder,elbow,hand,hook,wire}
 })
 // Let the eyes lead the turn as the shoulders drop.
 ids.fill(16,46612,59128)
 ids.fill(16,72680,74984)
 const neck=v(0,1.17,-.17)
 const pelvis=v(0,.614,-.055)
 function update({side:direction,raise,lean,t,weight},roll){
  if(!weight)return
  // The rider holds the high (outside) line as the saddle banks underfoot.
  // Share the lean with the mount instead of rolling the torso twice.
  const side=-direction
  const trunk=bones[0]
  const bank=side*(1.12*lean-.12*raise+.025*Math.sin(t*9)*lean)+.72*roll
  trunk.makeRotationFromEuler(new Euler(.14*raise+.22*lean,side*(.4*raise-.36*lean),bank,'ZXY'))
  const seat=v(-side*.26*lean,.614+.052*raise-.079*lean-.056*Math.sin(t*10)*Math.exp(-2*t),-.055+.054*lean)
  trunk.setPosition(diff(seat,pelvis.clone().applyMatrix4(trunk)))
  const head=bones[16].makeRotationFromEuler(new Euler(-.09*lean,.44*side*lean,-.43*bank,'ZXY'))
  head.setPosition(diff(neck,neck.clone().applyMatrix4(head))).premultiply(trunk)
  for(const {i,first,hip,knee,ankle,shoulder,elbow,hand,hook,wire} of limbs){
   const H=hip.clone().applyMatrix4(trunk)
   const step=i===side?0:lean*.57
   const foot=bones[i<0?14:15].makeTranslation(-i*.49*step,-i*.025*step,-i*.23*step)
   const A=ankle.clone().applyMatrix4(foot)
   const K=bend(hip,knee,ankle,H,A,v(.54*i,.08,1))
   align(bones[first+4],hip,knee,H,K,true)
   align(bones[first+5],knee,ankle,K,A,true)
   const S=shoulder.clone().applyMatrix4(trunk)
   const reach=diff(hand,shoulder)
   if(i===side){
    reach.lerp(v(.12*i,.505,.14),raise)
    reach.lerp(v(.565*i,-.02,.095),lean)
   }else{
    reach.lerp(v(.26*i,-.31,.18),raise)
    reach.lerp(v(-.225*i,-.04,.325),lean)
   }
   reach.clampLength(.09,shoulder.distanceTo(elbow)+elbow.distanceTo(hand)-.002)
   const G=S.clone().add(reach)
   const E=bend(shoulder,elbow,hand,S,G,v(i*.65,-1,-.25))
   align(bones[first],shoulder,elbow,S,E)
   align(bones[first+1],elbow,hand,E,G)
   align(bones[first+2],hand,hook,G,hook)
   const start=G.clone().addScaledVector(diff(hook,G).normalize(),.12)
   align(bones[first+3],wire,hook,start,hook,true)
  }
 }
 return {ids,bones,update}
}
