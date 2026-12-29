/** Sample the game's flat-ground joint transforms for an editable Blender file. */
import {writeFileSync,mkdirSync} from 'node:fs'
import {Quaternion,Vector3} from 'three'
import './actors.mjs'
import {species} from '../src/fauna.ts'
import {Creature} from '../src/animal.ts'
import {Hunt} from '../src/hunt.ts'
import {Forest} from '../src/terrain.ts'
import {sampleAction,actionsFor,actorNames} from '../art/clips.ts'
const forest=new Forest(),fps=60
const actors={}
const world=new Vector3(),rotation=new Quaternion()
for(const kind of species){
  const h=new Hunt(forest,5)
  const actor=new Creature(kind)
  const actions=actionsFor(kind)
  const head=actor.bones[4]
  const face=head.children.filter(m=>m.geometry?.type==='SphereGeometry').map(m=>({
    color:m.material.color.toArray(),
    scale:m.scale.toArray(),
    offset:m.position.clone().add(actor.rest[4]).toArray()
  }))
  const motions=actions.map((action,id)=>{
    const count=Math.round(action.seconds*fps)
    const subdivisions=Math.ceil(56/count)
    const keys=[]
    for(let i=0;i<=count*subdivisions;i++){
      sampleAction(h,actor,i/(count*subdivisions),id)
      const points=actor.bones.map(b=>[
        ...world.setFromMatrixPosition(b.matrixWorld).toArray(),
        ...rotation.multiplyQuaternions(actor.group.quaternion,b.quaternion).toArray()
      ])
      keys.push({frame:1+i/subdivisions,points})
    }
    return {name:actorNames[kind]+' · '+action.name,loop:action.loop,count,keys}
  })
  actors[kind]={motions,face}
}
mkdirSync('work',{recursive:true})
writeFileSync('work/pose-keys.json',JSON.stringify({fps,actors}))
console.log('Записано движений',species.reduce((sum,k)=>sum+actors[k].motions.length,0))
