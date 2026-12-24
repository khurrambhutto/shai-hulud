// Hook turn choreography in seconds. The hand leads the change of heading.
const ramp=(a,b,t)=>{
 const x=Math.max(0,Math.min(1,(t-a)/(b-a)))
 return x*x*(3-2*x)
}
const finish=3.65
export class HookTurn {
 constructor(){
  this.side=this.t=this.weight=this.raise=this.lean=this.focus=this.sweep=0
 }
 start(side,speed){
  if(this.side||!side)return
  this.side=Math.sign(side)
  this.t=0
  this.angle=(60+30*ramp(5,18,speed))*Math.PI/180
  this.abort=0
 }
 advance(dt,brake){
  if(!this.side)return 0
  // A brake cancels the steering input and gives the rider time to stand up.
  if(brake||this.abort)this.abort+=dt
  const t=this.t+=dt
  const release=1-ramp(0,.45,this.abort)
  this.weight=ramp(0,.37,t)*(1-ramp(3,finish,t))*release
  this.raise=ramp(.19,.66,t)*(1-ramp(.8,1.32,t))
  this.lean=ramp(.74,1.68,t)*(1-ramp(2.83,3.56,t))
  this.focus=ramp(0,.43,t)*(1-ramp(2.57,finish,t))*release
  const old=this.sweep
  this.sweep=ramp(.84,2.98,t)
  const yaw=(this.sweep-old)*this.angle*this.side*release
  if(t>=finish||!release)this.side=this.sweep=this.weight=this.focus=this.lean=this.raise=0
  return yaw
 }
}
