import * as T from 'three'
import {brakeTime,brakeProgress,type Hunt} from './hunt.ts'
import {fauna} from './fauna.ts'
import {delta,dist,offset,clamp,smooth,mix,damp,bearing,tau} from './math.ts'
import {ground} from './terrain.ts'

// Takes only simulation state and time, so camera motion and framing can
// also be replayed and measured without a GPU.
export class FollowCamera {
  camera=new T.PerspectiveCamera(54,1,.047,300)
  ready=false
  viewportHeight=1080
  private reframe=false
  angle=0
  zoom=0
  orbit=0
  pitch=0
  retain=0
  endAngle?:number
  altitude=0
  distance=3
  chaseSpeed=0
  private side=0
  private pursuit=0
  private shoulder=0
  private bank=0
  private bob=0
  private swing=0
  // Unobstructed direction, kept apart from brief adjustments around trunks.
  private followYaw=0
  reduced=false
  setViewport(width:number,height:number){
    const aspect=width/height
    // Resizing or rotating the screen may change two rows of HUD into
    // one even during a pause, when the animation delta is zero.
    if(this.camera.aspect!==aspect||height!==this.viewportHeight)this.reframe=true
    this.viewportHeight=height
    this.camera.aspect=aspect
    this.camera.updateProjectionMatrix()
  }
  resetCamera(){
    this.angle=this.zoom=this.orbit=this.pitch=this.retain=0
    this.followYaw=this.side=this.pursuit=this.shoulder=this.bank=this.bob=this.swing=0
    this.endAngle=undefined
    this.ready=false
  }
  private chooseSide(h:Hunt){
    // Choose the side with a clear view of both the shoulders and the muzzle.
    // Keep this choice through the whole shot to avoid a flip halfway through.
    const w=h.contact?.stop??h.wolf
    const sight=offset(w,w.yaw,.66)
    let best=-Infinity,angle=1.49
    for(const turn of [1.49,-1.49,1.27,-1.27,1.69,-1.69,.99,-.99,1.92,-1.92,1.83,-1.83,1.09,-1.09,2.06,-2.06]){
      let score=1.1-.78*Math.abs(Math.abs(turn)-1.49)+.58*(this.side===Math.sign(turn)?1:0)
      // The torso falls to the left. From that side, sight along the
      // neck rather than straight down the spine of a larger animal.
      if(h.target!=='hare')
        score+=.94*fauna[h.target].body*smooth(1.17,1.89,turn)
      const direction=w.yaw+turn
      const camera=offset(w,direction,-4.15-1.08*smooth(1.35,.54,this.camera.aspect))
      if(!h.forest.clear(w,camera,.24))score-=6
      if(!h.forest.clear(sight,camera,.13))score-=3.9
      if(!h.forest.clear(w,camera,.62))score-=1
      if(h.forest.blocked(camera.x,camera.z,.98))score-=1
      // The centre line may be clear even when the lens would sit in
      // the lower crown of a spruce. Prefer room for the foreground
      // on both sides, especially if a long drooping bough points at us.
      const eyeHeight=ground(w.x,w.z)+1.33
      const dx=Math.sin(direction),dz=-Math.cos(direction)
      h.forest.near(camera.x,camera.z,b=>{
        if(b.kind!=='tree'||b.rot>5.85&&b.h>6)return
        const x=b.x-camera.x,z=b.z-camera.z
        const reach=b.h*(b.type===0?.207:b.type===2?.194:.17)
        const depth=x*dx+z*dz
        if(depth< -reach||depth>reach+2.9)return
        const height=ground(b.x,b.z)+b.high*b.h-eyeHeight-reach*.45
        const space=Math.hypot(Math.max(0,Math.abs(x*dz-z*dx)-reach),
          Math.max(0,height),Math.max(0,depth-1.65-reach))
        score-=.88*smooth(1.38,.04,space)*smooth(-reach,.67,depth)
      })
      for(let j=1;j<=4;j++){
        const yaw=w.yaw+mix(this.shoulder,turn,j/5)
        if(!h.forest.clear(w,offset(w,yaw,-3.72),.22))score-=.41
      }
      if(score>best){best=score;angle=turn}
    }
    return angle
  }
  private chaseSide(h:Hunt){
    const w=h.wolf,a=h.quarry
    if(h.gap>11&&!h.contact){this.side=0;return 1}
    if(this.side!==0)return this.side
    // Choose once on the way in, considering the next two body lengths.
    // A wide arc puts the quarry on one side of the nose throughout
    // the leap, even if the wolf has to turn in the last few strides.
    const bias=delta(w.yaw,bearing(w,a))
    let highest=-Infinity
    for(const side of [1,-1]){
      let score=side*(.21-clamp(bias,-.52,.52))
      const bearingNow=w.yaw+clamp(bias,-.24,.24)
      for(const step of [0,2.2,4.4,6.6,8.8,11]){
        const from=offset(w,bearingNow,step)
        const to=offset(from,bearingNow+side*.49,-3.87)
        if(!h.forest.clear(from,to,.29))score-=2.2
        if(!h.forest.clear(a,to,.16))score-=1.1
      }
      if(score>highest){this.side=side;highest=score}
    }
    return this.side
  }
  // Keep the entire arm clear of trunks, even when the wolf is standing
  // with its back against one. Use the actual intersection with the near
  // side of the trunk. A minimum arm length would put the eye inside it.
  private placeArm(h:Hunt,desired:number,length:number,rise:number,dt:number){
    const w=h.wolf,base=ground(w.x,w.z)
    const obstacles:{x:number,z:number,r:number,d:number,tall:boolean}[]=[]
    h.forest.near(w.x,w.z,b=>{
      const x=b.x-w.x,z=b.z-w.z,d=Math.hypot(x,z)
      if(d>length+b.r+.99)return
      if(b.kind!=='tree'){
        const height=ground(b.x,b.z)+b.h-base
        if(height<.54+Math.max(0,d-b.r)*(rise-.63)/length)return
      }
      obstacles.push({x,z,r:b.r+.146,d,tall:b.kind==='tree'||b.h>1.3})
    })
    // Choose a clear shoulder before the view is blocked. Penalize changing
    // sides more than holding a small deflection for another couple of steps.
    const forward=Math.min(2.42,w.speed*h.timeScale*.26)
    const projected=Math.min(1.48,forward)
    const span=(angle:number,soft=false,future=0,tallOnly=false,travelYaw=w.yaw)=>{
      const c=Math.cos(angle),s=Math.sin(angle)
      const dx=future*Math.sin(travelYaw),dz=-future*Math.cos(travelYaw)
      let safe=length+(soft?.57:0)
      for(const b of obstacles){
        if(tallOnly&&!b.tall)continue
        const x=b.x-dx,z=b.z-dz
        const along=z*c-x*s
        if(along<=0)continue
        const across=x*c+z*s
        const radius=soft?Math.min((future?Math.hypot(x,z):b.d)-.022,b.r+.35):b.r
        const inner=radius*radius-across*across
        if(inner>0)safe=Math.min(safe,along-Math.sqrt(inner))
      }
      return Math.max(.002,safe)
    }
    let best=0
    const guided=this.pursuit*(1-smooth(.06,.9,h.finishTime))
    const close=smooth(5.53,3.42,h.gap)
    // At rest the selected end angle has already been checked for a clear
    // line of sight. Release the extra margin for obstacles behind the eye.
    const ending=smooth(.3,1.54,h.finishTime)
    if(obstacles.length&&(Math.abs(this.swing)>.001||span(desired,true)<length+.56||
        projected&&span(desired,true,projected)<length+.56)){
      let lowest=Infinity
      for(let j=-9;j<=9;j++){
        const turn=.066*j
        const loss=mix(length+.57-span(desired+turn,true),length-span(desired+turn),ending)
        const future=projected?length+.57-span(desired+turn,true,projected):0
        const hidden=Math.max(0,-this.side*turn-.09)*guided*(1+1.31*close)
        const cost=loss*.46+future*.32+hidden*7.9+turn*turn*1.35+(turn-this.swing)**2*(2.7-2.54*ending)
        if(cost<lowest){lowest=cost;best=turn}
      }
    }
    const turn=this.ready?damp(this.swing,best,12,dt):best
    this.swing+=clamp(turn-this.swing,-2.36*dt,2.36*dt)
    if(!this.ready)this.swing=best
    this.followYaw=desired
    const reset=!this.ready||this.reframe
    const target=desired+this.swing
    const pan=5.6*dt
    let yaw=reset?target:this.angle+clamp(delta(this.angle,target),-pan,pan)
    let safe=span(yaw)
    const future=forward?Math.min(span(yaw,true,forward)+1.08,span(yaw,true,forward*.45)+.41):length
    const soft=Math.max(.56,Math.min(span(yaw,true),future))
    const limit=mix(Math.min(length,soft),safe,ending)
    const restricted=smooth(.14,.28,-this.side*this.swing)*guided*close
    const smoothed=damp(this.distance,limit,limit<this.distance?13:4.9*(1-.82*restricted),dt)
    if(reset){this.distance=safe;return yaw}
    // A tangent sightline can become obstructed between adjacent frames.
    // First limit travel along the arm. For low rocks and young spruce the
    // eye can pass above them (the height check in moveCamera still applies).
    // For tall obstacles search the angular interval swept in this frame.
    // If trapped, the near face of the trunk still takes precedence.
    const velocity=w.speed*h.timeScale
    const speed=6.75+.39*velocity
    const floor=this.distance-speed*dt
    let goal=Math.min(safe,smoothed)
    // At a gallop the trunk just beside the muzzle can be directly
    // behind the wolf in half a second. Start closing in while there
    // is still room to move, before the next change of shoulder.
    const stop=h.finishTime<brakeTime?h.contact?.stop:undefined
    if(obstacles.length&&(forward>.03||stop)){
      const look=stop?dist(w,stop):Math.min(3.2,velocity*.56)
      const direction=stop?bearing(w,stop):w.yaw
      for(let j=1;j<=6;j++){
        // Sample more densely near the moving wolf. Once the paws touch
        // down, the remaining travel follows the fixed braking curve.
        const t=j/6
        const ahead=look*(stop?brakeProgress(t):t*t)
        const reach=span(yaw,false,ahead,true,direction)
        if(reach>=length)continue
        const seconds=stop?(brakeTime-h.finishTime)*t:ahead/velocity
        goal=Math.min(goal,Math.max(.22,reach)+seconds*speed*.42)
      }
    }
    if(safe<floor)safe=span(yaw,false,0,true)
    if(safe<floor){
      const arc=delta(this.angle,yaw)
      const search=(turn:number)=>{
        const cur=this.angle+turn
        const reach=span(cur,false,0,true)
        if(reach>safe){safe=reach;yaw=cur}
      }
      for(let j=1;j<=6&&safe<floor;j++)search(arc*(1-j/6))
      if(safe<floor){
        const sign=Math.sign(arc)||1
        for(let j=1;j<=6&&safe<floor;j++){
          search(-sign*pan*j/6)
          if(safe<floor)search(sign*pan*j/6)
        }
      }
    }
    this.distance=Math.min(safe,clamp(goal,floor,this.distance+speed*dt))
    return yaw
  }
  moveCamera(h:Hunt,dt:number){
    const w=h.wolf,cam=this.camera
    const end=smooth(.04,3.33,h.finishTime)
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
    const sceneSide=this.chaseSide(h)
    const aim=1-smooth(.36,1.31,Math.abs(delta(w.yaw,bearing(w,h.quarry))))
    const chase=smooth(11,2.25,h.gap)*(h.contact?1:aim)
    this.pursuit=this.ready?damp(this.pursuit,chase,7.3,dt):chase
    const pursuit=this.pursuit*(1-end)
    const turning=smooth(.15,2.4,Math.abs(h.pivotSpeed))
    const base=.32*(1-sprint)*(1-turning)+.046*sprint
    const opening=.31+.23*smooth(7.5,2.23,h.gap)+.17*Number(!!h.lunge||!!h.contact)
    const desired=mix(base,opening*sceneSide*(1-.53*narrow),this.pursuit)
    this.shoulder=this.ready?damp(this.shoulder,desired,h.lunge?12:7.6,dt):desired
    const look=w.yaw + (this.orbit+this.shoulder)*(1-end)+(this.endAngle??1.38)*end
    const previous=this.followYaw
    let desiredYaw=this.ready?previous+delta(previous,look)*(1-Math.exp(-dt*mix(9,5.6,turning))):look
    // A turn towards this shoulder can put the target right behind
    // the muzzle. Keep a little horizontal separation along the sightline.
    const extra=this.retain>0||h.contact?0:pursuit*smooth(5.36,4.2,h.gap)*smooth(1.04,1.95,h.gap)
    if(extra>0){
      const offsetAngle=sceneSide*delta(w.yaw,bearing(w,h.quarry))
      const minimum=.14+.46/Math.max(1.65,h.gap-.46)+1.7*offsetAngle
      const deficit=minimum-sceneSide*delta(w.yaw,desiredYaw)
      const nudge=clamp(deficit,0,.16)*extra*(1-smooth(.03,.29,Math.abs(this.orbit)))*aim
      const remaining=Math.max(0,dt*1.41-sceneSide*delta(previous,desiredYaw))
      if(this.ready)desiredYaw+=sceneSide*clamp(damp(0,nudge,54,dt),0,remaining)
    }
    // Reserve room for the paws above the guidance bar even at full stride.
    const guided=h.difficulty==='easy'?(1-end):0
    const distance=3.05+sprint*.69+end*1.09+this.zoom*(1-end)+narrow*(.59+end*1.06)+guided*.19
    const rise=1.31+sprint*.58+.13*pursuit+end*.02+this.pitch*(1-end)+.28*narrow
    const focus=offset(w,w.yaw,1.53+1.6*sprint-end*.91)
    const h0=ground(w.x,w.z)
    const goal=h0+.65+clamp((ground(focus.x,focus.z)-h0)*.62,-.51,.51)
    this.altitude=this.ready?damp(this.altitude,goal,9.2,dt):goal
    const stride=this.reduced?0:Math.sin(w.cycle*tau-.12)*sprint*(1-end)
    this.bob=damp(this.bob,stride*.022,10,dt)
    this.bank=damp(this.bank,this.reduced?0:clamp(w.turn,-2,2)*.012*sprint*(1-end),5.4,dt)
    const yaw=this.angle=this.placeArm(h,desiredYaw,distance,rise,dt)
    const to=offset(w,yaw,-this.distance)
    let limit=ground(to.x,to.z)+.49
    h.forest.near(to.x,to.z,b=>{
      if(b.kind!=='tree'&&(b.x-to.x)**2+(b.z-to.z)**2<(b.r+.11)**2)
        limit=Math.max(limit,ground(b.x,b.z)+b.h+.16)
    })
    const adjust=smooth(2.4,.94,this.distance)
    cam.position.set(to.x,Math.max(limit,this.altitude+rise-.65+adjust*.39+this.bob),to.z)
    const behind=smooth(.41,2.4,this.distance)
    const shift=smooth(3.55,5.08,h.finishTime)*(1-narrow)
    // When a trunk pushes the lens almost over the back, keep looking
    // beyond the shoulders. The target marker still needs room above it.
    const closeAim=.58+(.56+.36*fauna[h.target].body)*pursuit*smooth(1.45,3.15,h.gap)
    const track=offset(w,yaw,(1.85+1.09*sprint-.62*pursuit)*(1-end)*behind+.31*end+closeAim*(1-behind)*(1-end),
      (.161*(1-sprint)*(1-end)*(1-pursuit)-shift*cam.aspect*.367)*behind)
    const dx=h.quarry.x-w.x,dz=h.quarry.z-w.z
    const cross=dx*Math.cos(yaw)+dz*Math.sin(yaw)
    const frame=clamp(cross,-1.7,1.7)*(pursuit*(.47+.07*behind)+end*.48*(1-behind))
    track.x+=frame*Math.cos(yaw)
    track.z+=frame*Math.sin(yaw)
    const height=this.viewportHeight
    const compact=smooth(900,480,height)
    const shallow=smooth(475,305,height)
    const stacked=cam.aspect*height<640&&(height>550||cam.aspect<=1)
    const margin=guided*(.152+.27*smooth(720,350,height)+.14*narrow+
      behind*((.16+.17*compact+.24*shallow)*smooth(.7,6,this.chaseSpeed)+
        (stacked?.32*smooth(824,516,height):0)))
    const aimHeight=this.altitude-.159+this.pitch*.14*(1-end)+.09*sprint+end*(.23*behind-.14)
    cam.lookAt(track.x,aimHeight-margin+this.bob*.31,track.z)
    cam.rotateZ(this.bank)
    const fov=48.2+7.26*sprint+adjust*6.7+4*narrow-11*end-3.1*pursuit
    cam.fov=this.ready&&!this.reframe?damp(cam.fov,fov,6,dt):fov
    this.reframe=false
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    this.ready=true
  }
  private pin=new T.Vector3()
  marker(h:Hunt){
    const a=h.quarry
    const y=ground(a.x,a.z)+fauna[a.kind].body+.25+.043*smooth(6,14,h.gap)+a.lift
    return this.pin.set(a.x,y,a.z).project(this.camera)
  }
}
