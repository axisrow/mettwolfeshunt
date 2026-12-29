/** Sample the game's flat-ground joint transforms for an editable Blender file. */
import * as T from 'three'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {maps} from '../src/assets.ts'
import {Creature} from '../src/animal.ts'
import {Hunt} from '../src/hunt.ts'
import {Forest} from '../src/terrain.ts'
import {sampleAction,wolfActions,hareActions} from '../art/clips.ts'
const inputs=['gaits.motion','wolf.skin','hare.skin','wolf-low.skin','hare-low.skin']
globalThis.window={data:Object.fromEntries(inputs.map(k=>[k,readFileSync('assets/'+k).toString('base64')]))}
maps.hare=new T.Texture()
maps.pelt=new T.Texture()
const forest=new Forest(),fps=60
const actors={}
for(const hare of [false,true]){
  const h=new Hunt(forest,5)
  const actor=new Creature(hare)
  const actions=hare?hareActions:wolfActions
  const head=actor.bones[4]
  const face=head.children.map(m=>({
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
      const points=actor.bones.map(b=>[...b.position.clone().add(actor.group.position).toArray(),...b.quaternion.toArray()])
      keys.push({frame:1+i/subdivisions,points})
    }
    return {name:(hare?'Заяц · ':'Волк · ')+action.name,loop:action.loop,count,keys}
  })
  actors[hare?'hare':'wolf']={motions,face}
}
mkdirSync('work',{recursive:true})
writeFileSync('work/pose-keys.json',JSON.stringify({fps,actors}))
console.log('Записано движений',actors.hare.motions.length+actors.wolf.motions.length)
