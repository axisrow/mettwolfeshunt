import {Hunt,neutral,type Body} from './hunt.ts'
import {advance,type Quarry} from './quarry.ts'
import {fauna} from './fauna.ts'
import {smooth} from './math.ts'
import {start,type Forest} from './terrain.ts'

// Also used on the copied hare in Hunt's strike forecast. Never mutate input.
export class Duel extends Hunt {
  keys={wolf:neutral(),hare:neutral()}
  constructor(forest:Forest){
    super(forest,8,'normal',['hare'])
    Object.assign(this.hare,{x:start.x,z:start.z-12,yaw:0})
    this.trail.length=0
  }
  // The browser only needs the current pose, never the input or collision loop.
  pose(){
    const {phase,elapsed,simTime,contact,progressSpeed,gallop,gaze,bend,follow,
      pivotSpeed,pivotPhase,missed,takeoffSpeed,landing,launch,supports}=this
    return {phase,elapsed,simTime,contact,progressSpeed,gallop,gaze,bend,follow,
      pivotSpeed,pivotPhase,missed,takeoffSpeed,landing,launch,supports}
  }
  protected override movePrey(h:Quarry,_wolf:Body,dt:number){
    const keys=this.keys.hare,spec=fauna.hare
    h.turn=(Number(keys.right)-Number(keys.left))*3.5
    h.yaw+=h.turn*dt
    const moving=keys.up&&!keys.down
    if(moving){
      if(!h.running)h.escape=0
      h.running=true
      h.escape+=dt
    }
    const speed=spec.run-smooth(1,9,h.escape)*spec.fade-Math.abs(h.turn)*.184
    return advance(h,this.forest,dt,speed,!moving)
  }
}
