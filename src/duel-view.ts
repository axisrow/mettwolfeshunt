import {prepareMaps} from './assets.ts'
import {Duel} from './duel.ts'
import {View} from './view.ts'
import {Forest,ground} from './terrain.ts'
import {offset} from './math.ts'

type Snapshot=Pick<Duel,'wolf'|'hare'|'lunge'|'stamina'> & {
  round:number,pose:ReturnType<Duel['pose']>
}

class DuelView extends View {
  role:'wolf'|'hare'='wolf'
  override moveCamera(game:Duel,dt:number){
    if(this.role==='wolf')return super.moveCamera(game,dt)
    const a=game.hare
    this.angle=a.yaw
    const behind=offset(a,a.yaw,-2.5)
    const hit=game.forest.sweep(a,behind,.14)
    const eye=offset(a,a.yaw,-2.5*(hit?.t??1))
    const y=ground(a.x,a.z)+a.lift
    this.camera.position.set(eye.x,Math.max(y+1.15,ground(eye.x,eye.z)+.5),eye.z)
    const target=offset(a,a.yaw,.65)
    this.camera.lookAt(target.x,y+.24,target.z)
    this.camera.updateMatrixWorld()
  }
}

export async function prepare(canvas:HTMLCanvasElement){
  await prepareMaps()
  const forest=new Forest()
  const view=new DuelView(canvas,forest,'low')
  let game=new Duel(forest),round=-1
  // Compile the scene before entering the room so loading cannot cause a forfeit.
  view.draw(game,0)
  addEventListener('resize',()=>view.resize())
  return (state:Snapshot,role:'wolf'|'hare')=>{
    if(round!==state.round){
      view.restart()
      game=new Duel(forest)
      round=state.round
    }
    const dt=state.pose.simTime-game.simTime
    const {wolf,hare,lunge,stamina}=state
    // JSON omits undefined values. Clear an expired landing after a missed leap.
    Object.assign(game,state.pose,{wolf,lunge,stamina,landing:state.pose.landing})
    game.animals.hare=hare
    view.role=role
    view.draw(game,Math.min(dt,.1),role==='hare'?'hare':undefined)
  }
}
