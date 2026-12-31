import {maps,fadeMaps} from './assets.ts'
import * as T from 'three'
import {type Hunt} from './hunt.ts'
import {species,type PreyKind,fauna} from './fauna.ts'
import {smooth,dist} from './math.ts'
import {type Forest, ground} from './terrain.ts'
import {Landscape,type Quality} from './landscape.ts'
import {Creature} from './animal.ts'
import {Weather} from './effects.ts'
import {Optics} from './optics.ts'
import {PlantedMarks} from './prints.ts'
import {Departure} from './braking.ts'

import {FollowCamera} from './camera.ts'

export class View extends FollowCamera {
  canvas:HTMLCanvasElement
  renderer:T.WebGLRenderer
  scene=new T.Scene()
  land:Landscape
  sky:Weather
  wolf:Creature
  actors:Record<PreyKind,Creature>
  elapsed=0
  quality:Quality
  private lens?:Optics
  private marks=new PlantedMarks()
  cpu=false
  private mobile:boolean
  constructor(canvas:HTMLCanvasElement,forest:Forest,quality:Quality,mobile=false){
    super()
    this.mobile=mobile
    this.reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
    this.canvas=canvas
    this.renderer=new T.WebGLRenderer({canvas,antialias:quality!=='low',powerPreference:'high-performance',alpha:false})
    const gl=this.renderer.getContext()
    const info=gl.getExtension('WEBGL_debug_renderer_info')
    this.cpu=!!(info&&/swiftshader|llvmpipe|software renderer/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)))
    this.renderer.shadowMap.enabled=true
    this.renderer.shadowMap.type=T.PCFShadowMap
    this.land=new Landscape(this.scene,forest,quality)
    this.sky=new Weather(this.scene)
    this.wolf=new Creature()
    this.wolf.leave=new Departure()
    // Every animal the game can draw is built once. A hunt shows its own roster.
    this.actors=Object.fromEntries(species.slice(1).map(k=>[k,new Creature(k)])) as Record<PreyKind,Creature>
    this.scene.add(this.wolf.group,...Object.values(this.actors).map(a=>a.group))
    for(const animal of [this.wolf,...Object.values(this.actors)]){
      const reflected=new T.SkinnedMesh(animal.basic,animal.fast)
      reflected.bind(animal.mesh.skeleton,animal.mesh.bindMatrix)
      reflected.layers.set(1)
      reflected.frustumCulled=false
      animal.group.add(reflected)
    }
    this.quality=quality
    this.adjust(quality)
  }
  adjust(quality:Quality){
    this.quality=quality
    this.land.settings=quality
    this.land.daylight.quality(quality)
    if(quality==='high')this.lens??=new Optics(this.renderer)
    else if(this.lens){this.lens.dispose();this.lens=undefined}
    this.wolf.setLow(quality==='low')
    for(const a of Object.values(this.actors))a.setLow(quality==='low')
    for(const tex of Object.values(maps)){tex.anisotropy=quality==='high'?4:1;tex.needsUpdate=true}
    this.wolf.fur.visible=quality!=='low'
    for(const a of Object.values(this.actors))a.fur.visible=quality==='high'
    this.sky.tracks.deformed=quality!=='low'
    this.sky.spray.enabled=quality!=='low'
    this.sky.blood.detail(quality)
    this.sky.snow.geometry.setDrawRange(0,quality==='low'?960:quality==='medium'?2100:3300)
    this.resize()
  }
  resize(){
    const w=innerWidth,h=innerHeight
    // At 3x pixel density a modest phone can cost more than a Full HD PC.
    // Scale only the 3D canvas. Labels and controls stay at native resolution.
    const cap=this.quality==='high'?2_890_000:
      this.quality==='medium'?(this.mobile?960_000:1_410_000):
      this.cpu?179_200:this.mobile?480_000:751_000
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,Math.sqrt(cap/w/h)))
    this.renderer.setSize(w,h,false)
    this.setViewport(w,h)
    // The horizontal culling angle changes even if the player stands still.
    this.land.last.z=999
  }
  restart(){
    this.resetCamera()
    this.elapsed=0
    this.sky.breath.fill(0)
    this.sky.spray.reset()
    this.sky.blood.reset()
    this.wolf.leave?.reset()
    for(const animal of [this.wolf,...Object.values(this.actors)])animal.gore.value.set(0,0,0,0)
    this.marks.reset()
    this.sky.nextBreath=this.sky.clock+.1
    this.sky.puff.geometry.attributes.position.needsUpdate=true
  }
  draw(h:Hunt,dt:number,focus?:PreyKind){
    fadeMaps(dt)
    this.elapsed=h.simTime
    this.wolf.animate(h,this.elapsed)
    // Animals outside the current roster stay hidden between hunts.
    for(const kind of Object.keys(this.actors) as PreyKind[]){
      const quarry=h.animals[kind],creature=this.actors[kind]
      if(!quarry){creature.group.visible=false;continue}
      const gap=dist(quarry,h.wolf)
      creature.group.visible=kind===focus||gap<(this.quality==='low'?53:88)
      if(!creature.group.visible)continue
      const far=gap>=(this.quality==='high'?32:18)
      const low=this.quality==='low'||far
      if(low!==(creature.mesh.geometry===creature.basic))creature.setLow(low)
      creature.fur.visible=this.quality==='high'&&!far
      creature.animate(h,this.elapsed)
    }
    this.moveCamera(h,dt)
    // Thin only the foliage between the camera and a nearby quarry.
    // Trunks, boulders and the physical conditions for a strike stay solid.
    const a=h.quarry,spec=fauna[a.kind]
    this.land.prey.set(a.x,ground(a.x,a.z)+a.lift+spec.body*.53,a.z,
      (.34+.73*spec.body)*smooth(12,6,h.gap))
    const trail=this.marks.update(h,this.wolf)
    const center=(focus?this.actors[focus]:this.wolf).group.position
    this.land.update(this.camera,center,this.angle,this.elapsed,trail)
    // Which flank of the wolf the camera looks from: +1 its right, -1 its left.
    const side=-Math.sign(Math.sin(this.angle-h.wolf.yaw))||1
    this.sky.update(h,this.wolf,this.actors,dt*h.timeScale,this.canvas.height,trail,side)
    this.land.mirror.draw(this.renderer,this.scene,this.camera,center,this.land.sky,this.quality==='high')
    if(this.lens)this.lens.render(this.renderer,this.scene,this.camera,this.land.daylight,this.distance+.22,smooth(.3,2.6,h.finishTime))
    else this.renderer.render(this.scene,this.camera)
  }
}
