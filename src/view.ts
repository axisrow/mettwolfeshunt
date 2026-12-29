import {maps,fadeMaps} from './assets.ts'
import * as T from 'three'
import {type Hunt} from './hunt.ts'
import {preyKinds,type PreyKind,fauna} from './fauna.ts'
import {delta,offset,clamp,smooth,mix,damp,dist} from './math.ts'
import {type Forest, ground} from './terrain.ts'
import {Landscape,type Quality} from './landscape.ts'
import {Creature} from './animal.ts'
import {Weather} from './effects.ts'
import {Optics} from './optics.ts'

export class View {
  canvas:HTMLCanvasElement
  renderer:T.WebGLRenderer
  scene=new T.Scene()
  camera=new T.PerspectiveCamera(54,1,.047,300)
  land:Landscape
  sky:Weather
  wolf:Creature
  actors:Record<PreyKind,Creature>
  angle=0
  zoom=0
  orbit=0
  pitch=0
  retain=0
  elapsed=0
  endAngle?:number
  altitude=0
  distance=3
  chaseSpeed=0
  quality:Quality
  private lens?:Optics
  ready=false
  cpu=false
  constructor(canvas:HTMLCanvasElement,forest:Forest,quality:Quality){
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
    this.actors=Object.fromEntries(preyKinds.map(k=>[k,new Creature(k)])) as Record<PreyKind,Creature>
    this.scene.add(this.wolf.group,...preyKinds.map(k=>this.actors[k].group))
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
    this.land.last.z=999
    this.wolf.fur.visible=quality!=='low'
    for(const a of Object.values(this.actors))a.fur.visible=quality==='high'
    this.sky.tracks.deformed=quality!=='low'
    this.sky.spray.enabled=quality!=='low'
    this.sky.snow.geometry.setDrawRange(0,quality==='low'?960:quality==='medium'?2100:3300)
    this.resize()
  }
  resize(){
    const w=innerWidth,h=innerHeight
    const cap=this.quality==='high'?2_890_000:this.quality==='medium'?1_410_000:this.cpu?179_200:751_000
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,Math.sqrt(cap/w/h)))
    this.renderer.setSize(w,h,false)
    this.camera.aspect=w/h
    this.camera.updateProjectionMatrix()
  }
  restart(){
    this.angle=this.zoom=this.orbit=this.pitch=this.retain=this.elapsed=0
    this.endAngle=undefined
    this.ready=false
    this.sky.breath.fill(0)
    this.sky.spray.reset()
    this.sky.nextBreath=this.sky.clock+.1
    this.sky.puff.geometry.attributes.position.needsUpdate=true
  }
  private chooseSide(h:Hunt){
    // Choose the side with a clear view of both the shoulders and the muzzle.
    // Keep this choice through the whole shot to avoid a flip halfway through.
    const w=h.contact?.stop??h.wolf
    const sight=offset(w,w.yaw,.66)
    let best=-Infinity,angle=1.38
    for(const turn of [1.38,-1.38,1.12,-1.12,1.62,-1.62,.89,-.89,1.86,-1.86]){
      let score=1.1-.65*Math.abs(Math.abs(turn)-1.38)
      const direction=w.yaw+turn
      const camera=offset(w,direction,-4.98)
      if(!h.forest.clear(w,camera,.24))score-=6
      if(!h.forest.clear(sight,camera,.13))score-=3.9
      if(!h.forest.clear(w,camera,.62))score-=1
      if(h.forest.blocked(camera.x,camera.z,.98))score-=1
      for(let j=1;j<=4;j++){
        const yaw=w.yaw+mix(.304,turn,j/5)
        if(!h.forest.clear(w,offset(w,yaw,-3.72),.22))score-=.41
      }
      if(score>best){best=score;angle=turn}
    }
    return angle
  }
  moveCamera(h:Hunt,dt:number){
    const w=h.wolf,cam=this.camera
    const end=smooth(.03,3.7,h.finishTime)
    if(h.phase==='feeding' && this.endAngle===undefined)this.endAngle=this.chooseSide(h)
    const targetSpeed=h.contact?h.contact.wolf.speed*(1-smooth(0,.72,h.finishTime)):w.speed
    this.chaseSpeed=this.ready?damp(this.chaseSpeed,targetSpeed,10,dt):targetSpeed
    const sprint=smooth(3,10,this.chaseSpeed)
    const narrow=smooth(1.35,.54,cam.aspect)
    this.retain-=dt
    if(this.retain<=0 && w.speed>0.1){
      this.orbit=damp(this.orbit,0,3.6,dt)
      this.pitch=damp(this.pitch,0,3.6,dt)
    }
    // Keep an over-the-shoulder angle near the target, so the muzzle and
    // the crest of the back do not mask it during the final strides.
    const pursuit=smooth(11,2.4,h.gap)*(1-smooth(0,.64,h.finishTime))
    const turning=smooth(.15,2.4,Math.abs(h.pivotSpeed))
    const shoulder=.304*(1-sprint)*(1-turning)+.214*sprint*pursuit
    const look=w.yaw + (this.orbit+shoulder)*(1-end)+(this.endAngle??1.38)*end
    if(!this.ready)this.angle=look
    this.angle+=delta(this.angle,look)*(1-Math.exp(-dt*mix(9,5.6,turning)))
    const yaw=this.angle
    // Reserve room for the paws above the guidance bar even at full stride.
    const guided=h.difficulty==='easy'?(1-end):0
    const distance=3.12+sprint*.62+end*1.72+this.zoom*(1-end)+narrow*(.57+end*.85)+guided*.19
    const rise=1.48+sprint*(.59+.42*pursuit)+end*.12+this.pitch*(1-end)+.28*narrow
    const focus=offset(w,w.yaw,1.53+1.6*sprint-end*.91)
    const h0=ground(w.x,w.z)
    const goal=h0+.65+clamp((ground(focus.x,focus.z)-h0)*.62,-.51,.51)
    this.altitude=this.ready?damp(this.altitude,goal,10,dt):goal
    // Keep tree trunks and tall rocks out of the follow camera's viewing ray.
    let safe=distance
    for(let d=.55;d<=distance;d+=.16){
      const p=offset(w,yaw,-d)
      let hit=false
      h.forest.near(p.x,p.z,b=>{
        if((b.kind==='tree'||b.h>1.16)&&dist(b,p)<b.r+.235)hit=true
      })
      if(hit){safe=Math.max(1.04,d-.32);break}
    }
    this.distance=!this.ready||this.distance>safe?safe:damp(this.distance,safe,4,dt)
    const to=offset(w,yaw,-this.distance)
    const limit=ground(to.x,to.z)+.49
    const adjust=smooth(2.4,.94,this.distance)
    cam.position.set(to.x,Math.max(limit,this.altitude+rise-.65+adjust*.31),to.z)
    const behind=smooth(1.1,2.4,this.distance)
    const shift=smooth(3.55,5.08,h.finishTime)*(1-narrow)
    const track=offset(w,yaw,(1.93+1.15*sprint)*(1-end)*behind+.19*end,
      .142*(1-sprint)*(1-end)-shift*cam.aspect*.38)
    const margin=guided*(.185+.28*smooth(720,350,innerHeight)+.14*narrow)
    cam.lookAt(track.x,this.altitude-.19+this.pitch*.14*(1-end)+.06*sprint-margin,track.z)
    const fov=50+6.6*sprint+adjust*6.7+4*narrow-10*end
    cam.fov=this.ready?damp(cam.fov,fov,6,dt):fov
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    this.ready=true
  }
  private pin=new T.Vector3()
  marker(h:Hunt){
    const a=h.quarry
    const y=ground(a.x,a.z)+fauna[a.kind].body+.35+a.lift
    return this.pin.set(a.x,y,a.z).project(this.camera)
  }
  draw(h:Hunt,dt:number){
    fadeMaps(dt)
    this.elapsed=h.simTime
    this.wolf.animate(h,this.elapsed)
    for(const kind of preyKinds){
      const creature=this.actors[kind]
      const gap=dist(h.animals[kind],h.wolf)
      creature.group.visible=gap<(this.quality==='low'?53:88)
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
    this.land.update(this.camera,this.wolf.group.position,this.angle,this.elapsed,h.trail)
    this.sky.update(h,this.wolf,this.actors,dt*h.timeScale,this.canvas.height)
    this.land.mirror.draw(this.renderer,this.scene,this.camera,this.wolf.group.position,this.land.sky,this.quality==='high')
    if(this.lens)this.lens.render(this.renderer,this.scene,this.camera,this.land.daylight,this.distance+.22,smooth(.3,2.6,h.finishTime))
    else this.renderer.render(this.scene,this.camera)
  }
}
