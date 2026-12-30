import type {Creature} from '../src/animal.ts'
import {Hunt,neutral,strideTime,strideLength} from '../src/hunt.ts'
import {fauna,pace,turnRadius,turnBack,type Species} from '../src/fauna.ts'
import {start} from '../src/terrain.ts'
import {mix} from '../src/math.ts'

// Same flat-ground poses for the offline viewer and the editable Blender actions.
export const wolfActions=[
  {name:'Галоп',seconds:strideLength(false,1)/11.8,speed:11.8,loop:true},
  {name:'Рысь',seconds:strideLength(false,0)/4.25,speed:4.25,loop:true},
  {name:'Бросок',seconds:strideTime,speed:8,loop:false},
  {name:'Чутьё',seconds:3.8,speed:0,loop:false},
  {name:'Кормление',seconds:4.6,speed:0,loop:false},
  {name:'Покой',seconds:1/.3,speed:0,loop:false},
  {name:'Разворот',seconds:1.4,speed:0,loop:false}
]
export const hareActions=[
  {name:'Бег',seconds:strideLength(true,1)/8.7,speed:8.7,loop:true},
  {name:'Настороженность',seconds:4.3,speed:0,loop:false},
  {name:'Покой',seconds:5.4,speed:0,loop:false}
]
export function actionsFor(kind:Species){
  if(kind==='wolf')return wolfActions
  if(kind==='hare')return hareActions
  const speed=fauna[kind].run-.7
  return [{name:'Бег',seconds:pace(kind).stride/speed,speed,loop:true},...hareActions.slice(1)]
}
export const actorNames={wolf:'Волк',hare:'Заяц',roe:'Косуля',boar:'Кабан',fox:'Лисица',opossum:'Опоссум'}
// The turn is driven by the same input and collision code as the down key.
// Cache the recording so seeking is independent of the order of the frames.
let turn:Array<{x:number,z:number,yaw:number,phase:number,speed:number,gaze:number,bend:number,follow:number}>
function turnAt(h:Hunt,phase:number){
  if(!turn){
    const sim=new Hunt(h.forest,5)
    const key={...neutral(),down:true}
    turn=Array.from({length:169},(_,i)=>{
      if(i>10)sim.step(1/120,key)
      return {x:sim.wolf.x-start.x-turnRadius,z:sim.wolf.z-start.z-turnBack,
        yaw:sim.wolf.yaw,phase:sim.pivotPhase,speed:sim.pivotSpeed,
        gaze:sim.gaze,bend:sim.bend,follow:sim.follow}
    })
  }
  const u=phase*(turn.length-1)
  const lo=Math.floor(u),hi=Math.ceil(u)
  h.pivotPhase=mix(turn[lo].phase,turn[hi].phase,u-lo)
  h.pivotSpeed=mix(turn[lo].speed,turn[hi].speed,u-lo)
  for(const key of ['yaw','x','z'] as const)h.wolf[key]=mix(turn[lo][key],turn[hi][key],u-lo)
  for(const key of ['gaze','bend','follow'] as const)h[key]=mix(turn[lo][key],turn[hi][key],u-lo)
}
export function sampleAction(hunt:Hunt,actor:Creature,phase:number,action:number,prey?:Creature|null){
  const kind=actor.kind
  const wolf=kind==='wolf'
  const spec=actionsFor(kind)[action]
  const t=phase*spec.seconds
  const a=wolf?hunt.wolf:hunt.animals[kind]
  a.x=a.z=a.yaw=0
  a.turn=a.lift=0
  a.cycle=phase
  a.speed=spec.speed
  hunt.pivotPhase=hunt.pivotSpeed=hunt.gaze=hunt.bend=hunt.follow=0
  if(wolf&&action===6)turnAt(hunt,phase)
  hunt.gallop=a.speed>6?1:0
  hunt.lunge=wolf&&action===2?strideTime*(1-phase):0
  hunt.sniff=wolf&&action===3?3.8-t:0
  hunt.phase=wolf&&action===4?'feeding':'hunt'
  hunt.finishTime=hunt.phase==='feeding'?.55+t:0
  if(!wolf)hunt.animals[kind].alert=action===1?.5-.5*Math.cos(Math.PI*2*phase):0
  // Keep the subtle tail and ear gestures continuous over a repeated stride.
  const gesture=spec.loop?1.44+Math.sin(phase*Math.PI*2)*spec.seconds*.16:t
  actor.animate(hunt,gesture,true)
  if(prey&&hunt.phase==='feeding'){
    Object.assign(hunt.quarry,{x:0,z:0,yaw:0,speed:0,turn:0,alert:0})
    prey.animate(hunt,t,true)
  }
}
