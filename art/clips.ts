import type {Creature} from '../src/animal.ts'
import {type Hunt,strideTime,strideLength} from '../src/hunt.ts'

// Same flat-ground poses for the offline viewer and the editable Blender actions.
export const wolfActions=[
  {name:'Галоп',seconds:strideLength(false,1)/11.8,speed:11.8,loop:true},
  {name:'Рысь',seconds:strideLength(false,0)/4.25,speed:4.25,loop:true},
  {name:'Бросок',seconds:strideTime,speed:8,loop:false},
  {name:'Чутьё',seconds:3.8,speed:0,loop:false},
  {name:'Кормление',seconds:4.6,speed:0,loop:false},
  {name:'Покой',seconds:1/.3,speed:0,loop:false}
]
export const hareActions=[
  {name:'Бег',seconds:strideLength(true,1)/8.7,speed:8.7,loop:true},
  {name:'Настороженность',seconds:4.3,speed:0,loop:false},
  {name:'Покой',seconds:5.4,speed:0,loop:false}
]
export function sampleAction(hunt:Hunt,actor:Creature,phase:number,action:number,prey?:Creature|null){
  const wolf=!actor.hare
  const spec=(wolf?wolfActions:hareActions)[action]
  const t=phase*spec.seconds
  const a=wolf?hunt.wolf:hunt.hare
  a.x=a.z=a.yaw=0
  a.cycle=phase
  a.speed=spec.speed
  hunt.gallop=a.speed>6?1:0
  hunt.lunge=wolf&&action===2?strideTime*(1-phase):0
  hunt.sniff=wolf&&action===3?3.8-t:0
  hunt.phase=wolf&&action===4?'feeding':'hunt'
  hunt.finishTime=hunt.phase==='feeding'?.55+t:0
  hunt.alert=!wolf&&action===1?.5-.5*Math.cos(Math.PI*2*phase):0
  // Keep the subtle tail and ear gestures continuous over a repeated stride.
  const gesture=spec.loop?1.44+Math.sin(phase*Math.PI*2)*spec.seconds*.16:t
  actor.animate(hunt,gesture,true)
  if(prey&&hunt.phase==='feeding'){
    hunt.hare.x=hunt.hare.z=hunt.hare.yaw=0
    prey.animate(hunt,t,true)
  }
}
