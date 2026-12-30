import * as T from 'three'
import {clamp,dist,mix,offset,smooth} from './math.ts'
import {type Hunt} from './hunt.ts'
import {ground} from './terrain.ts'

// Final contact points relative to the stop. Each limb passes through
// one last swing, then takes the load as the chest comes down. The pelvis
// carries on travelling after the hind pads have touched the snow.
export const brace=[
  // The prey rolls to the wolf's left. Plant the left paw under the
  // shoulder and step past it with the right to clear the hindquarters.
  {id:15,z:-.297,start:.026,down:.232,height:.096},
  {id:20,z:-.458,start:.056,down:.278,height:.085},
  {id:24,z:.405,start:.034,down:.194,height:.087},
  {id:28,z:.55,start:.023,down:.15,height:.076}
] as const
const limits=[
  [[-2.09,-.074],[.078,2.035],[-1.16,.192]],
  [[-1.947,-.064],[.091,1.96]]
]

export class Braking {
  private target=new T.Vector3()
  private inv=new T.Quaternion()
  private height=new T.Vector3()
  private change=new T.Quaternion()
  private axis=new T.Vector3(1,0,0)
  private angles=new Float64Array(4)
  private rest=new Float64Array(4)
  private spans=new Float64Array(4)
  // Damped planar Jacobian solve. Keep the existing lateral separation,
  // the lengths of the links and the pole of every elbow and hock.
  private reach(b:T.Bone[],from:number,to:number,y:number,z:number){
    const n=to-from
    const bounds=limits[n===4?0:1]
    const angle=this.angles,span=this.spans
    for(let i=0;i<n;i++){
      const a=b[from+i].position,q=b[from+i+1].position
      const dy=a.y-q.y,dz=a.z-q.z
      span[i]=Math.hypot(dy,dz)
      this.rest[i]=angle[i]=Math.atan2(dz,dy)
    }
    const base=b[from].position
    for(let pass=0;pass<28;pass++){
      let dy=y-base.y,dz=z-base.z,yy=.00039,yz=0,zz=.0015
      for(let j=0;j<n;j++){
        const a=span[j]*Math.cos(angle[j]),v=span[j]*Math.sin(angle[j])
        dy+=a;dz+=v
        yy+=v*v;yz-=v*a;zz+=a*a
      }
      const inv=1/(yy*zz-yz*yz)
      const ay=(dy*zz-dz*yz)*inv,az=(dz*yy-dy*yz)*inv
      for(let j=0;j<n;j++){
        const t=angle[j]
        angle[j]+=clamp(span[j]*(ay*Math.sin(t)-az*Math.cos(t)),-.173,.173)
      }
      for(let j=1;j<n;j++){
        const [min,max]=bounds[j-1],diff=angle[j]-angle[j-1]
        const dv=clamp(diff,min,max)-diff
        const w=span[j]/(span[j-1]+span[j])
        angle[j-1]-=dv*w
        angle[j]+=dv*(1-w)
      }
      if(Math.abs(dy)+Math.abs(dz)<.00015&&pass>1)break
    }
    for(let j=0;j<n;j++){
      const i=from+j
      const delta=angle[j]-this.rest[j]
      b[i].quaternion.premultiply(this.change.setFromAxisAngle(this.axis,delta))
      b[i+1].position.y=b[i].position.y-span[j]*Math.cos(angle[j])
      b[i+1].position.z=b[i].position.z-span[j]*Math.sin(angle[j])
    }
  }
  apply(h:Hunt,b:T.Bone[],bind:T.Vector3[],body:T.Group,flat:boolean,
      shift:(from:number,to:number,offset:number)=>void,leave?:Departure){
    const contact=h.contact
    if(!contact)return
    const t=h.finishTime,stop=contact.stop
    const force=smooth(.04,1.35,dist(contact.wolf,stop))
    const inv=this.inv.copy(body.quaternion).invert()
    const groundAt=(x:number,z:number)=>flat?0:ground(x,z)
    const normalY=Math.max(.78,1-2*(body.quaternion.x**2+body.quaternion.z**2))
    let liftBody=0
    for(const {id,z,start,down,height} of brace){
      const fore=id<21,first=id-(fore?4:3)
      const current=b[id].position
      const sign=Math.sign(bind[id].x)
      // While drawing back from the prey each foot waits on its mark, then
      // swings to one stride behind it.
      const gone=leave?.step(id,t)??0
      const mark=offset(stop,stop.yaw,-z-gone*stride,bind[id].x+sign*(fore?.021:.045))
      const aim=this.target.set(mark.x,groundAt(mark.x,mark.z)+bind[id].y,mark.z)
      aim.sub(body.position).applyQuaternion(inv)
      // A late capture can happen in another part of the same gallop.
      // Keep that incoming pose and the outgoing step continuous.
      const progress=smooth(start,down,t)
      const anchor=smooth(fore?.078:.018,down-.022,t)
      // When the leap ends with a trailing foot already underneath the
      // body, release it sooner to keep it from dragging up the bank.
      const deflection=Math.abs(stop.yaw-contact.wolf.yaw)
      const early=Math.max(smooth(.133,.065,contact.lunge),smooth(.05,.37,deflection))
      const delay=start*(1-.79*early)
      const lift=Math.max(smooth(delay-.009,delay+.034,t)*smooth(down,down-.046,t),leave?.air??0)
      const targetZ=mix(current.z,clamp(aim.z,fore?-.73:leave?-1.2:-.116,fore?.22:leave?1.2:.78),anchor)
      const shiftX=sign*clamp(sign*aim.x,fore?.055:.085,fore?.15:.169)-current.x
      shift(id-3,id,anchor*clamp(shiftX,-.12,.12))
      const incline=b[id].rotation.x
      const pad=bind[id].y*Math.cos(incline)+Math.max(0,-.056*Math.sin(incline))
      const q=this.target.set(current.x,bind[id].y,targetZ).applyQuaternion(body.quaternion).add(body.position)
      const floor=bind[id].y+(groundAt(q.x,q.z)+pad-q.y)/normalY
      const targetY=Math.max(floor+lift*height*force,mix(current.y,floor,progress))
      this.reach(b,first,id,targetY,targetZ)
      const at=this.height.copy(current).applyQuaternion(body.quaternion).add(body.position)
      liftBody=Math.max(liftBody,groundAt(at.x,at.z)+pad-at.y)
    }
    // At a convex bank a leg fully extended at the limit of travel
    // has to raise the shoulder before the toes can clear the surface.
    body.position.y+=liftBody
  }
}

// After it has fed, the wolf draws back from the prey: the head comes up,
// then two steps backwards on alternating diagonals. This is presentation
// only. The hunt keeps its clock, its prey and its records, and the motion
// viewer never sets it, so the poses it records stay as they were.
export const leaveAt=3.2
const stride=.45, gaitTime=.7, swingTime=.3
const diagonal=[[20,24],[15,28]]
export class Departure {
  // How far the body has drawn back, and where it stands.
  back=0
  spot={x:0,z:0}
  // Height of the swing of the foot asked about last, 0…1.
  air=0
  private contact?:Hunt['contact']
  private stop={x:0,z:0,yaw:0}
  private steps=0
  private landed=[0,0,0,0]
  reset(){
    this.contact=undefined
    this.back=this.steps=0
  }
  lift(t:number){
    return smooth(leaveAt,leaveAt+.5,t)
  }
  // How many strides behind its brace mark the foot is, swing included.
  step(id:number,t:number){
    const pair=diagonal.findIndex(p=>p[0]===id||p[1]===id)
    let gone=0
    this.air=0
    for(let n=0;n<this.steps;n++){
      const at=leaveAt+.45+n*gaitTime+pair*(gaitTime-swingTime)
      const part=clamp((t-at)/swingTime)
      gone+=part
      if(part>0&&part<1)this.air=Math.sin(part*Math.PI)**2
    }
    return gone
  }
  track(h:Hunt,rest:T.Vector3[]){
    const c=h.contact
    if(!c||h.phase!=='feeding'){
      this.contact=undefined
      this.back=0
      return
    }
    if(c!==this.contact){
      this.contact=c
      Object.assign(this.stop,c.stop)
      this.landed=[0,0,0,0]
      // Never backwards through a trunk or a boulder.
      for(this.steps=2;this.steps;this.steps--){
        this.spot.x=c.stop.x-Math.sin(c.stop.yaw)*stride*this.steps
        this.spot.z=c.stop.z+Math.cos(c.stop.yaw)*stride*this.steps
        if(h.forest.clear(c.stop,this.spot,.3))break
      }
    }
    const t=h.finishTime,s=this.stop
    this.back=0
    for(let n=0;n<this.steps;n++)this.back+=stride*smooth(leaveAt+.45+n*gaitTime,leaveAt+.45+(n+1)*gaitTime,t)
    this.spot.x=s.x-Math.sin(s.yaw)*this.back
    this.spot.z=s.z+Math.cos(s.yaw)*this.back
    // Every foot that lands behind it leaves its print in the snow.
    for(const {id,z} of brace){
      const gone=this.step(id,t),foot=id<21?(id-15)/5:(id-24)/4+2
      while(this.landed[foot]<Math.floor(gone+1e-9)){
        const n=++this.landed[foot]
        const lateral=rest[id].x+Math.sign(rest[id].x)*(id<21?.021:.045)
        const pad=offset({x:s.x,z:s.z},s.yaw,-z-n*stride,lateral)
        h.trail.push({...offset(pad,s.yaw,.032),yaw:s.yaw,time:h.elapsed,kind:'wolf',foot})
      }
    }
  }
}
