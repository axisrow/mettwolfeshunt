/** Sample the game's flat-ground joint transforms for an editable Blender file. */
import {writeFileSync,mkdirSync} from 'node:fs'
import {Color,Quaternion,Vector3} from 'three'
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
  // The opossum only enters a hunt through an explicit roster.
  const h=new Hunt(forest,5,'normal',kind==='opossum'?['opossum']:undefined)
  const actor=new Creature(kind)
  const actions=actionsFor(kind)
  // Match the exact skinned muzzle and UV landmarks of the game. The
  // sculpt and the engine agree on vertex order in the high detail skin.
  const {position,faceUV}=actor.detailed.attributes
  const mask=[]
  for(let i=0;i<position.count;i++){
    if(!faceUV.getZ(i))continue
    mask.push([i,position.getX(i),position.getY(i),position.getZ(i),
      faceUV.getX(i),faceUV.getY(i),faceUV.getZ(i)])
  }
  // The lens, nose, vibrissae and foot details are rigid meshes attached
  // to a joint. Store their actual geometry, including the iris colours.
  const details=[]
  for(const [joint,bone] of actor.bones.entries())for(const mesh of bone.children){
    if(!mesh.isMesh)continue
    mesh.updateMatrix()
    const {position:p,color}=mesh.geometry.attributes
    const points=[],pigment=[],faces=[],tint=new Color(),v=new Vector3()
    for(let i=0;i<p.count;i++){
      points.push(v.fromBufferAttribute(p,i).applyMatrix4(mesh.matrix).add(actor.rest[joint]).toArray())
      tint.copy(mesh.material.color)
      if(color)tint.multiply(new Color(color.getX(i),color.getY(i),color.getZ(i)))
      pigment.push([...tint.toArray(),1])
    }
    const ix=mesh.geometry.index.array
    for(let j=0;j<ix.length;j+=3)faces.push([ix[j],ix[j+1],ix[j+2]])
    details.push({name:mesh.name||(joint===4?'Whiskers':'Foot'),joint,points,faces,pigment,
      roughness:mesh.material.roughness})
  }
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
  actors[kind]={motions,mask,details,vertices:position.count}
}
mkdirSync('work',{recursive:true})
writeFileSync('work/pose-keys.json',JSON.stringify({fps,actors}))
console.log('Записано движений',species.reduce((sum,k)=>sum+actors[k].motions.length,0))
