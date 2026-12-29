import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {maps} from '../src/assets.ts'
import {Creature} from '../src/animal.ts'
import {Hunt} from '../src/hunt.ts'
import {Forest} from '../src/terrain.ts'
import {sampleAction,wolfActions,hareActions} from '../art/clips.ts'
const inputs=['gaits.motion','wolf.skin','hare.skin','wolf-low.skin','hare-low.skin']
globalThis.window={data:Object.fromEntries(inputs.map(k=>[k,readFileSync('assets/'+k).toString('base64')]))}
maps.hare=new T.Texture()
maps.pelt=new T.Texture()
const forest=new Forest()
const names=('Pelvis Lumbar Thorax Neck Skull Jaw Ear.L Ear.R TailBase TailMid TailTip '+
 'Scapula.L Humerus.L Radius.L Carpus.L Forepaw.L Scapula.R Humerus.R Radius.R Carpus.R Forepaw.R '+
 'Femur.L Tibia.L Tarsus.L Hindpaw.L Femur.R Tibia.R Tarsus.R Hindpaw.R').split(' ')

for(const user of ['Wolf','Hare']){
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
    const hare=user==='Hare'
    const actor=new Creature(hare)
    const joints=names.map(n=>scene.getObjectByName(T.PropertyBinding.sanitizeNodeName(n)))
    assert.ok(joints.every(b=>b?.isBone))
    const actions=hare?hareActions:wolfActions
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
