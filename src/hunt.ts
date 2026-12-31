import {type Point, dist, bearing, smooth, delta, clamp, offset, mix, damp} from './math.ts'
import {Forest, start, edge} from './terrain.ts'
import {fauna,pace,preyKinds,strides,strideLength,stepPhase,legClock,advanceLeg,
  pivotStride,turnRadius,turnBack,pivotClock,turnFoot,trackLane,
  type Difficulty,type PreyKind,type Species} from './fauna.ts'
import {type Quarry,populate,flee} from './quarry.ts'
import {bodyHit,travel,type Pose} from './travel.ts'
import {approach,remaining,type Route} from './guide.ts'
export {stepPhase,strideLength}
export const limit=180
export const strideTime=.39
// The same easing applies to any remaining segment of this stop. The
// camera uses it to anticipate the last step after speed has reached zero.
export const brakeTime=.36
export const brakeProgress=(fraction:number)=>1-(1-clamp(fraction))**2.5
// The narrow contact window at the end of the leap must be sampled at the
// same instants for prediction, slow motion and any display refresh rate.
const strikeFrames=120
const strikeTick=strideTime/strikeFrames
export type RunState='hunt'|'feeding'|'won'|'lost'
export type Control = {up:boolean,down:boolean,left:boolean,right:boolean,sprint:boolean,steer?:number}
export const neutral=()=>({up:false,down:false,left:false,right:false,sprint:false})
export type Paw = Point & {yaw:number,time:number,kind:Species,foot:number}
export type Signal='sniff'|'lunge'|'rustle'|'catch'|'miss'|'gasp'|'startle'
export type Body=Point & {yaw:number,speed:number,cycle:number,lift:number,turn:number,legs?:number[]}
const body=(p:Point,yaw:number):Body=>({...p,yaw,speed:0,cycle:0,lift:0,turn:0})
const rushSpeed=(progress:number,scale:number)=>
  (11.4+3.46*Math.sin(progress*Math.PI))*mix(scale,1,smooth(.14,.46,progress))
type Launch={yaw:number,scale:number}

// Turn into the jump during take-off and keep the heading in flight. The
// forecast uses exactly the same swept body and launch curve as the player.
function pounce(forest:Forest,w:Body,plan:Launch,progress:number,dt:number){
  const align=smooth(0,.23,progress),next=smooth(0,.23,progress+dt/strideTime)
  const turn=align<1?(plan.yaw-w.yaw)*(next-align)/(1-align):0
  const speed=rushSpeed(progress,plan.scale)
  const dest=offset(w,w.yaw+turn*.5,speed*dt)
  const result=travel(forest,w,{...dest,yaw:w.yaw+turn},false)
  w.turn=damp(w.turn,0,20,dt)
  w.speed=result.hit?0:speed
  return result
}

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
  supports:(Pose|undefined)[]=[]
  gaze=0
  bend=0
  follow=0
  route?:Route
  obstruction?:'rock'|'tree'
  private nextBearing=0
  private manualSteer=0
  private lastSight=-Infinity
  progressSpeed=0
  wolf=body(start,0)
  // animals holds exactly the species listed in kinds.
  animals:Record<PreyKind,Quarry>
  kinds:readonly PreyKind[]=preyKinds
  target:PreyKind='hare'
  pinned=false
  difficulty:Difficulty
  stamina=1
  exhausted=false
  sprinting=false
  sniff=0
  scentDelay=0
  lunge=0
  takeoffSpeed?:number
  landing?:{time:number,lunge:number}
  private flightRemainder=0
  private flightFrame=0
  launch:Launch={yaw:0,scale:1}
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
  // Hints are interface text in the source language. The interface translates
  // them; a {prey} placeholder names the animal stored in hintPrey.
  nextHint='Чутьё поможет найти след'
  hintPrey?:PreyKind
  hintFor=0
  constructor(forest:Forest,seed:number,difficulty:Difficulty='normal',roster?:readonly PreyKind[]){
    this.forest=forest
    this.difficulty=difficulty
    this.timeScale=difficulty==='hard'?1.24:1
    // A hunt without a roster holds the four regular animals. The opossum
    // only ever enters through an explicit roster, alone in the game.
    if(roster)this.kinds=roster
    this.animals=populate(forest,seed,this.trail,roster)
    this.target=this.kinds[0]
    this.sensedAt={x:this.quarry.x,z:this.quarry.z}
  }
  get hare(){return this.animals.hare}
  get quarry(){return this.animals[this.target]}
  get running(){return this.quarry.running}
  get escape(){return this.quarry.escape}
  get gap(){return dist(this.quarry,this.wolf)}
  get available(){return this.phase==='hunt'&&this.lunge<=0&&this.cooldown<=0}
  get timeLeft(){return Math.max(0,limit-this.elapsed)}
  get preyPace(){return this.difficulty==='easy'?.78:1}
  get toJump(){
    const interval=strideTime*.98
    const reach=interval*(11.4+3.46*2/Math.PI)+.79+fauna[this.target].bite
    return remaining(this.wolf,this.quarry,reach,interval)
  }
  get direction(){
    return this.route??approach(this.forest,this.wolf,this.quarry)
  }
  private face(a:Quarry){
    const w=this.wolf,gap=dist(w,a)
    const angle=delta(w.yaw,bearing(w,a))
    const assist=this.difficulty==='easy'
    const limit=assist?.65:this.difficulty==='hard'?.09:.20
    const point=offset(a,a.yaw,Math.min(assist?.31:.18,gap/(assist?15:22))*a.speed)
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
    const future={...w},prey={...a}
    for(let i=0;i<strikeFrames;i++){
      if((i+1)*strikeTick>this.timeLeft*this.timeScale)return false
      const {end,hit}=pounce(this.forest,future,look,i/strikeFrames,strikeTick)
      if(hit)return false
      Object.assign(future,end)
      this.movePrey(prey,future,strikeTick)
      if(touch(this.forest,future,prey,(i+1)/strikeFrames))return true
    }
    return false
  }
  get canStrike(){return this.intercept(this.quarry)}
  hint(s:string,t=2,prey?:PreyKind){this.nextHint=s;this.hintFor=t;this.hintPrey=prey}
  pick(kind:PreyKind,pin=true,announce=true){
    if(this.phase!=='hunt'||this.lunge||!this.animals[kind])return
    // A hunt with one animal keeps the target it was given. Choosing that
    // animal again, as the nearest or from its card, must not cancel the
    // scent or the route.
    if(this.kinds.length<2&&this.target===kind&&this.pinned)return
    this.target=kind
    this.pinned=pin
    this.lastSight=-Infinity
    this.route=undefined
    this.obstruction=undefined
    if(announce){
      this.sniff=0
      this.hint(pin?'Цель выбрана · {prey}':'Ближайшая цель · {prey}',1.3,kind)
    }
  }
  cycleTarget(){
    if(this.kinds.length<2)return
    const next=this.kinds[(this.kinds.indexOf(this.target)+1)%this.kinds.length]
    this.pick(next)
  }
  closest(){
    let best=this.target,d=this.gap
    for(const kind of this.kinds){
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
      for(const kind of this.kinds){
        if(kind!==this.target&&this.intercept(this.animals[kind])){this.pick(kind,this.pinned,false);break}
      }
    }
    this.launch=this.face(this.quarry)
    this.obstruction=undefined
    this.supports=[]
    this.takeoffSpeed=Math.min(this.progressSpeed,this.wolf.speed)
    this.reverse=0
    this.flightFrame=this.flightRemainder=0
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
      if(bodyHit(this.forest,w,{...end,yaw})||!this.forest.clear(end,head,.13))continue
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
  protected movePrey(a:Quarry,w:Body,dt:number){
    return flee(a,this.forest,w,dt,this.preyPace)
  }
  private updateAnimals(dt:number){
    for(const kind of this.kinds){
      if(this.contact?.quarry.kind===kind)continue
      const a=this.animals[kind],running=a.running
      const n=this.movePrey(a,this.wolf,dt)
      if(!running&&a.running&&kind===this.target)this.signal('startle')
      if(n>0)this.feet(a,kind,n)
    }
  }
  step(dt:number,keys:Control){
    if(dt<=0||!Number.isFinite(dt))return
    if(dt>1/60){
      const steps=Math.ceil(Math.min(dt,limit+6)*90)
      for(let i=0;i<steps&&this.phase!=='lost'&&this.phase!=='won';i++)
        this.step(Math.min(dt,limit+6)/steps,keys)
      return
    }
    if(this.phase==='feeding'){
      this.finishTime+=dt
      this.simTime+=dt
      const c=this.contact!
      if(this.finishTime<brakeTime+dt){
        const brake=brakeProgress(this.finishTime/brakeTime)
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
      // Do not accelerate just as a fleeing animal emerges from behind
      // a narrow trunk. This grace period only affects time, never a hit.
      if(gap<12&&this.forest.clear(this.wolf,this.quarry,.086))this.lastSight=this.simTime
      const visible=this.simTime-this.lastSight<.5
      const facing=smooth(1.34,.53,Math.abs(delta(this.wolf.yaw,bearing(this.wolf,this.quarry))))
      const slow=visible&&(keys.up||this.wolf.speed>1.3||this.quarry.running||this.lunge)
        ?smooth(12,5,gap)*facing:0
      const aim=this.lunge?this.timeScale:1-.62*slow
      this.timeScale=damp(this.timeScale,aim,aim<this.timeScale?12:5.5,elapsed)
    }
    this.elapsed+=elapsed
    this.hintFor-=elapsed
    this.sniff=Math.max(0,this.sniff-elapsed)
    this.scentDelay=Math.max(0,this.scentDelay-elapsed)
    const active=elapsed*this.timeScale
    this.simTime+=active
    if(this.landing&&this.simTime-this.landing.time>=.18)this.landing=undefined
    this.cooldown=Math.max(0,this.cooldown-active)
    if(!this.cooldown)this.obstruction=undefined
    this.missed=Math.max(0,this.missed-active)
    if(!this.lunge){
      this.control(active,keys)
      this.updateAnimals(active)
    }else{
      this.flightRemainder+=active
      while(this.lunge>0&&this.flightRemainder>=strikeTick-1e-12){
        this.flightRemainder-=strikeTick
        this.control(strikeTick,keys)
        this.updateAnimals(strikeTick)
        if(!this.lunge)break // The path hit an obstacle before reaching prey.
        if(this.strikeContact())return
      }
    }
    if(this.elapsed>=limit-1e-8){this.elapsed=limit;this.phase='lost'}
  }
  private strikeContact(){
    const t=++this.flightFrame/strikeFrames
    this.lunge=strideTime*(1-t)
    if(touch(this.forest,this.wolf,this.quarry,t)){
      this.capture(this.quarry)
      return true
    }
    for(const key of this.kinds){
      if(key!==this.target&&touch(this.forest,this.wolf,this.animals[key],t)){
        this.capture(this.animals[key])
        return true
      }
    }
    if(!this.lunge){
      this.cooldown=.74
      this.missed=.27
      this.signal('miss')
      this.wolf.speed*=.46
      if(this.difficulty==='easy')this.hint('Промах · Держите ↑',1.2)
      else if(this.rushes===1&&this.difficulty==='normal')this.hint('Промах. Подберитесь ближе и прыгайте на повороте',2.45)
    }
    return false
  }

  control(dt:number,k:Control){
    const w=this.wolf
    const turn=k.left||k.right?Number(k.right)-Number(k.left):clamp(k.steer??0,-1,1)
    if(!k.down)this.braking=false
    if(k.down&&!this.braking && !this.lunge){
      this.braking=true
      if(w.speed<.88)this.reverse=Math.PI
    }
    if(turn)this.reverse=0
    const reversing=this.reverse>0
    const easy=this.difficulty==='easy'
    if(easy&&(!this.route||this.simTime>=this.nextBearing)){
      this.route=approach(this.forest,w,this.quarry,this.route)
      this.nextBearing=this.simTime+(this.gap<8?.026:.069)
    }
    this.manualSteer=turn?.23:Math.max(0,this.manualSteer-dt)
    const assist=easy&&k.up&&!k.down&&!this.manualSteer&&!reversing&&!this.lunge
    const error=assist?delta(w.yaw,this.direction.heading):0
    const steerRate=mix(2.72,1.48,smooth(1,11,w.speed))
    const steering=assist?clamp(error*5.5,-steerRate,steerRate):turn*steerRate
    let rotation=0
    if(reversing){
      const rate=.91+2.94*smooth(0,.27,Math.min(Math.PI-this.reverse,this.reverse))
      rotation=Math.min(this.reverse,dt*rate)
      this.reverse-=rotation
      w.turn=this.reverse?rotation/dt:0
    }else if(!this.lunge){
      w.turn=damp(w.turn,steering,steering?9.3:12.8,dt)
      if(Math.abs(w.turn)<.003)w.turn=0
      rotation=w.turn*dt
    }
    // The eyes find the path first. The shoulder girdle turns next and
    // the pelvis and tail follow, with less spinal bend at high speed.
    const intent=this.lunge?0:reversing?1:steering/2.72
    this.gaze=damp(this.gaze,intent,18,dt)
    this.bend=damp(this.bend,clamp(w.turn/2.72,-1,1),12,dt)
    this.follow=damp(this.follow,this.bend,6.6,dt)
    if(this.exhausted && this.stamina>=.37)this.exhausted=false
    const autoSprint=easy&&(this.gap<16||this.running)&&Math.abs(error)<.68
    this.sprinting=k.up&&!k.down&&(k.sprint||autoSprint)&&!this.exhausted&&!this.lunge&&!this.missed
    if(this.sprinting){
      const effort=autoSprint&&!k.sprint?.52:1
      this.stamina=Math.max(0,this.stamina-dt*effort/8.5)
      if(!this.stamina){this.exhausted=true;this.signal('gasp')}
    }else if(!this.lunge){
      this.stamina=Math.min(1,this.stamina+dt*(w.speed<1?.22:.133))
    }
    let speed=k.up&&!k.down ? (this.sprinting?11.8:easy?7.2:4.25) : 0
    speed*=1-(this.sprinting?.27:.16)*smooth(.28,1.92,Math.abs(w.turn))
    if(assist){
      speed*=smooth(1.33,.24,Math.abs(error))
      const obstacle=this.direction.detour
      if(obstacle){
        const space=dist(w,obstacle)-obstacle.r
        speed=Math.min(speed,mix(3.1,10.4,smooth(.9,4.3,space))*(1-.38*smooth(.16,.76,Math.abs(error))))
      }
      // Match the quarry's pace in the final strides. Leave time to react,
      // but require the player to choose the instant of the jump.
      if(this.gap<5.6){
        const a=this.quarry
        const along=Math.max(0,a.speed*Math.cos(delta(w.yaw,a.yaw)))
        speed=Math.min(speed,Math.max(0,along+(this.gap-1.96)*1.44))
      }
    }
    if(this.sniff>3.1)speed=Math.min(speed,2.2)
    if(this.missed)speed*=.32
    w.speed=damp(w.speed,speed,speed===0?10:4.9,dt)
    const walking=this.lunge?0:smooth(1.82,.12,w.speed)
    const arc=2*Math.sin(rotation*.5)*walking
    const forward=w.speed*dt+turnRadius*Math.abs(arc)
    const {end:p,hit}=this.lunge
      ?pounce(this.forest,w,this.launch,this.flightFrame/strikeFrames,dt)
      :travel(this.forest,w,{...offset(w,w.yaw+rotation*.5,forward,turnBack*arc),yaw:w.yaw+rotation},true)
    if(hit&&this.lunge){
      this.landing={time:this.simTime,lunge:this.lunge}
      this.obstruction=hit.obstacle.kind==='rock'?'rock':'tree'
      this.route=undefined
      this.lunge=0
      this.cooldown=.48
      this.missed=.27
      this.progressSpeed=this.gallop=0
      this.signal('miss')
      this.hint(this.obstruction==='rock'?'Путь закрыт. Обойдите камень':'Путь закрыт. Обойдите ель',1.8)
    }
    const displacement=dist(p,w)
    this.progressSpeed=damp(this.progressSpeed,displacement/dt,19,dt)
    const pivot=(p.yaw-w.yaw)*walking
    const curvature=clamp((p.yaw-w.yaw)/Math.max(.0001,displacement),-.78,.78)
    this.pivotSpeed=damp(this.pivotSpeed,pivot/dt,19,dt)
    const before=this.pivotPhase
    this.pivotPhase+=Math.abs(pivot)/pivotStride
    this.totalDistance+=displacement
    w.x=p.x;w.z=p.z;w.yaw=p.yaw
    w.lift=this.forest.vault(w,.95)
    this.gallop=damp(this.gallop,smooth(4.3,8.2,this.progressSpeed),9,dt)
    if(walking>.6&&Math.abs(pivot)>.001&&w.lift<.09){
      const sign=Math.sign(pivot)
      for(let leg=0;leg<4;leg++){
        const q=pivotClock(this.pivotPhase,leg)
        if(q>=pivotClock(before,leg))continue
        const at=sign*pivotStride*(q-.26)
        const foot=turnFoot(leg,sign,at)
        this.print({...offset(w,w.yaw,-foot.z,foot.x),kind:'wolf',yaw:w.yaw-at,time:this.elapsed,foot:leg})
      }
    }
    this.feet(w,'wolf',Math.min(displacement,w.speed*dt),curvature)
  }
  private print(p:Paw){
    this.trail.push(p)
    if(this.trail.length>1600)this.trail.splice(0,100)
    this.landed(p)
  }
  private feet(a:Body,kind:Species,n:number,curvature=0){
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
        if(after>1.28&&after<1.78)this.supports[i]=undefined
        if(after>=before)continue
        behind=after*mix(strides.trot.stance[i]*strides.trot.stride,strides.gallop.stance[i]*strides.gallop.stride,run)
      }
      if(n<.001||a.lift>.09||(kind==='wolf'&&this.lunge))continue
      const plant=spec?spec.touch[i]:mix(strides.trot.touch[i],strides.gallop.touch[i],run)
      // Plant relative to the tangent at touchdown. Account for the wider
      // arc of a front paw reaching forward into the next part of the bend.
      const yaw=a.yaw-behind*curvature
      const initial=offset(a,(yaw+a.yaw)*.5,-behind)
      const lane=kind==='wolf'?trackLane(i,plant,curvature)
        :(i%2?1:-1)*(i<2?fauna[kind].side:fauna[kind].hip)
      const pad=offset(initial,yaw,plant,lane)
      if(!spec)this.supports[i]={...pad,yaw}
      this.print({...offset(pad,yaw,kind==='hare'?.024:.032),yaw,time:this.elapsed,kind,foot:i})
    }
  }
}
