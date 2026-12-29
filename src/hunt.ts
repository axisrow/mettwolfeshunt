import {type Point, dist, bearing, smooth, delta, clamp, random, offset, mix, damp, tau} from './math.ts'
import {Forest, start, edge} from './terrain.ts'
export const limit=180
export const strideTime=.39
export type RunState='hunt'|'feeding'|'won'|'lost'
export type Control = {up:boolean,down:boolean,left:boolean,right:boolean,sprint:boolean}
export const neutral=()=>({up:false,down:false,left:false,right:false,sprint:false})
export type Paw = Point & {yaw:number,time:number,kind:'wolf'|'hare',foot:number}
export type Signal='sniff'|'lunge'|'rustle'|'catch'|'miss'|'gasp'|'startle'
export type Body = Point & {yaw:number,speed:number,cycle:number,lift:number,turn:number}
const body=(p:Point,yaw:number):Body=>({...p,yaw,speed:0,cycle:0,lift:0,turn:0})
// Footfall phases and contact positions match the fitted clips in art/retarget.py.
// The trailing and leading feet swap sides between front and hind in gallop.
const trotContacts=[0,.5,.5,0]
const gallopContacts=[0,.123,.629,.507]
const boundContacts=[.584,.624,.858,.869]
const trotPlant=[.67,.67,-.057,-.057]
const gallopPlant=[.698,.742,-.002,.035]
const boundPlant=[.242,.251,.076,.071]
export function stepPhase(phase:number,i:number,hare:boolean,gallop:number){
  const shift=hare ? boundContacts[i] : mix(trotContacts[i],gallopContacts[i],gallop)
  return (phase+3-shift)%1
}
export const strideLength=(hare:boolean,run:number)=>hare?1.89:mix(1.88,3.96,run)

export class Hunt {
  phase:RunState='hunt'
  elapsed=0
  finishTime=0
  contact?:{wolf:Body,hare:Body,lunge:number,gallop:number,stop:Point & {yaw:number},prey:Point}
  pivotSpeed=0
  pivotPhase=0
  progressSpeed=0
  wolf=body(start,0)
  hare:Body
  stamina=1
  exhausted=false
  sprinting=false
  sniff=0
  scentDelay=0
  lunge=0
  rushScale=1
  cooldown=0
  missed=0
  rushes=0
  sensedAt:Point
  reverse=0
  braking=false
  running=false
  alert=0
  escape=0
  targetAngle=0
  thinking=0
  jitter=1
  fright=0
  gallop=0
  totalDistance=0
  trail:Paw[]=[]
  rnd:()=>number
  forest:Forest
  signal:(s:Signal)=>void=()=>{}
  landed:(p:Paw)=>void=()=>{}
  nextHint='Чутьё поможет найти след'
  hintFor=0
  constructor(forest:Forest,seed:number){
    this.forest=forest
    this.rnd=random(seed)
    // Place a trail on a traversable route that begins in the opening view.
    let route:Point[]=[]
    for(let i=0;i<36;i++){
      const len=44+this.rnd()*27
      const dir=this.rnd()<.5?1:-1
      const bend=4+this.rnd()*15
      route=[]
      for(let j=0;j<=Math.round(len);j++){
        const t=j/len
        const z=start.z-2-j
        let x=dir*(bend*t*t+Math.sin(j*.222)*Math.min(t*6,2.4)) + .61*Math.sin(j*.32)
        if(this.forest.blocked(x,z,.49)){
          const prev=route[route.length-1]?.x??x
          for(let s=.38;s<4;s+=.34){
            const r=prev>x?1:-1
            if(!this.forest.blocked(x+s*r,z,.49)){ x+=s*r; break }
            if(!this.forest.blocked(x-s*r,z,.49)){ x-=s*r; break }
          }
        }
        route.push({x,z})
      }
      if(!forest.blocked(route.at(-1)!.x,route.at(-1)!.z,2.3) && route.every((p,i)=>!i|| (dist(p,route[i-1])<2.1 && forest.clear(route[i-1],p,.20))))break
    }
    const last=route[route.length-1]
    forest.resolve(last,.35)
    this.hare=body(last,this.rnd()*tau)
    this.sensedAt=last
    for(let i=0;i<route.length-1;i++){
      const p=route[i],y=bearing(p,route[i+1])
      for(let foot=0;foot<4;foot++){
        const q=offset(p,y,foot>1?.21:(foot?.032:-.068), (foot%2===0?-1:1)*(foot>1?.084:.046))
        this.trail.push({...q,yaw:y,kind:'hare',foot,time:(i-route.length)*.64})
      }
    }
  }
  get gap(){return dist(this.hare,this.wolf)}
  get available(){return this.lunge<=0 && this.cooldown<=0}
  private jawClear(){
    const jaw=offset(this.wolf,this.wolf.yaw,.76)
    return this.forest.clear(this.wolf,jaw,.086)&&this.forest.clear(jaw,this.hare,.086)
  }
  get canStrike(){
    const a=delta(this.wolf.yaw,bearing(this.wolf,this.hare))
    return this.gap<(this.running?3.4:3.85) && Math.abs(a)<.52 && this.available && this.forest.clear(this.wolf,this.hare) && this.jawClear()
  }
  get timeLeft(){return Math.max(0,limit-this.elapsed)}
  hint(s:string,t=2){this.nextHint=s;this.hintFor=t}
  smell(){
    if(this.phase!=='hunt'||this.scentDelay>0||this.lunge>0)return
    this.scentDelay=5
    this.sniff=3.8
    this.sensedAt={x:this.hare.x,z:this.hare.z}
    this.signal('sniff')
  }
  attack(){
    if(this.phase!=='hunt'||!this.available)return
    const a=delta(this.wolf.yaw,bearing(this.wolf,this.hare))
    if(this.gap<4.4 && Math.abs(a)<.45 && this.forest.clear(this.wolf,this.hare)){
      this.wolf.yaw+=clamp(a,-.2,.2)
    }
    // At muzzle range the wolf bites without jumping past a stationary hare.
    // For moving prey add its forward travel during the first jaw closure.
    const forward=this.hare.speed*Math.cos(this.hare.yaw-this.wolf.yaw)
    const reach=this.gap-.62+forward*.054
    this.rushScale=this.canStrike?clamp(reach/.7,.035,1):1
    this.reverse=0
    this.lunge=strideTime
    this.sniff=0
    this.missed=0
    this.rushes++
    this.signal('lunge')
  }
  private capture(){
    const w=this.wolf,h=this.hare
    const yaw=w.yaw+clamp(delta(w.yaw,bearing(w,h)),-.52,.52)
    const moving=Math.max(0,Math.cos(h.yaw-yaw)*h.speed)
    const reach=clamp(this.gap-.63,0,.8)
    // Let both animals travel towards a common resting point. At capture
    // the wolf still carries momentum and the hare is ahead of the jaw.
    const length=Math.min(w.speed*.154,reach+.145*moving+.16)
    let stop={x:w.x,z:w.z,yaw:w.yaw}
    let prey=offset(w,w.yaw,.63)
    const jaw=offset(w,w.yaw,.76)
    for(let d=length;d>=.01;d-=.09){
      const target=offset(w,yaw,d)
      const head=offset(target,yaw,.63)
      if(Math.max(Math.abs(head.x),Math.abs(head.z))>edge)continue
      if(!this.forest.clear(w,target,.22)||!this.forest.clear(target,head,.13))continue
      if(!this.forest.clear(h,head,.13)||!this.forest.clear(jaw,head,.12))continue
      stop={...target,yaw}
      prey=head
      break
    }
    this.contact={wolf:{...w},hare:{...h},lunge:this.lunge,gallop:this.gallop,stop,prey}
    this.phase='feeding'
    h.speed=w.speed=h.lift=w.lift=this.lunge=0
    this.signal('catch')
  }
  step(dt:number,keys:Control){
    if(dt<=0||!Number.isFinite(dt))return
    if(this.phase==='feeding'){
      this.finishTime+=dt
      const c=this.contact
      if(c&&this.finishTime<.36+dt){
        const brake=1-(1-clamp(this.finishTime/.36))**2.5
        this.wolf.x=mix(c.wolf.x,c.stop.x,brake)
        this.wolf.z=mix(c.wolf.z,c.stop.z,brake)
        this.wolf.yaw=mix(c.wolf.yaw,c.stop.yaw,brake)
        this.hare.x=mix(c.hare.x,c.prey.x,brake)
        this.hare.z=mix(c.hare.z,c.prey.z,brake)
      }
      if(this.finishTime>=5.2)this.phase='won'
      return
    }
    if(this.phase!=='hunt')return
    const active=Math.min(dt,this.timeLeft)
    if(active<=0){this.phase='lost';return}
    this.elapsed+=active
    this.hintFor-=active
    this.sniff=Math.max(0,this.sniff-active)
    this.scentDelay=Math.max(0,this.scentDelay-active)
    this.cooldown=Math.max(0,this.cooldown-active)
    this.missed=Math.max(0,this.missed-active)
    this.control(active,keys)
    this.flee(active)
    if(this.lunge>0){
      this.lunge=Math.max(0,this.lunge-active)
      const t=1-this.lunge/strideTime
      const nose=offset(this.wolf,this.wolf.yaw,.79)
      const d=dist(nose,this.hare)
      const a=delta(this.wolf.yaw,bearing(this.wolf,this.hare))
      // Only a forward contact, during the motion of the jaw, wins.
      if(t>=.13 && t<=.99 && d<.65 && Math.abs(a)<1.02 && this.forest.clear(this.wolf,this.hare) && this.jawClear()){
        this.capture()
        return
      }
      if(!this.lunge){
        this.cooldown=.74
        this.missed=.27
        this.signal('miss')
        this.wolf.speed*=.46
        if(this.rushes===1)this.hint('Промах. Подберитесь ближе и бросайтесь в момент поворота',2.45)
      }
    }
    if(this.elapsed>=limit-1e-8){this.elapsed=limit;this.phase='lost'}
  }
  control(dt:number,k:Control){
    const w=this.wolf
    const turn=Number(k.right)-Number(k.left)
    if(!k.down)this.braking=false
    if(k.down&&!this.braking && !this.lunge){
      this.braking=true
      if(w.speed<.88)this.reverse=Math.PI
    }
    if(turn)this.reverse=0
    const steering=this.lunge?0:turn*mix(2.84,1.52,smooth(1,11,w.speed))
    w.turn=damp(w.turn,steering,13.5,dt)
    w.yaw+=w.turn*dt
    const reversing=this.reverse>0
    if(reversing){
      const theta=Math.min(this.reverse,dt*4.9)
      w.yaw+=theta
      this.reverse-=theta
    }
    if(this.exhausted && this.stamina>=.37)this.exhausted=false
    this.sprinting=k.up&&!k.down&&k.sprint&&!this.exhausted&&!this.lunge&&!this.missed
    if(this.sprinting){
      this.stamina=Math.max(0,this.stamina-dt/8.5)
      if(!this.stamina){this.exhausted=true;this.signal('gasp')}
    }else if(!this.lunge){
      this.stamina=Math.min(1,this.stamina+dt*(w.speed<1?.22:.133))
    }
    let speed=k.up&&!k.down ? (this.sprinting?11.8:4.25) : 0
    if(this.sniff>3.1)speed=Math.min(speed,2.2)
    if(this.missed)speed*=.32
    w.speed=damp(w.speed,speed,speed===0?10:4.9,dt)
    if(this.lunge){
      const progress=1-this.lunge/strideTime
      w.speed=(11.4+3.46*Math.sin(progress*Math.PI))*mix(this.rushScale,1,smooth(.14,.46,progress))
    }
    const p=offset(w,w.yaw,w.speed*dt)
    this.forest.resolve(p,.24)
    const displacement=dist(p,w)
    this.progressSpeed=damp(this.progressSpeed,displacement/dt,19,dt)
    this.pivotSpeed=damp(this.pivotSpeed,(reversing?4.9:w.turn)*smooth(1.7,.1,this.progressSpeed),14,dt)
    this.pivotPhase+=Math.abs(this.pivotSpeed)*.62*dt
    this.totalDistance+=displacement
    w.x=p.x;w.z=p.z
    w.lift=this.forest.vault(w,.95)
    this.gallop=damp(this.gallop,smooth(4.3,8.2,this.progressSpeed),9,dt)
    this.feet(w,false,displacement)
  }
  chooseDirection(){
    // Steer between trees and cut across the pursuit path. Prefer cover,
    // free sightlines for the next bounds and turning back from steep banks.
    const h=this.hare
    const away=bearing(this.wolf,h)
    const angle=away+this.jitter*(.32+this.rnd()*.95)
    let best=-Infinity
    for(let i=0;i<22;i++){
      const theta=angle+(i===0?0:Math.ceil(i*.5)*(i%2?1:-1)*.289)
      let score=1.4*Math.cos(theta-away)+1.55*Math.cos(angle-theta)
      if(this.escape>.1)score+=.54*Math.cos(theta-h.yaw)
      for(const d of [1,2.2,3.8,5.7,8,11]){
        const test=offset(h,theta,d)
        if(this.forest.blocked(test.x,test.z,.46)){score-=6.9/d;break}
        score-=Math.max(0,Math.max(Math.abs(test.x),Math.abs(test.z))-edge+10)*.19
      }
      if(score>best){best=score;this.targetAngle=theta}
    }
    if(this.rnd()<.85)this.jitter*=-1
    this.thinking=.68+this.rnd()*1.04
  }
  flee(dt:number){
    const h=this.hare,w=this.wolf,d=this.gap
    const noise=7.8+smooth(0,11,w.speed)*7.2
    if(!this.running){
      this.alert=clamp(this.alert+dt*(d<noise+10?2:-1.55))
      // A watchful hare can see behind it. Turn side-on before bolting,
      // keeping the rear paws aimed for a push away from the wolf.
      if(this.alert){
        const away=bearing(w,h)
        const side=delta(away,h.yaw)<0?-1:1
        h.yaw+=clamp(delta(h.yaw,away+side*1.09),-dt*2.7,dt*2.7)
      }
      if(d<noise && (d<6.8||this.forest.clear(w,h))){
        this.running=true
        this.escape=0
        this.fright=0
        this.thinking=0
        this.signal('startle')
      }else return
    }
    this.escape+=dt
    this.fright+=dt
    this.thinking-=dt
    const next=offset(h,h.yaw,1.6)
    if(this.thinking<=0 || (this.thinking<.8&&this.forest.blocked(next.x,next.z,.28)))this.chooseDirection()
    const turn=clamp(delta(h.yaw,this.targetAngle),-7*dt,7*dt)
    h.yaw+=turn
    h.turn=damp(h.turn,turn/dt,12,dt)
    const cornering=Math.abs(turn/dt)
    const launch=1-.82*smooth(.73,1.9,Math.abs(delta(h.yaw,this.targetAngle)))
    const speed=(9.95-smooth(1,9,this.escape)*2.1-cornering*.184)*(1-smooth(23,36,d)*.82)*launch
    h.speed=damp(h.speed,speed,9,dt)
    const p=offset(h,h.yaw,h.speed*dt)
    this.forest.resolve(p,.16)
    const n=dist(h,p)
    if(n<h.speed*dt*.31)this.thinking=0
    h.x=p.x;h.z=p.z
    h.lift=this.forest.vault(h,.49)
    this.feet(h,true,n)
    if(d>33&&this.escape>3.4){
      this.running=false
      this.alert=0
      h.speed=0
    }
  }
  feet(a:Body,hare:boolean,n:number){
    const last=a.cycle
    const run=hare?1:this.gallop
    a.cycle+=n/strideLength(hare,run)
    if(n<.001 || a.lift>.09 || (!hare && this.lunge))return
    for(let i=0;i<4;i++){
      const prev=stepPhase(last,i,hare,run)
      const f=stepPhase(a.cycle,i,hare,run)
      if(prev<=f)continue
      const right=(i%2?1:-1)*(hare?(i<2?.045:.066):(i<2?.083:.094))
      const along=(hare?boundPlant[i]+.024:mix(trotPlant[i],gallopPlant[i],run)+.032)-f*strideLength(hare,run)
      const p:Paw={...offset(a,a.yaw,along,right),yaw:a.yaw,time:this.elapsed,kind:hare?'hare':'wolf',foot:i}
      this.trail.push(p)
      if(this.trail.length>1300)this.trail.splice(0,100)
      this.landed(p)
    }
  }
}
