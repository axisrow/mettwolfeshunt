import {type Point, dist, bearing, smooth, delta, clamp, random, offset, damp, tau} from './math.ts'
import {type Forest, start, edge} from './terrain.ts'
import {fauna,type PreyKind} from './fauna.ts'
import type {Body,Paw} from './hunt.ts'

export type Quarry=Body & {
  kind:PreyKind,running:boolean,alert:number,escape:number,
  targetAngle:number,thinking:number,jitter:number,seed:number
}
function spawn(p:Point,yaw:number,kind:PreyKind,seed:number):Quarry{
  return {x:p.x,z:p.z,yaw,kind,speed:0,lift:0,turn:0,cycle:kind==='hare'?.816:.52,
          running:false,alert:0,escape:0,targetAngle:0,thinking:0,jitter:1,seed:seed|0}
}

// A different random stream for each animal lets a short forecast use a copy
// without changing a single decision made in the real chase.
function nextFloat(a:Quarry){
  a.seed=(a.seed+0x6d2b79f5)|0
  let k=Math.imul(a.seed^(a.seed>>>15),1|a.seed)
  k^=k+Math.imul(k^(k>>>7),61|k)
  return ((k^(k>>>14))>>>0)/4294967296
}

function meadow(forest:Forest,rng:()=>number){
  let route:Point[]=[]
  for(let i=0;i<36;i++){
    const len=44+rng()*27
    const dir=rng()<.5?1:-1
    const bend=4+rng()*15
    route=[]
    for(let j=0;j<=Math.round(len);j++){
      const t=j/len,z=start.z-2-j
      let x=dir*(bend*t*t+Math.sin(j*.222)*Math.min(t*6,2.4))+.61*Math.sin(j*.32)
      if(forest.blocked(x,z,.49)){
        const prev=route[route.length-1]?.x??x
        for(let s=.38;s<4;s+=.34){
          const r=prev>x?1:-1
          if(!forest.blocked(x+s*r,z,.49)){ x+=s*r; break }
          if(!forest.blocked(x-s*r,z,.49)){ x-=s*r; break }
        }
      }
      route.push({x,z})
    }
    const last=route[route.length-1]
    if(!forest.blocked(last.x,last.z,2.3)&&route.every((p,i)=>!i||(dist(p,route[i-1])<2.1&&forest.clear(route[i-1],p,.20))))break
  }
  forest.resolve(route[route.length-1],.35)
  return route
}

// Lay a trail by walking a connected route from the common clearing. Probe
// both sides of obstacles, then prefer routes with space around the endpoint.
function branch(forest:Forest,kind:PreyKind,rng:()=>number,others:Quarry[]){
  const [yaw,range]=kind==='fox'?[-.77,55]:kind==='boar'?[.86,44]:kind==='opossum'?[.2,52]:[.48,78]
  let best:Point[]=[],top=-Infinity
  for(let k=0;k<28;k++){
    const theta=yaw+(rng()-.5)*.51
    const steps=Math.round(range*(.83+.28*rng()))
    const route=[offset(start,theta*.62,2.7)]
    let heading=theta*.45
    const end=offset(start,theta,steps+4)
    for(let i=1;i<steps;i++){
      const prev=route[route.length-1]
      const guide=bearing(prev,end)+Math.sin(i*.27)*.11
      const aim=heading+clamp(delta(heading,guide),-.42,.42)
      let chosen=false
      for(let j=0;j<16;j++){
        const turn=aim+(j%2?1:-1)*Math.ceil(j/2)*.215
        const p=offset(prev,turn,1.04)
        if(forest.blocked(p.x,p.z,.58,false)||!forest.clear(prev,p,.37))continue
        route.push(p);heading=turn;chosen=true;break
      }
      if(!chosen)break
    }
    if(route.length<10)continue
    const p=route[route.length-1]
    const space=Math.min(...others.map(a=>dist(a,p)))
    const score=Math.min(space,22)-dist(end,p)-Math.max(0,40-dist(p,start))-(forest.blocked(p.x,p.z,1.75,false)?14:0)
    if(score>top){top=score;best=route}
    if(score>17&&space>17&&dist(p,start)>35)break
  }
  return best
}
// The default order fixes each animal's random stream and the trails laid
// before it. A separate hunt passes the opossum alone.
export function populate(forest:Forest,seed:number,trail:Paw[],kinds:readonly PreyKind[]=['hare','roe','fox','boar']){
  const animals={} as Record<PreyKind,Quarry>
  for(const [index,kind] of kinds.entries()){
    const key=(seed^Math.imul(index,18348193))|0
    const rng=random(key)
    const route=kind==='hare'?meadow(forest,rng):branch(forest,kind,rng,Object.values(animals))
    const last=route[route.length-1]
    const a=spawn(last,rng()*tau,kind,key^0x2a97c491)
    animals[kind]=a
    const spec=fauna[kind]
    for(let i=0;i<route.length-1;i++){
      const p=route[i],yaw=bearing(p,route[i+1])
      for(let foot=0;foot<4;foot++){
        const advance=kind==='hare'?(foot>1?.21:(foot?.032:-.068)):kind==='opossum'?[.04,.1,-.24,-.18][foot]:[-.27,.24,.14,-.38][foot]
        const side=foot>1?spec.hip:spec.side
        const q=offset(p,yaw,advance,side*(foot%2===0?-1:1))
        if(!forest.blocked(q.x,q.z,.12))trail.push({...q,yaw,kind,foot,time:(i-route.length)*.64})
      }
    }
  }
  return animals
}

function chooseDirection(h:Quarry,forest:Forest,w:Body){
  const spec=fauna[h.kind]
  const away=bearing(w,h)
  const angle=away+h.jitter*(.32+nextFloat(h)*.95)*(spec.turn/.89)
  let best=-Infinity
  for(let i=0;i<22;i++){
    const theta=angle+(i===0?0:Math.ceil(i*.5)*(i%2?1:-1)*.289)
    let score=1.4*Math.cos(theta-away)+1.55*Math.cos(angle-theta)
    if(h.escape>.1)score+=(h.kind==='boar'?1.1:.54)*Math.cos(theta-h.yaw)
    for(const d of [1,2.2,3.8,5.7,8,11]){
      const test=offset(h,theta,d)
      if(forest.blocked(test.x,test.z,spec.size+.30)){score-=6.9/d;break}
      score-=Math.max(0,Math.max(Math.abs(test.x),Math.abs(test.z))-edge+10)*.19
    }
    if(score>best){best=score;h.targetAngle=theta}
  }
  if(nextFloat(h)<.85)h.jitter*=-1
  h.thinking=(.68+nextFloat(h)*1.04)*(h.kind==='fox'?.78:h.kind==='roe'?1.26:h.kind==='boar'?1.59:1)
}

// Returns the distance actually travelled. Phase is advanced by the caller.
export function flee(h:Quarry,forest:Forest,w:Body,dt:number,pace=1){
  const d=dist(h,w),spec=fauna[h.kind]
  if(!h.running){
    const noise=spec.alert+smooth(0,11,w.speed)*spec.hearing
    h.alert=clamp(h.alert+dt*(d<noise+10?2:-1.55))
    if(h.alert){
      const away=bearing(w,h)
      const side=delta(away,h.yaw)<0?-1:1
      h.yaw+=clamp(delta(h.yaw,away+side*1.09),-dt*2.7,dt*2.7)
    }
    if(d>=noise||(d>=6.8&&!forest.clear(w,h)))return 0
    h.running=true
    h.escape=h.thinking=0
    h.cycle=h.kind==='hare'?.816:.52
  }
  h.escape+=dt
  h.thinking-=dt
  // Finish the last stride before easing into a standing or sitting pose.
  // A sudden switch at the distance threshold can pull a hind foot across
  // the entire length of the body in a single frame.
  const stopping=d>33&&h.escape>3.4
  const forward=offset(h,h.yaw,1.6)
  if(!stopping&&(h.thinking<=0 || (h.thinking<.8&&forest.blocked(forward.x,forward.z,spec.size+.12))))chooseDirection(h,forest,w)
  const turn=stopping?0:clamp(delta(h.yaw,h.targetAngle),-spec.agility*dt,spec.agility*dt)
  h.yaw+=turn
  h.turn=damp(h.turn,turn/dt,12,dt)
  const cornering=Math.abs(turn/dt)
  const launch=1-.82*smooth(.73,1.9,Math.abs(delta(h.yaw,h.targetAngle)))
  const speed=(spec.run-smooth(1,9,h.escape)*spec.fade-cornering*.184)*(1-smooth(23,36,d)*.82)*launch*pace
  return advance(h,forest,dt,speed,stopping)
}

export function advance(h:Quarry,forest:Forest,dt:number,speed:number,stopping:boolean){
  const spec=fauna[h.kind]
  h.speed=damp(h.speed,stopping?0:speed,stopping?6.6:h.kind==='boar'?5.4:h.kind==='opossum'?6.2:9,dt)
  const p=offset(h,h.yaw,h.speed*dt)
  forest.resolve(p,spec.size)
  const n=dist(h,p)
  if(n<h.speed*dt*.31)h.thinking=0
  h.x=p.x;h.z=p.z
  h.lift=forest.vault(h,spec.avoid)
  if(stopping&&h.speed<.025){
    h.running=false
    h.turn=h.speed=0
  }
  return n
}
