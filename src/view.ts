import {maps} from './assets.ts'
import * as T from 'three'
import {type Hunt,type Paw} from './hunt.ts'
import {type Point, bearing,delta,offset,clamp,smooth,mix,damp,dist} from './math.ts'
import {type Forest, ground} from './terrain.ts'
import {Landscape,type Quality} from './landscape.ts'
import {Creature} from './animal.ts'
import {Weather} from './effects.ts'

export class View {
  canvas:HTMLCanvasElement
  renderer:T.WebGLRenderer
  scene=new T.Scene()
  camera=new T.PerspectiveCamera(54,1,.047,300)
  land:Landscape
  sky:Weather
  wolf:Creature
  hare:Creature
  angle=0
  zoom=0
  orbit=0
  pitch=0
  retain=0
  elapsed=0
  yaw=0
  altitude=0
  distance=3
  quality:Quality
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
    this.hare=new Creature(true)
    this.scene.add(this.wolf.group,this.hare.group)
    this.quality=quality
    this.adjust(quality)
  }
  adjust(quality:Quality){
    this.quality=quality
    this.land.settings=quality
    this.wolf.setLow(quality==='low')
    this.hare.setLow(quality==='low')
    for(const tex of Object.values(maps)){tex.anisotropy=quality==='high'?4:1;tex.needsUpdate=true}
    this.land.last.z=999
    this.wolf.fur.visible=quality!=='low'
    this.hare.fur.visible=quality==='high'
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
    this.ready=false
    this.sky.breath.fill(0)
    this.sky.nextBreath=this.sky.clock+.1
    this.sky.puff.geometry.attributes.position.needsUpdate=true
  }
  moveCamera(h:Hunt,dt:number){
    const w=h.wolf,cam=this.camera
    const end=smooth(.03,3.8,h.finishTime)
    const sprint=smooth(3,10,w.speed)
    const narrow=smooth(1.35,.54,cam.aspect)
    this.retain-=dt
    if(this.retain<=0 && w.speed>0.1){
      this.orbit=damp(this.orbit,0,3.6,dt)
      this.pitch=damp(this.pitch,0,3.6,dt)
    }
    const look=w.yaw + (this.orbit+ .185*(1-sprint))*(1-end)+1.2*end
    if(!this.ready)this.angle=look
    this.angle+=delta(this.angle,look)*(1-Math.exp(-dt*9))
    const yaw=this.angle
    const distance=2.86+sprint*.75+end*2.85+this.zoom+narrow*.57
    const rise=1.48+sprint*.43+end*.36+this.pitch+.28*narrow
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
    const track=offset(w,yaw,(1.93+1.39*sprint)*(1-end)+.19*end, .142*(1-sprint))
    cam.lookAt(track.x,this.altitude-.19+this.pitch*.14+.06*sprint,track.z)
    cam.fov=damp(cam.fov,50+6.6*sprint+adjust*6.7+4*narrow-10*end,6,dt)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    this.ready=true
  }
  draw(h:Hunt,dt:number){
    this.elapsed+=dt
    this.wolf.animate(h,this.elapsed)
    this.hare.animate(h,this.elapsed)
    this.hare.group.visible=h.gap<(this.quality==='low'?46:86)
    this.moveCamera(h,dt)
    this.land.update(this.camera,this.wolf.group.position,this.angle)
    this.sky.update(h,this.wolf,this.hare,dt,this.canvas.height)
    this.renderer.render(this.scene,this.camera)
  }
}
