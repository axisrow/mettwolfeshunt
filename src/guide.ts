import {bearing,clamp,delta,dist,offset,smooth,type Point} from './math.ts'
import type {Forest,Obstacle} from './terrain.ts'
import type {Quarry} from './quarry.ts'
import type {Body} from './hunt.ts'

export type Route={heading:number,detour?:Obstacle,side:number}

// Aim a little ahead of moving prey. When the path crosses a tree, compare
// short, clear approaches on both sides. Prefer the side already chosen
// until we have passed the trunk, even if the animal changes direction.
export function approach(forest:Forest,w:Body,a:Quarry,prev?:Route):Route{
  const gap=dist(w,a)
  const ahead=offset(a,a.yaw,Math.min(.33,gap*.063)*a.speed)
  const direct=bearing(w,a)
  const heading=direct+clamp(delta(direct,bearing(w,ahead)),-.49,.49)
  const length=Math.min(gap,Math.max(5,3+w.speed*.61))
  const point=offset(w,heading,length)
  let hit=forest.sweep(w,point,.54,true)
  // The wide, fast approach leaves room to brake. Inside a narrow gap the
  // same margin can cover the entire passage and suggest a U-turn into the
  // trunk beside the wolf. Recheck using the actual body width at low speed.
  const tight=hit&&hit.t*length<1.38?smooth(5.2,1.8,w.speed):0
  if(tight)hit=forest.sweep(w,point,.54-.234*tight,true)
  if(!hit)return {heading,side:0}
  const o=hit.obstacle
  const middle=bearing(w,o),range=dist(w,o)
  const width=Math.asin(Math.min(1,(o.r+.61-.277*tight)/Math.max(.01,range)))
  const leg=Math.min(length,Math.max(1.7,range+.9))
  let best=Infinity,choice=heading,side=0
  for(const sign of [-1,1]){
    for(let i=0;i<10;i++){
      const yaw=middle+sign*(width+i*.116)
      const next=offset(w,yaw,leg)
      const clear=forest.sweep(w,next,.354-.065*tight,true)
      const retry=forest.sweep(next,offset(next,bearing(next,a),Math.min(3.2,dist(next,a))),.34,true)
      const cost=.81*Math.abs(delta(heading,yaw))+.24*Math.abs(delta(w.yaw,yaw))+
        (clear?6*(1-clear.t)+1:0)+(retry?1.05*(1-retry.t):0)+
        (prev?.detour===o&&prev.side!==sign?.57:0)
      if(cost<best){best=cost;choice=yaw;side=sign}
      if(!clear&&!retry)break
    }
  }
  return {heading:choice,detour:o,side}
}

// Range is measured from the wolf's centre. Estimate how much distance
// will be covered relative to fleeing prey in the usable part of a leap.
// The final signal always comes from the full collision-aware prediction.
export function remaining(w:Point,a:Quarry,reach:number,seconds:number){
  const along=a.speed*Math.cos(delta(bearing(w,a),a.yaw))
  const across=a.speed*Math.sin(delta(bearing(w,a),a.yaw))
  const effective=Math.sqrt(Math.max(0,reach**2-(seconds*across)**2))-seconds*along
  return Math.max(0,dist(w,a)-clamp(effective,1.35,5.7))
}
