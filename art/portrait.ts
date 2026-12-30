/** Menu portraits: the game's own animal with its coat, fur, eyes and whiskers,
 * cut out of a transparent 608 × 380 frame. The muzzle points to screen right
 * and the feet stand near the lower edge, as in the four older portraits.
 * tools/portrait.mjs renders this page and keeps the picture.
 */
import * as T from 'three'
import {Creature} from '../src/animal.ts'
import {prepareMaps} from '../src/assets.ts'
import {type Species} from '../src/fauna.ts'
import {Hunt} from '../src/hunt.ts'
import {Forest} from '../src/terrain.ts'
import {actionsFor,sampleAction} from './clips.ts'

declare global {
  interface Window {
    kinds:Species[]
    portraits?:Record<string,string>
    portraitError?:string
  }
}

const [width,height]=[608,380]
// The animal is turned towards the camera to show its front quarters and is
// seen from slightly above. The phase picks a frame of an action, by default its
// rest; the opossum is shown alert, because at rest it lowers its muzzle to the
// ground. The four older portraits were drawn before this script existed.
const shots:Partial<Record<Species,{turn:number,pitch:number,phase:number,action?:number}>>={
  opossum:{turn:.65,pitch:.12,phase:.4,action:1}
}
// Free space around the animal, in pixels of the frame.
const margin={side:28,bottom:20,top:24}
const frame=document.createElement('canvas')
frame.width=width
frame.height=height
const paper=frame.getContext('2d')!

async function render(kinds:Species[]){
  await prepareMaps()
  const view=new T.WebGLRenderer({antialias:true,alpha:true})
  // Twice the resolution of the frame. The paper below resolves the edges.
  view.setPixelRatio(2)
  view.setSize(width,height,false)
  view.setClearColor(0,0)
  const scene=new T.Scene()
  // The light rig of the motion viewer: a warm key, a cooler fill and a sky.
  const key=new T.DirectionalLight(0xffefd4,2.38)
  key.position.set(6,7,-4)
  const fill=new T.DirectionalLight(0xffdfae,2.33)
  fill.position.set(-5,3,2)
  scene.add(key,fill,new T.HemisphereLight(0xf6faff,0xd3e0ff,1.66))
  const camera=new T.OrthographicCamera(-1,1,1,-1,.1,120)
  const forest=new Forest()
  const out:Record<string,string>={}
  for(const kind of kinds){
    const shot=shots[kind]
    if(!shot)throw new Error('No portrait shot for '+kind)
    const stage=new T.Group()
    const actor=new Creature(kind)
    stage.add(actor.group)
    scene.add(stage)
    // The opossum only enters a hunt through an explicit roster.
    const hunt=new Hunt(forest,5,'normal',kind==='opossum'?[kind]:undefined)
    // The last action of every quarry is its rest.
    sampleAction(hunt,actor,shot.phase,shot.action??actionsFor(kind).length-1)
    stage.rotation.y=-shot.turn
    stage.updateMatrixWorld(true)
    // The renderer updates a skeleton lazily, on its first pass.
    actor.mesh.skeleton.update()
    camera.position.set(Math.cos(shot.pitch),Math.sin(shot.pitch),0).multiplyScalar(60)
    camera.lookAt(0,0,0)
    camera.updateMatrixWorld()
    // Frame the animal that is actually posed, hair tips included, so that no
    // ear or tail is cut off, whatever the species or the shot.
    const box=new T.Box3()
    const point=new T.Vector3()
    for(const mesh of [actor.mesh,actor.fur]){
      const {position}=mesh.geometry.attributes,{count}=mesh.geometry.drawRange
      const end=Number.isFinite(count)?count:position.count
      for(let i=0;i<end;i++){
        mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
        box.expandByPoint(point)
      }
    }
    // Eyes, nose and whiskers are rigid parts that ride on the skull.
    actor.group.traverse(node=>{
      if(!(node instanceof T.Mesh)||node instanceof T.SkinnedMesh||!node.visible)return
      if(!node.geometry.boundingBox)node.geometry.computeBoundingBox()
      const {min,max}=node.geometry.boundingBox!
      for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z])
        box.expandByPoint(point.set(x,y,z).applyMatrix4(node.matrixWorld).applyMatrix4(camera.matrixWorldInverse))
    })
    // World units per pixel: the whole animal inside the margins, centred from
    // side to side and standing on one line near the lower edge.
    const perPixel=Math.max((box.max.x-box.min.x)/(width-2*margin.side),(box.max.y-box.min.y)/(height-margin.top-margin.bottom))
    const across=width*perPixel,up=height*perPixel
    camera.left=(box.min.x+box.max.x-across)/2
    camera.right=camera.left+across
    camera.bottom=box.min.y-margin.bottom*perPixel
    camera.top=camera.bottom+up
    camera.updateProjectionMatrix()
    view.render(scene,camera)
    paper.clearRect(0,0,width,height)
    paper.imageSmoothingQuality='high'
    paper.drawImage(view.domElement,0,0,width,height)
    out[kind]=frame.toDataURL('image/webp',.9)
    scene.remove(stage)
  }
  view.dispose()
  return out
}

render(window.kinds).then(images=>{window.portraits=images},error=>{window.portraitError=String(error?.stack??error)})
