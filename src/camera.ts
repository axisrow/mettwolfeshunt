import * as T from 'three'
import {type Hunt} from './hunt.ts'
import {fauna} from './fauna.ts'
import {delta,offset,clamp,smooth,mix,damp,bearing,tau} from './math.ts'
import {ground} from './terrain.ts'

// Takes only simulation state and time, so camera motion and framing can
// also be replayed and measured without a GPU.
export class FollowCamera {
  camera=new T.PerspectiveCamera(54,1,.047,300)
  ready=false
  viewportHeight=1080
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
  reduced=false
  resetCamera(){
    this.angle=this.zoom=this.orbit=this.pitch=this.retain=0
    this.side=this.pursuit=this.shoulder=this.bank=this.bob=this.swing=0
    this.endAngle=undefined
    this.ready=false
  }
  private chooseSide(h:Hunt){
    // Choose the side with a clear view of both the shoulders and the muzzle.
    // Keep this choice through the whole shot to avoid a flip halfway through.
    const w=h.contact?.stop??h.wolf
    const sight=offset(w,w.yaw,.66)
    let best=-Infinity,angle=1.49
    for(const turn of [1.49,-1.49,1.27,-1.27,1.69,-1.69,.99,-.99,1.92,-1.92]){
      let score=1.1-.78*Math.abs(Math.abs(turn)-1.49)+.58*(this.side===Math.sign(turn)?1:0)
      const direction=w.yaw+turn
      const camera=offset(w,direction,-4.15-1.08*smooth(1.35,.54,this.camera.aspect))
      if(!h.forest.clear(w,camera,.24))score-=6
      if(!h.forest.clear(sight,camera,.13))score-=3.9
      if(!h.forest.clear(w,camera,.62))score-=1
      if(h.forest.blocked(camera.x,camera.z,.98))score-=1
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
    const obstacles:{x:number,z:number,r:number,d:number}[]=[]
    h.forest.near(w.x,w.z,b=>{
      const x=b.x-w.x,z=b.z-w.z,d=Math.hypot(x,z)
      if(d>length+b.r+.99)return
      if(b.kind!=='tree'){
        const height=ground(b.x,b.z)+b.h-base
        if(height<.54+Math.max(0,d-b.r)*(rise-.63)/length)return
      }
      obstacles.push({x,z,r:b.r+.146,d})
    })
    // Choose a clear shoulder before the view is blocked. Penalize changing
    // sides more than holding a small deflection for another couple of steps.
    const forward=Math.min(2.42,w.speed*h.timeScale*.26)
    const projected=Math.min(1.48,forward)
    const span=(angle:number,soft=false,future=0)=>{
      const c=Math.cos(angle),s=Math.sin(angle)
      const dx=future*Math.sin(w.yaw),dz=-future*Math.cos(w.yaw)
      let safe=length+(soft?.57:0)
      for(const b of obstacles){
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
        const hidden=Math.max(0,-this.side*turn-.09)*guided
        const cost=loss*.46+future*.32+hidden*7.9+turn*turn*1.35+(turn-this.swing)**2*(2.7-2.54*ending)
        if(cost<lowest){lowest=cost;best=turn}
      }
    }
    const turn=this.ready?damp(this.swing,best,12,dt):best
    this.swing+=clamp(turn-this.swing,-2.36*dt,2.36*dt)
    if(!this.ready)this.swing=best
    const yaw=desired+this.swing
    const safe=span(yaw)
    const future=forward?Math.min(span(yaw,true,forward)+1.08,span(yaw,true,forward*.45)+.41):length
    const soft=Math.max(.56,Math.min(span(yaw,true),future))
    const limit=mix(Math.min(length,soft),safe,ending)
    const smoothed=damp(this.distance,limit,limit<this.distance?13:4.9,dt)
    this.distance=this.ready?Math.min(safe,smoothed):safe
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
    const previous=this.angle-this.swing
    const desiredYaw=this.ready?previous+delta(previous,look)*(1-Math.exp(-dt*mix(9,5.6,turning))):look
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
    const track=offset(w,yaw,(1.85+1.09*sprint-.62*pursuit)*(1-end)*behind+.31*end+.58*(1-behind)*(1-end),
      (.161*(1-sprint)*(1-end)*(1-pursuit)-shift*cam.aspect*.367)*behind)
    const dx=h.quarry.x-w.x,dz=h.quarry.z-w.z
    const cross=dx*Math.cos(yaw)+dz*Math.sin(yaw)
    const frame=clamp(cross,-1.7,1.7)*(pursuit*(.47+.07*behind)+end*.48*(1-behind))
    track.x+=frame*Math.cos(yaw)
    track.z+=frame*Math.sin(yaw)
    const margin=guided*(.152+.27*smooth(720,350,this.viewportHeight)+.14*narrow)
    const aimHeight=this.altitude-.159+this.pitch*.14*(1-end)+.09*sprint+end*(.23*behind-.14)
    cam.lookAt(track.x,aimHeight-margin+this.bob*.31,track.z)
    cam.rotateZ(this.bank)
    const fov=48.2+7.26*sprint+adjust*6.7+4*narrow-11*end-3.1*pursuit
    cam.fov=this.ready?damp(cam.fov,fov,6,dt):fov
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
