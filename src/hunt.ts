import {type Point, dist, bearing, smooth, delta, clamp, offset, mix, damp} from './math.ts'
import {Forest, start, edge} from './terrain.ts'
import {fauna,pace,preyKinds,strides,strideLength,stepPhase,legClock,advanceLeg,pivotStride,type Difficulty,type PreyKind,type Species} from './fauna.ts'
import {type Quarry,populate,flee} from './quarry.ts'
export {stepPhase,strideLength}
export const limit=180
export const strideTime=.39
export type RunState='hunt'|'feeding'|'won'|'lost'
export type Control = {up:boolean,down:boolean,left:boolean,right:boolean,sprint:boolean}
export const neutral=()=>({up:false,down:false,left:false,right:false,sprint:false})
export type Paw = Point & {yaw:number,time:number,kind:Species,foot:number}
export type Signal='sniff'|'lunge'|'rustle'|'catch'|'miss'|'gasp'|'startle'
export type Body=Point & {yaw:number,speed:number,cycle:number,lift:number,turn:number,legs?:number[]}
const body=(p:Point,yaw:number):Body=>({...p,yaw,speed:0,cycle:0,lift:0,turn:0})
const rushSpeed=(progress:number,scale:number)=>
  (11.4+3.46*Math.sin(progress*Math.PI))*mix(scale,1,smooth(.14,.46,progress))

// Keep prediction and the strike on the same collision model. Do not treat
// proximity or the guidance marker as sufficient to win.
function touch(forest:Forest,w:Body,a:Quarry,fraction:number){
  if(fraction<.13||fraction>.99)return false
  const nose=offset(w,w.yaw,.79)
  if(dist(nose,a)>=(a.kind==='hare'?.65:fauna[a.kind].bite))return false
  if(Math.abs(delta(w.yaw,bearing(w,a)))>=1.02)return false
  return forest.clear(w,a,.086)&&forest.clear(w,nose,.086)&&forest.clear(nose,a,.086)
}
export class Hunt {
  phase:RunState='hunt'
  elapsed=0
  simTime=0
  timeScale=1
  finishTime=0
  contact?:{wolf:Body,quarry:Quarry,lunge:number,gallop:number,stop:Point & {yaw:number},prey:Point}
  pivotSpeed=0
  pivotPhase=0
  progressSpeed=0
  wolf=body(start,0)
  animals:Record<PreyKind,Quarry>
  target:PreyKind='hare'
  pinned=false
  difficulty:Difficulty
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
  sensedKind:PreyKind='hare'
  reverse=0
  braking=false
  gallop=0
  totalDistance=0
  trail:Paw[]=[]
  forest:Forest
  signal:(s:Signal)=>void=()=>{}
  landed:(p:Paw)=>void=()=>{}
  nextHint='Чутьё поможет найти след'
  hintFor=0
  constructor(forest:Forest,seed:number,difficulty:Difficulty='normal'){
    this.forest=forest
    this.difficulty=difficulty
    this.timeScale=difficulty==='hard'?1.24:1
    this.animals=populate(forest,seed,this.trail)
    this.sensedAt={x:this.hare.x,z:this.hare.z}
  }
  get hare(){return this.animals.hare}
  get quarry(){return this.animals[this.target]}
  get running(){return this.quarry.running}
  get escape(){return this.quarry.escape}
  get gap(){return dist(this.quarry,this.wolf)}
  get available(){return this.phase==='hunt'&&this.lunge<=0&&this.cooldown<=0}
  get timeLeft(){return Math.max(0,limit-this.elapsed)}
  private face(a:Quarry){
    const w=this.wolf,gap=dist(w,a)
    const angle=delta(w.yaw,bearing(w,a))
    const assist=this.difficulty==='easy'
    const limit=assist?.43:this.difficulty==='hard'?.09:.20
    const point=offset(a,a.yaw,Math.min(.18,gap/22)*a.speed)
    const lead=delta(w.yaw,bearing(w,point))
    const turn=(gap<5.7&&Math.abs(angle)<(assist?.72:.48)&&this.forest.clear(w,a,.086))
      ?clamp(lead,-limit,limit):0
    const forward=a.speed*Math.cos(a.yaw-w.yaw-turn)
    const reach=gap-.62+forward*.054
    return {yaw:w.yaw+turn,scale:Math.abs(angle)<.8?clamp(reach/.7,.035,1):1}
  }
  private intercept(a:Quarry){
    if(!this.available||dist(this.wolf,a)>5.9)return false
    const w=this.wolf
    if(Math.abs(delta(w.yaw,bearing(w,a)))>(this.difficulty==='easy'?.72:.52))return false
    if(!this.forest.clear(w,a,.086))return false
    // A copy includes the animal's steering state and private PRNG. Simulate
    // the next 390 ms without advancing the clock, footprints or actual RNG.
    const look=this.face(a)
    const future={...w,yaw:look.yaw},prey={...a}
    const dt=strideTime/48
    for(let i=0;i<48;i++){
      if((i+1)*dt>this.timeLeft*this.timeScale)return false
      future.turn=damp(future.turn,0,13.5,dt)
      future.yaw+=future.turn*dt
      future.speed=rushSpeed(i/48,look.scale)
      const p=offset(future,future.yaw,future.speed*dt)
      this.forest.resolve(p,.24)
      future.x=p.x;future.z=p.z
      flee(prey,this.forest,future,dt)
      if(touch(this.forest,future,prey,(i+1)/48))return true
    }
    return false
  }
  get canStrike(){return this.intercept(this.quarry)}
  hint(s:string,t=2){this.nextHint=s;this.hintFor=t}
  pick(kind:PreyKind,pin=true,announce=true){
    if(this.phase!=='hunt'||this.lunge)return
    this.target=kind
    this.pinned=pin
    if(announce){
      this.sniff=0
      this.hint((pin?'Цель выбрана · ':'Ближайшая цель · ')+fauna[kind].name,1.3)
    }
  }
  cycleTarget(){
    const next=preyKinds[(preyKinds.indexOf(this.target)+1)%preyKinds.length]
    this.pick(next)
  }
  closest(){
    let best=this.target,d=this.gap
    for(const kind of preyKinds){
      const n=dist(this.wolf,this.animals[kind])
      if(n<d){best=kind;d=n}
    }
    return best
  }
  smell(){
    if(this.phase!=='hunt'||this.scentDelay>0||this.lunge>0)return
    this.scentDelay=5
    this.sniff=3.8
    this.sensedKind=this.target
    this.sensedAt={x:this.quarry.x,z:this.quarry.z}
    this.signal('sniff')
  }
  attack(){
    if(!this.available)return
    // Always permit an opportunistic pounce even if another trail was chosen.
    if(!this.intercept(this.quarry)){
      for(const kind of preyKinds){
        if(kind!==this.target&&this.intercept(this.animals[kind])){this.target=kind;break}
      }
    }
    const plan=this.face(this.quarry)
    this.wolf.yaw=plan.yaw
    this.rushScale=plan.scale
    this.reverse=0
    this.lunge=strideTime
    this.sniff=0
    this.missed=0
    this.rushes++
    this.signal('lunge')
  }
  private capture(quarry:Quarry){
    this.target=quarry.kind
    const w=this.wolf,h=quarry
    const yaw=w.yaw+clamp(delta(w.yaw,bearing(w,h)),-.52,.52)
    const moving=Math.max(0,Math.cos(h.yaw-yaw)*h.speed)
    const bite=fauna[h.kind].bite-.01
    const reach=clamp(this.gap-bite,0,.8)
    const length=Math.min(w.speed*.154,reach+.145*moving+.16)
    let stop={x:w.x,z:w.z,yaw:w.yaw}
    let prey=offset(w,w.yaw,bite)
    const jaw=offset(w,w.yaw,.76)
    for(let d=length;d>=.01;d-=.09){
      const end=offset(w,yaw,d)
      const head=offset(end,yaw,bite)
      if(Math.max(Math.abs(head.x),Math.abs(head.z))>edge)continue
      if(!this.forest.clear(w,end,.22)||!this.forest.clear(end,head,.13))continue
      if(!this.forest.clear(h,head,.13)||!this.forest.clear(jaw,head,.12))continue
      stop={...end,yaw};prey=head
      break
    }
    this.contact={wolf:{...w},quarry:{...h},lunge:this.lunge,gallop:this.gallop,stop,prey}
    this.phase='feeding'
    h.speed=w.speed=h.lift=w.lift=this.lunge=0
    this.timeScale=1
    this.signal('catch')
  }
  private updateAnimals(dt:number){
    for(const kind of preyKinds){
      if(this.contact?.quarry.kind===kind)continue
      const a=this.animals[kind],running=a.running
      const n=flee(a,this.forest,this.wolf,dt)
      if(!running&&a.running&&kind===this.target)this.signal('startle')
      if(n>0)this.feet(a,kind,n)
    }
  }
  step(dt:number,keys:Control){
    if(dt<=0||!Number.isFinite(dt))return
    if(this.phase==='feeding'){
      this.finishTime+=dt
      this.simTime+=dt
      const c=this.contact!
      if(this.finishTime<.36+dt){
        const brake=1-(1-clamp(this.finishTime/.36))**2.5
        this.wolf.x=mix(c.wolf.x,c.stop.x,brake)
        this.wolf.z=mix(c.wolf.z,c.stop.z,brake)
        this.wolf.yaw=mix(c.wolf.yaw,c.stop.yaw,brake)
        this.quarry.x=mix(c.quarry.x,c.prey.x,brake)
        this.quarry.z=mix(c.quarry.z,c.prey.z,brake)
      }
      this.updateAnimals(dt)
      if(this.finishTime>=5.2)this.phase='won'
      return
    }
    if(this.phase!=='hunt')return
    const elapsed=Math.min(dt,this.timeLeft)
    if(elapsed<=0){this.phase='lost';return}
    if(!this.pinned&&!this.sniff&&!this.lunge){
      const nearby=this.closest()
      const d=dist(this.wolf,this.animals[nearby])
      if(d<22&&d+1.55<this.gap)this.pick(nearby,false,false)
    }
    // The limit, messages and scent cooldown use wall time in all modes.
    // Motion, steering, the entire lunge and recovery share one world clock.
    if(this.difficulty==='easy'){
      const gap=this.gap
      const visible=gap<9 && this.forest.clear(this.wolf,this.quarry,.096)
      const facing=smooth(1.34,.53,Math.abs(delta(this.wolf.yaw,bearing(this.wolf,this.quarry))))
      const slow=visible&&(keys.up||this.wolf.speed>1.3||this.quarry.running||this.lunge)
        ?smooth(9,3.8,gap)*facing:0
      const aim=this.lunge?this.timeScale:1-.62*slow
      this.timeScale=damp(this.timeScale,aim,aim<this.timeScale?12:5.5,elapsed)
    }
    this.elapsed+=elapsed
    this.hintFor-=elapsed
    this.sniff=Math.max(0,this.sniff-elapsed)
    this.scentDelay=Math.max(0,this.scentDelay-elapsed)
    const active=elapsed*this.timeScale
    this.simTime+=active
    this.cooldown=Math.max(0,this.cooldown-active)
    this.missed=Math.max(0,this.missed-active)
    this.control(active,keys)
    this.updateAnimals(active)
    if(this.lunge>0){
      this.lunge=Math.max(0,this.lunge-active)
      const t=1-this.lunge/strideTime
      if(touch(this.forest,this.wolf,this.quarry,t)){
        this.capture(this.quarry)
        return
      }
      for(const key of preyKinds){
        if(key!==this.target&&touch(this.forest,this.wolf,this.animals[key],t)){
          this.capture(this.animals[key])
          return
        }
      }
      if(!this.lunge){
        this.cooldown=.74
        this.missed=.27
        this.signal('miss')
        this.wolf.speed*=.46
        if(this.rushes===1&&this.difficulty!=='hard')this.hint('Промах. Подберитесь ближе и прыгайте на повороте',2.45)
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
    let rotation=w.turn*dt
    if(reversing){
      const speed=1+3.2*smooth(0,.33,Math.min(Math.PI-this.reverse,this.reverse))
      const theta=Math.min(this.reverse,dt*speed)
      w.yaw+=theta
      rotation+=theta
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
      w.speed=rushSpeed(progress,this.rushScale)
    }
    const p=offset(w,w.yaw,w.speed*dt)
    this.forest.resolve(p,.24)
    const displacement=dist(p,w)
    this.progressSpeed=damp(this.progressSpeed,displacement/dt,19,dt)
    const pivot=rotation*smooth(1.8,.1,this.progressSpeed)
    this.pivotSpeed=damp(this.pivotSpeed,pivot/dt,16,dt)
    this.pivotPhase+=Math.abs(pivot)/pivotStride
    this.totalDistance+=displacement
    w.x=p.x;w.z=p.z
    w.lift=this.forest.vault(w,.95)
    this.gallop=damp(this.gallop,smooth(4.3,8.2,this.progressSpeed),9,dt)
    this.feet(w,'wolf',displacement)
  }
  private feet(a:Body,kind:Species,n:number){
    const last=a.cycle
    const run=this.gallop
    const spec=kind==='wolf'?undefined:pace(kind)
    const stride=spec?spec.stride:strideLength(false,run)
    a.cycle+=n/stride
    if(!n)return
    if(!spec&&!a.legs)a.legs=[0,1,2,3].map(i=>legClock(i,last,run))
    for(let i=0;i<4;i++){
      let behind=0
      if(spec){
        const f=(a.cycle+3-spec.strike[i])%1
        if((last+3-spec.strike[i])%1<=f)continue
        behind=f*stride
      }else{
        const before=a.legs![i]
        const after=a.legs![i]=advanceLeg(i,last,run,before,n)
        if(after>=before)continue
        behind=after*mix(strides.trot.stance[i]*strides.trot.stride,strides.gallop.stance[i]*strides.gallop.stride,run)
      }
      if(n<.001||a.lift>.09||(kind==='wolf'&&this.lunge))continue
      const side=kind==='wolf'?(i<2?.075:.1):i<2?fauna[kind].side:fauna[kind].hip
      const plant=spec?spec.touch[i]:mix(strides.trot.touch[i],strides.gallop.touch[i],run)
      const along=plant+(kind==='hare'?.024:.032)-behind
      const p:Paw={...offset(a,a.yaw,along,(i%2?1:-1)*side),yaw:a.yaw,time:this.elapsed,kind,foot:i}
      this.trail.push(p)
      if(this.trail.length>1600)this.trail.splice(0,100)
      this.landed(p)
    }
  }
}
