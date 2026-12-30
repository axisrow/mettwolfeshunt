import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import '../tools/actors.mjs'
import {species} from '../src/fauna.ts'
import {Creature} from '../src/animal.ts'
import {Hunt} from '../src/hunt.ts'
import {Forest} from '../src/terrain.ts'
import {sampleAction,actionsFor} from '../art/clips.ts'
const forest=new Forest()
const names=('Pelvis Lumbar Thorax Neck Skull Jaw Ear.L Ear.R TailBase TailMid TailTip '+
 'Scapula.L Humerus.L Radius.L Carpus.L Forepaw.L Scapula.R Humerus.R Radius.R Carpus.R Forepaw.R '+
 'Femur.L Tibia.L Tarsus.L Hindpaw.L Femur.R Tibia.R Tarsus.R Hindpaw.R').split(' ')

// The opossum has no editable Blender source yet; the five others round-trip.
for(const kind of species.filter(k=>k!=='opossum')){
  const user=kind[0].toUpperCase()+kind.slice(1)
  test(user+' glTF roundtrip preserves 29 joint positions in every exported action',async()=>{
    // Use Three's real parser, skeleton and animation mixer. Node has no canvas.
    const loader=new GLTFLoader()
    loader.register(parser=>({
      name:'EXT_texture_webp',
      loadTexture:async id=>{
        const json=parser.json
        const src=json.textures[id]
        const img=json.images[src.source??src.extensions.EXT_texture_webp.source]
        assert.ok(img.bufferView>=0)
        assert.ok(json.bufferViews[img.bufferView].byteLength>10_000)
        assert.match(img.mimeType,/^image\/(webp|jpeg|png)$/)
        return new T.Texture()
      }
    }))
    const file=readFileSync('art/'+user+'.glb')
    const data=file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength)
    const glb=await loader.parseAsync(data,'')
    const {animations,scene}=glb
    const h=new Hunt(forest,5)
    const actor=new Creature(kind)
    const joints=names.map(n=>scene.getObjectByName(T.PropertyBinding.sanitizeNodeName(n)))
    assert.ok(joints.every(b=>b?.isBone))
    const rigid=[],body=[]
    scene.traverse(m=>{
      if(!m.isSkinnedMesh)return
      if(m.material.map)body.push(m)
      else rigid.push(m)
    })
    assert.equal(body.length,2,user+' coat and facial UV chart')
    assert.equal(body.reduce((sum,m)=>sum+m.geometry.index.count,0),actor.detailed.index.count)
    const parts=actor.bones.flatMap((b,joint)=>b.children.filter(m=>m.isMesh).map(mesh=>({mesh,joint})))
    assert.equal(rigid.length,parts.length,user+' features and foot details')
    const ref=new T.Vector3(),out=new T.Vector3()
    for(const {mesh,joint} of parts){
      const feature=mesh.name||(joint===4?'Whiskers':'Foot')
      const name=kind+'Skeleton '+names[joint]+' '+feature
      const part=rigid.find(m=>m.material.name===name)
      assert.ok(part,name)
      const {geometry:g}=part
      const {color,position,skinWeight,skinIndex}=g.attributes
      assert.ok(part.material.vertexColors&&color,name+' pigment')
      assert.equal(g.index.count,mesh.geometry.index.count,name+' triangles')
      const bounds=new T.Box3()
      for(let i=0;i<position.count;i++){
        assert.ok(skinWeight.getX(i)>.999)
        assert.equal(part.skeleton.bones[skinIndex.getX(i)],joints[joint])
        bounds.expandByPoint(out.fromBufferAttribute(position,i))
      }
      mesh.geometry.computeBoundingBox()
      mesh.updateMatrix()
      const original=mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrix)
      for(const key of ['min','max']){
        ref.copy(original[key]).add(actor.rest[joint])
        assert.ok(bounds[key].distanceTo(ref)<.00001,name+' bound '+key)
      }
    }
    const actions=actionsFor(kind)
    assert.equal(animations.length,actions.length)
    const mixer=new T.AnimationMixer(scene)
    const pin=new T.Vector3(),position=new T.Vector3()
    for(const [id,spec] of actions.entries()){
      const clip=animations.find(a=>a.name.endsWith(' · '+spec.name))
      assert.ok(clip,spec.name+' is missing')
      assert.ok(Math.abs(clip.duration-spec.seconds)<.009)
      const action=mixer.clipAction(clip)
      action.setLoop(T.LoopOnce,1)
      action.clampWhenFinished=true
      action.play()
      let worst=0
      const frames=Math.round(clip.duration*60)
      for(let f=0;f<=frames;f++){
        const phase=f/frames
        sampleAction(h,actor,phase,id)
        mixer.setTime(phase*clip.duration)
        scene.updateMatrixWorld(true)
        for(let i=0;i<29;i++){
          position.setFromMatrixPosition(joints[i].matrixWorld)
          pin.setFromMatrixPosition(actor.bones[i].matrixWorld)
          worst=Math.max(worst,pin.distanceTo(position))
        }
      }
      assert.ok(worst<.00005,clip.name+' error '+worst+' m')
      mixer.stopAllAction()
    }
  })
}
