import * as T from 'three'
import {type Hunt,type Paw} from './hunt.ts'
import {type Point, dist, clamp, random, tau, smooth, offset, delta, bearing} from './math.ts'
import {ground,ice} from './terrain.ts'
import {fauna,type PreyKind} from './fauna.ts'
import {type Creature} from './animal.ts'
import {Spray} from './powder.ts'

function stamp(kind:'wolf'|'hoof'|'boar'|'opossum'|'fore'|'hind'|'contact'|'halo'|'steam'){
  const c=document.createElement('canvas')
  c.width=c.height=128
  const g=c.getContext('2d')!
  const rng=random(9145)
  function ellipse(x:number,y:number,a:number,b:number,r:number,color:string){
    g.beginPath()
    g.ellipse(x,y,a,b,r,0,tau)
    g.fillStyle=color
    g.fill()
  }
  function grad(x:number,y:number,r:number,color:string){
    const glow=g.createRadialGradient(x,y,0,x,y,r)
    glow.addColorStop(0,color)
    glow.addColorStop(1,'rgba(255,255,255,0)')
    g.fillStyle=glow
    g.fillRect(x-r,y-r,2*r,2*r)
  }
  function toe(x:number,y:number,w:number,h:number,r:number){
    ellipse(x,y+3,w+5,h+5,r,'rgba(255,255,255,.52)')
    ellipse(x,y,w+2,h+2,r,'rgba(96,123,150,.62)')
    ellipse(x,y-2,w,h-1,r,'rgba(43,65,84,.82)')
    ellipse(x,y-6,w*.91,h*.66,r,'#506782')
  }
  if(kind==='steam'){
    grad(64,64,61,'#ffffffaa')
    for(let i=0;i<42;i++){
      const a=rng()*tau,d=rng()*42
      grad(64+Math.sin(a)*d,64+Math.cos(a)*d,rng()*21+2,'#ffffff39')
    }
  }else if(kind==='contact'||kind==='halo')grad(64,64,63,'#fff')
  else if(kind==='hoof'||kind==='boar'){
    for(const s of [-1,1]){
      toe(64+s*18,53,kind==='hoof'?13:16,36,-s*.2)
      if(kind==='boar')toe(64+s*32,93,9,10,-s*.5)
    }
  }else if(kind==='wolf'){
    toe(64,85,28,21,0)
    for(const s of [-1,1]){
      toe(64+s*13,36,10,16,s*.12)
      toe(64+s*33,56,9,15,s*.32)
      ellipse(64+s*13,16,2,6,s*.23,'#33485caa')
    }
  }else if(kind==='opossum'){
    // Five splayed toes ahead of a palm, on hands and feet alike.
    toe(64,76,27,27,0)
    for(let i=-2;i<=2;i++)toe(64+i*17,40+Math.abs(i)*8,8,10,i*.16)
  }else{
    const hind=kind==='hind'
    toe(64,67,32,hind?48:36,0)
    for(let i=0;i<3;i++)toe(44+20*i,(i===1?20:26)+(hind?0:8),9,10,0)
  }
  return new T.CanvasTexture(c)
}
const locator=new T.Object3D()
const decalTint=new T.Color()
// A footprint never changes its slope on the snow. The wolf's body and
// the moving feet use the live contact calculation instead.
type Tilt={y:number,dx:number,df:number}
const tilt=new WeakMap<Point,Tilt>()
function incline(p:Point,yaw:number){
  const y=ground(p.x,p.z)
  const right=offset(p,yaw,0,.1)
  const front=offset(p,yaw,.1)
  return {y,dx:Math.atan2(ground(right.x,right.z)-y,.1),df:Math.atan2(ground(front.x,front.z)-y,.1)}
}
class Decal {
  batch:T.InstancedMesh<T.PlaneGeometry,T.MeshBasicMaterial>
  constructor(scene:T.Scene,key:Parameters<typeof stamp>[0],max:number,opacity:number,tint:number,additive=false){
    const geometry=new T.PlaneGeometry(1,1)
    geometry.rotateX(-Math.PI/2)
    const mat=new T.MeshBasicMaterial({map:stamp(key),color:tint,transparent:true,opacity,depthWrite:false,
      polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,
      blending:additive?T.AdditiveBlending:T.NormalBlending})
    // Let distant tracks disappear into the lit surface instead of
    // fading their RGB values to solid black. The halo stays additive.
    if(!additive)mat.onBeforeCompile=s=>{
      s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`
        diffuseColor.a*=min(vColor.r,1.);
        diffuseColor.rgb*=max(vColor.r,1.);
      `)
    }
    this.batch=new T.InstancedMesh(geometry,mat,max)
    this.batch.count=0
    this.batch.frustumCulled=false
    this.batch.renderOrder=additive?7:4
    scene.add(this.batch)
  }
  push(p:Point,yaw:number,width:number,length:number,color:number,h=.014){
    const b=this.batch
    if(b.count>=b.instanceMatrix.count)return
    const {x,z}=p
    let slope=tilt.get(p)
    if(!slope){
      slope=incline(p,yaw)
      if('foot' in p)tilt.set(p,slope)
    }
    const {y,dx,df}=slope
    locator.position.set(x,y+h,z)
    locator.scale.set(width,1,length)
    locator.rotation.set(df,-yaw,dx,'YXZ')
    locator.updateMatrix()
    b.setMatrixAt(b.count,locator.matrix)
    b.setColorAt(b.count,decalTint.setRGB(color,color,color))
    b.count++
  }
  end(){
    const b=this.batch
    b.visible=b.count>0
    if(!b.visible)return
    for(const attr of [b.instanceColor,b.instanceMatrix]){
      if(!attr)continue
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,b.count*attr.itemSize)
      attr.needsUpdate=true
    }
  }
}
class Tracks {
  deformed=true
  wolf:Decal
  hoof:Decal
  boar:Decal
  opossum:Decal
  fore:Decal
  hind:Decal
  contact:Decal
  glow:Decal
  all:Decal[]
  constructor(scene:T.Scene){
    this.wolf=new Decal(scene,'wolf',188,.78,0xc3d2e0)
    this.hoof=new Decal(scene,'hoof',230,.89,0xe5f0ff)
    this.boar=new Decal(scene,'boar',200,.93,0xd1e4f7)
    this.opossum=new Decal(scene,'opossum',240,.9,0xd9e6f5)
    this.fore=new Decal(scene,'fore',190,.91,0xf5f8ff)
    this.hind=new Decal(scene,'hind',190,.91,0xf5f8ff)
    this.glow=new Decal(scene,'halo',200,.39,0xff8a15,true)
    this.contact=new Decal(scene,'contact',28,.58,0x1d324b)
    this.all=[this.wolf,this.hoof,this.boar,this.opossum,this.fore,this.hind,this.glow,this.contact]
  }
  draw(h:Hunt,wolf:Creature,actors:Record<PreyKind,Creature>,time:number,trail:Paw[]){
    for(const d of this.all)d.batch.count=0
    const sense=smooth(.03,.44,h.sniff)*smooth(3.83,3.38,h.sniff)
    const range=sense?36:20
    for(let i=trail.length-1;i>=0;i--){
      const p=trail[i]
      if(Math.abs(p.x-h.wolf.x)>range||Math.abs(p.z-h.wolf.z)>range)continue
      const d=dist(p,h.wolf)
      if(d>range)continue
      // The trail remains readable in the hoarfrost on frozen stretches.
      const tone=1+.64*smooth(.0,-.35,ice(p.x,p.z))
      const far=smooth(2,19,d)
      const opacity=this.deformed?.49*smooth(5.8,8.5,d)*smooth(20,16,d):1
      if(opacity>0){
        const alpha=opacity*tone
        if(p.kind==='wolf')this.wolf.push(p,p.yaw,.166,.201,alpha)
        else if(p.kind==='roe')this.hoof.push(p,p.yaw,.109+far*.045,.144+far*.063,alpha)
        else if(p.kind==='boar')this.boar.push(p,p.yaw,.169+far*.044,.186+far*.065,alpha)
        else if(p.kind==='fox')this.wolf.push(p,p.yaw,.108+far*.037,.15+far*.05,alpha)
        else if(p.kind==='opossum')this.opossum.push(p,p.yaw,.086+far*.028,.104+far*.042,alpha)
        else if(p.foot>=2)this.hind.push(p,p.yaw,.148+far*.04,.203+far*.068,alpha)
        else this.fore.push(p,p.yaw,.101+far*.03,.131+far*.06,alpha)
      }
      if(p.kind!=='wolf'){
        if(sense && p.kind===h.sensedKind && p.foot>=2){
          const bright=.7+.23*Math.cos(time*4-d*.62)
          const strength=.28+smooth(100,0,h.elapsed-p.time)*.72
          this.glow.push(p,p.yaw,.216+far*.235,.28+far*.29,bright*sense*strength*1.12,.025)
        }
      }
    }
    const p=h.wolf
    this.contact.push(p,p.yaw,.94,2.1,1,.031)
    for(const kind of h.kinds){
      const actor=actors[kind],a=h.animals[kind]
      if(!actor.group.visible||dist(a,h.wolf)>35)continue
      const size=fauna[kind].scale
      this.contact.push(a,-actor.group.rotation.y,.44+.6*size,.52+1.31*size,1,.036)
      if(dist(a,h.wolf)>12)continue
      for(const i of [15,20,24,28]){
        const paw=new T.Vector3().setFromMatrixPosition(actor.bones[i].matrixWorld)
        if(paw.y-ground(paw.x,paw.z)<.147*size)this.contact.push(paw,a.yaw,.22*size,.33*size,.69,.021)
      }
    }
    for(const i of [15,20,24,28]){
      const foot=new T.Vector3().setFromMatrixPosition(wolf.bones[i].matrixWorld)
      if(foot.y-ground(foot.x,foot.z)<.147)this.contact.push(foot,p.yaw,.22,.33,.7,.021)
    }
    for(const d of this.all)d.end()
  }
}
// Particles use world-space velocities. New snow spawns around the camera
// and wraps out of view, while individual puffs stay where they were emitted.
export class Weather {
  tracks:Tracks
  spray:Spray
  snow:T.Points<T.BufferGeometry,T.ShaderMaterial>
  puff:T.Points<T.BufferGeometry,T.ShaderMaterial>
  clock=0
  nextBreath=.34
  source=0
  breath:Float32Array
  constructor(scene:T.Scene){
    this.tracks=new Tracks(scene)
    this.spray=new Spray(scene)
    const rng=random(13371)
    const geo=new T.BufferGeometry()
    const pos=new Float32Array(3300*3)
    const data=new Float32Array(3300*3)
    for(let i=0;i<3300;i++){
      pos[i*3]=rng()*38;pos[i*3+1]=rng()*18;pos[i*3+2]=rng()*38
      data[i*3]=rng()
      data[i*3+1]=rng()*tau
      data[i*3+2]=rng()*.74+.15
    }
    geo.setAttribute('position',new T.BufferAttribute(pos,3))
    geo.setAttribute('param',new T.BufferAttribute(data,3))
    this.snow=new T.Points(geo,new T.ShaderMaterial({
      uniforms:{time:{value:0},screenY:{value:760}},
      transparent:true,depthWrite:false,
      vertexShader:`
      attribute vec3 param;
      uniform float time;
      uniform float screenY;
      varying float vAlpha;
      void main(){
        vec3 drift=vec3(.3*time+.38*sin(time*1.6+param.y),-time*(.48+.65*param.x),.16*time);
        vec3 ext=vec3(38.,18.,38.);
        vec3 p=mod(position-cameraPosition+drift+ext*.5,ext)-ext*.5;
        vec4 mv=viewMatrix*vec4(p+cameraPosition,1.);
        gl_Position=projectionMatrix*mv;
        float d=length(mv.xyz);
        gl_PointSize=clamp(screenY*(.013+.018*param.x)/max(.55,d),1.2,16.);
        vAlpha=param.z*.74*(1.-smoothstep(12.,18.,d))*smoothstep(.38,2.,d);
      }`,
      fragmentShader:`
      varying float vAlpha;
      void main(){
        float r=length(gl_PointCoord-.5);
        gl_FragColor=vec4(1.,.98,.93,vAlpha*(1.-smoothstep(.1,.49,r)));
      }`
    }))
    this.snow.frustumCulled=false
    this.snow.renderOrder=11
    scene.add(this.snow)
    const steam=new T.BufferGeometry()
    this.breath=new Float32Array(96*9)
    const buf=new T.InterleavedBuffer(this.breath,9)
    buf.setUsage(T.DynamicDrawUsage)
    steam.setAttribute('position',new T.InterleavedBufferAttribute(buf,3,0))
    steam.setAttribute('velocity',new T.InterleavedBufferAttribute(buf,3,3))
    steam.setAttribute('params',new T.InterleavedBufferAttribute(buf,3,6))
    this.puff=new T.Points(steam,new T.ShaderMaterial({
      uniforms:{time:{value:0},screenY:{value:760},mist:{value:stamp('steam')},muzzle:{value:new T.Vector3()}},
      transparent:true,depthWrite:false,
      vertexShader:`
      attribute vec3 velocity;
      attribute vec3 params;
      uniform float time;
      uniform float screenY;
      uniform vec3 muzzle;
      varying float weight;
      void main(){
        float age=time-params.x;
        float t=clamp(age/max(.01,params.y),0.,1.);
        bool water=params.z>=.3;
        vec3 p=position+velocity*(water?(1.-exp(-age*1.97))*.51:age);
        if(water){
          p.y+=age*age*.093;
          p.x+=.056*age*sin(time*3.1+params.z*47.);
        }else p.y-=.91*age*age;
        vec4 mv=viewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(screenY*params.z*(.18+t)/max(.01,-mv.z),1.,156.);
        // A galloping wolf catches up to the last warm exhalation. A
        // dispersed cloud must not turn into a white spot over its rump.
        weight=(1.-t)*smoothstep(0.,.23,t)*(water?.149*(1.-smoothstep(.31,.91,t)):.43);
        if(water){
          float wake=smoothstep(.57,1.67,distance(p,muzzle));
          weight*=1.-.94*wake;
        }
      }`,
      fragmentShader:`
      varying float weight;
      uniform sampler2D mist;
      void main(){
        gl_FragColor=vec4(.97,.976,1.,texture2D(mist,gl_PointCoord).a*weight);
      }`
    }))
    this.puff.frustumCulled=false
    this.puff.renderOrder=9
    scene.add(this.puff)
  }
  emit(x:number,y:number,z:number,u:number,v:number,w:number,duration:number,size:number){
    this.breath.set([x,y,z,u,v,w,this.clock,duration,size],this.source*9)
    this.source=(this.source+1)%96
    const attr=this.puff.geometry.attributes.position as T.InterleavedBufferAttribute
    attr.data.needsUpdate=true
  }
  paw(p:Paw,speed:number,turn:number){
    this.spray.step(p,speed,turn)
    if(speed<2.6||ice(p.x,p.z)<0)return
    const k=p.kind==='wolf'?1:.58
    const y=ground(p.x,p.z)+.05
    for(let i=0;i<4;i++){
      const a=p.yaw+Math.random()-.5
      this.emit(p.x,y,p.z,-Math.sin(a)*k*(1.1+Math.random()),k*Math.random()*.73,Math.cos(a)*k*1.1,.48,k*(.17+.12*Math.random()))
    }
  }
  update(h:Hunt,wolf:Creature,actors:Record<PreyKind,Creature>,dt:number,size:number,trail:Paw[]){
    this.clock+=dt
    this.spray.update(h,dt,size)
    this.tracks.draw(h,wolf,actors,this.clock,trail)
    this.puff.material.uniforms.muzzle.value.copy(wolf.mouth)
    for(const o of [this.snow,this.puff]){
      o.material.uniforms.time.value=this.clock
      o.material.uniforms.screenY.value=size
    }
    if(this.clock>=this.nextBreath){
      this.nextBreath=this.clock+(h.wolf.speed>3?.47:1.55)
      const run=smooth(2,9,h.wolf.speed)
      for(let i=0;i<8;i++){
        const a=h.wolf.yaw+(Math.random()-.5)*.66
        const k=.48+Math.random()*.75, m=wolf.mouth
        this.emit(m.x,m.y,m.z,Math.sin(a)*k+.13,Math.random()*.48+.11+run*.28,-Math.cos(a)*k,
          (.94+i*.043)*(1-.59*run),.39+.063*i)
      }
    }
  }
}
