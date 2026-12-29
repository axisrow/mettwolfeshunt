import * as T from 'three'
import {binary,maps} from './assets.ts'
import {type Hunt,type Body,stepPhase,stance,reach,strideTime} from './hunt.ts'
import {tau,smooth,clamp,mix,random,delta,bearing,dist} from './math.ts'
import {ground} from './terrain.ts'
const V=T.Vector3
const xAxis=new V(1,0,0)

function skin(hare:boolean,low=false) {
  const b=binary((hare?'hare':'wolf')+(low?'-low':'')+'.skin')
  const [nv,ni,nj]=new Uint32Array(b,0,3)
  const joints=new Float32Array(b,12,nj*4)
  const rest=Array.from({length:nj},(_,i)=>new V().fromArray(joints,i*4+1))
  const off=12+nj*16
  const mesh=new T.BufferGeometry()
  mesh.setAttribute('position',new T.BufferAttribute(new Float32Array(b,off,nv*3),3))
  mesh.setAttribute('uv',new T.BufferAttribute(new Uint16Array(b,off+nv*12,nv*2),2,true))
  mesh.setAttribute('skinIndex',new T.BufferAttribute(new Uint8Array(b,off+nv*16,nv*4),4))
  mesh.setAttribute('skinWeight',new T.BufferAttribute(new Uint8Array(b,off+nv*20,nv*4),4,true))
  mesh.setIndex(new T.BufferAttribute(new Uint16Array(b,off+nv*24,ni),1))
  mesh.computeVertexNormals()
  return {mesh,rest}
}

// Guard hair geometry inherits the weights of its root. Comb backward over
// the saddle, toward the brisket on the chest and down toward the tail tip.
function coat(base:T.BufferGeometry,hare:boolean){
  const n=hare?5800:40700
  const p=new Float32Array(n*9),nm=new Float32Array(n*9)
  const c=new Uint8Array(n*9),uv=new Uint16Array(n*6)
  const ids=new Uint8Array(n*12),w=new Uint8Array(n*12)
  const rng=random(847),pos=base.getAttribute('position'),norm=base.getAttribute('normal'),tex=base.getAttribute('uv')
  const root=new V(),v=new V(),a=new V(),dir=new V(),side=new V(),normal=new V()
  let made=0
  for(let i=0;i<n;i++){
    const f=Math.floor(rng()*base.index!.count/3)*3
    const l=base.index!.getX(f),m=base.index!.getX(f+1),r=base.index!.getX(f+2)
    const s=Math.sqrt(rng()),t=rng()
    const l0=1-s,m0=s*(1-t),r0=s*t
    const key=l0>m0&&l0>r0?l:m0>r0?m:r
    const bone=base.getAttribute('skinIndex').getX(key)
    const face=bone===4 || bone===5
    if(face || (bone>=12 && rng()<.65))continue
    root.fromBufferAttribute(pos,l).multiplyScalar(l0)
    root.addScaledVector(v.fromBufferAttribute(pos,m),m0).addScaledVector(v.fromBufferAttribute(pos,r),r0)
    normal.fromBufferAttribute(norm,key)
    const isTail=bone>=8&&bone<11
    const ear=bone===6||bone===7
    const down = smooth(.87,.41,root.y)
    dir.set(.4*root.x+(rng()-.5)*.51,ear?.85:isTail?-1:-down-.16-(rng()-.5)*.18,
            ear?.28:isTail?.3:bone>=11?.04:root.z<-.35?.47:1)
    dir.addScaledVector(normal,-normal.dot(dir)).normalize().addScaledVector(normal,.25+.55*rng()).normalize()
    side.crossVectors(normal,dir).normalize().applyAxisAngle(dir,(rng()-.5)*2)
    const length=(hare?.013:ear?.011:bone>=11?.017:isTail?.048:.032)*(.36+.92*rng())
    const width=length*(.021+.059*rng())
    const br=.72+.27*rng()
    for(let j=0;j<3;j++){
      const index=made*3+j
      a.copy(root).addScaledVector(normal,-length*.087)
      if(!j)a.addScaledVector(dir,length)
      else a.addScaledVector(side,(j===1?-1:1)*width)
      a.toArray(p,index*3)
      normal.toArray(nm,index*3)
      uv[2*index]=Math.floor((tex.getX(l)*l0+tex.getX(m)*m0+tex.getX(r)*r0)*65535)
      uv[2*index+1]=Math.floor((tex.getY(l)*l0+tex.getY(m)*m0+tex.getY(r)*r0)*65535)
      for(let k=0;k<4;k++){
        ids[4*index+k]=base.attributes.skinIndex.array[key*4+k]
        w[4*index+k]=base.attributes.skinWeight.array[key*4+k]
        if(k<3)c[3*index+k]=Math.min(255,255*br*(j===0?1.16:.93))
      }
    }
    made++
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(p,3))
  geo.setAttribute('normal',new T.BufferAttribute(nm,3))
  geo.setAttribute('color',new T.BufferAttribute(c,3,true))
  geo.setAttribute('uv',new T.BufferAttribute(uv,2,true))
  geo.setAttribute('skinIndex',new T.BufferAttribute(ids,4))
  geo.setAttribute('skinWeight',new T.BufferAttribute(w,4,true))
  geo.setDrawRange(0,made*3)
  return geo
}
export class Creature {
  group=new T.Group()
  mesh:T.SkinnedMesh
  fur:T.SkinnedMesh
  hare:boolean
  bones:T.Bone[]
  rest:T.Vector3[]
  eyes:T.Mesh[]=[]
  mouth=new V()
  basic:T.BufferGeometry
  detailed:T.BufferGeometry
  fast:T.MeshBasicMaterial
  full:T.MeshPhongMaterial
  setLow(low:boolean){
    this.mesh.geometry=low?this.basic:this.detailed
    this.mesh.material=low?this.fast:this.full
    for(const node of this.bones[4].children)node.visible=!low
  }
  constructor(hare=false){
    this.hare=hare
    const {mesh,rest}=skin(hare)
    this.rest=rest
    const tex=hare?maps.hare:maps.pelt
    const material=new T.MeshPhongMaterial({map:tex,color:hare?0xffffff:0xefeff4,specular:0x151219,shininess:12})
    // Subtle warm forward scattering at the silhouette, over the cool skylight.
    material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        float rim = pow(1.0 - clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),3.);
        outgoingLight += vec3(.38,.235,.12)*rim*smoothstep(-.4,.85,normal.y);
        #include <opaque_fragment>`)
    }
    this.basic=skin(hare,true).mesh
    this.detailed=mesh
    this.full=material
    this.fast=new T.MeshBasicMaterial({map:tex,color:0xd9dce1})
    this.mesh=new T.SkinnedMesh(mesh,material)
    this.mesh.castShadow=true
    this.mesh.receiveShadow=true
    this.mesh.frustumCulled=false
    this.bones=rest.map(p=>{
      const b=new T.Bone()
      b.position.copy(p)
      this.mesh.add(b)
      b.updateMatrixWorld(true)
      return b
    })
    this.mesh.bind(new T.Skeleton(this.bones))
    this.mesh.normalizeSkinWeights()
    this.group.add(this.mesh)
    const furmat=material.clone()
    furmat.vertexColors=true
    furmat.side=T.DoubleSide
    furmat.onBeforeCompile=(shader,renderer)=>{
      material.onBeforeCompile(shader,renderer)
      shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nif(!gl_FrontFacing)normal*=-1.;')
    }
    this.fur=new T.SkinnedMesh(coat(mesh,hare),furmat)
    this.fur.receiveShadow=true
    this.fur.frustumCulled=false
    this.fur.bind(this.mesh.skeleton,new T.Matrix4())
    this.fur.normalizeSkinWeights()
    this.group.add(this.fur)
    this.details()
  }
  details(){
    const hare=this.hare
    const s=hare?.00046:.001055,ax=hare?800:810
    const head=this.bones[4]
    const ell=(x:number,y:number,z:number,rx:number,ry:number,rz:number,tint:number,gloss=0)=>{
      const obj=new T.Mesh(new T.SphereGeometry(1,16,10),new T.MeshPhongMaterial({
        color:tint,specular:gloss?0xaaaaaa:0x090909,shininess:gloss||13}))
      obj.scale.set(rz*s,ry*s,rx*s)
      obj.position.set(z*s,(1000-y)*s,(x-ax)*s).sub(this.rest[4])
      head.add(obj)
      return obj
    }
    if(!hare){
      ell(34,282,0,23,17,35,0x211e21,24)
      ell(98,304,0,55,8,43,0x170e0e)
    }
    for(const sign of [-1,1]){
      if(!hare){
        ell(23,282,sign*19,10,7,9,0x08070b)
        const eye=ell(153,187,sign*74,12,9,10,0x251810,44)
        this.eyes.push(eye)
        this.eyes.push(ell(150,186,sign*81,7,7,4,0xa76526,46))
        this.eyes.push(ell(149,186,sign*84,3.8,4,2,0x090809,88))
        this.eyes.push(ell(147,184,sign*86,1.3,1.4,1.1,0xffffff))
      }else{
        this.eyes.push(ell(200,327,sign*121,22,18,17,0x140e0e,57))
        this.eyes.push(ell(192,318,sign*137,4,3,2,0xeeeeff))
      }
    }
  }
  // Each leg is solved in a sagittal plane, with a rolling ankle and a
  // two-link triangle. Swing/stance times come from distance, not frame rate.
  poseLeg(id:number,phase:number,blend:number,run:number,feetY:number,rush:number,settle:number){
    const front=id<2,hare=this.hare
    const bone=front?12+id*5:21+(id-2)*4
    const b=this.bones,r=this.rest
    const shoulder=front?2:0
    const joint=(j:number)=>b[j].position
    const offset=(i:number,base:number)=>r[i].clone().sub(r[base]).applyQuaternion(b[base].quaternion).add(joint(base))
    const stanceTime=stance(hare,run)
    const inAir=clamp((phase-stanceTime)/(1-stanceTime))
    const lift=Math.sin(inAir*Math.PI)
    const along=phase<stanceTime ? (2*phase/stanceTime-1):Math.cos(inAir*Math.PI)
    const swing=along*blend
    const jumping=Math.sin(Math.PI*rush)
    if(front){
      joint(bone-1).copy(offset(bone-1,2))
      b[bone-1].rotation.x=-swing*.25
      joint(bone).copy(offset(bone,bone-1))
      joint(bone).y+=.03*lift*blend*(hare?.4:1)
    }else{
      joint(bone).copy(offset(bone,shoulder))
    }
    const p0=joint(bone),p1=joint(bone+1),p2=joint(bone+2),p3=joint(bone+3)
    const angle=Math.atan2
    const basePaw=r[bone+3]
    const forward=hare?(front?-.14:.137):(front?-.338:.34)
    p3.copy(basePaw)
    p3.z=mix(basePaw.z,forward,blend)+reach(hare,run)*swing
    p3.y+=blend*lift*(hare?.079:mix(.088,.217,run))+feetY
    if(!hare){
      p3.z+=front?-.17*jumping:.18*jumping
      p3.z+=settle*(front?-.061:-.032)
    }
    const l1=r[bone].distanceTo(r[bone+1]),l2=r[bone+1].distanceTo(r[bone+2])
    const ankle=r[bone+3].clone().sub(r[bone+2])
    const rotation=hare?(front?swing*-.36-lift*.63:swing*-.65-lift*.71):
        (front?-swing*.53-lift*blend*.87:-swing*.43-lift*blend*.36)
    // For X rotation a downward-pointing ankle swings toward the muzzle.
    ankle.applyAxisAngle(xAxis,rotation)
    p2.copy(p3).sub(ankle)
    const d=Math.hypot(p2.z-p0.z,p2.y-p0.y)
    const bend=Math.acos(clamp((l1*l1+d*d-l2*l2)/(2*l1*Math.max(.006,d)),-.97,.992))
    const phi=angle(p2.z-p0.z,p0.y-p2.y)+(front?bend:-bend)
    const m=Math.max(l1,d*l1/(l1+l2))
    p1.set(r[bone+1].x,p0.y-Math.cos(phi)*m,p0.z+Math.sin(phi)*m)
    for(let i=bone;i<bone+3;i++){
      const v1=r[i+1].clone().sub(r[i]),v2=joint(i+1).clone().sub(joint(i))
      b[i].quaternion.setFromUnitVectors(v1.clone().normalize(),v2.clone().normalize())
      b[i].scale.setScalar(1)
      if(Math.abs(v1.y)>Math.abs(v1.z))b[i].scale.y=clamp(v2.length()/v1.length(),.82,1.21)
      else b[i].scale.z=clamp(v2.length()/v1.length(),.82,1.21)
    }
    b[bone+3].rotation.x=-lift*blend*(front?.63:.36)*(1-inAir)
  }
  animate(hunt:Hunt,t:number){
    const hare=this.hare,a=hare?hunt.hare:hunt.wolf
    const feeding=hunt.phase==='feeding'||hunt.phase==='won'
    const eat=feeding?smooth(.0,.48,hunt.finishTime):0
    const run=hare?1:hunt.gallop
    const rush=hare?0:1-hunt.lunge/strideTime
    const attack=hare?0:Math.sin(rush*Math.PI)
    const b=this.bones,r=this.rest
    const cycles=a.cycle
    const blending=smooth(.03,hare?2:1.55,a.speed)*(1-attack*.78)
    const idle=Math.sin(3.21*t)*.005
    const gnd=ground(a.x,a.z)
    this.group.position.set(a.x,gnd+a.lift,a.z)
    this.group.rotation.set(0,-a.yaw,0,'YXZ')
    if(hare&&feeding){
      const muzzle=hunt.wolf
      this.group.position.set(muzzle.x+.716*Math.sin(muzzle.yaw),ground(muzzle.x+.716*Math.sin(muzzle.yaw),muzzle.z-.716*Math.cos(muzzle.yaw))-.027,muzzle.z-.716*Math.cos(muzzle.yaw))
      this.group.rotation.set(0,-muzzle.yaw-1.25,1.45,'YXZ')
    }
    const c=Math.cos(a.yaw),s=Math.sin(a.yaw)
    const dy=(f:number,right=0)=>ground(a.x+s*f+c*right,a.z-c*f+s*right)-gnd
    const half=hare?.139:.35
    const slope=clamp(Math.atan2(dy(half)-dy(-half),half*2),-.4,.4)
    function spin(i:number,root:number,rx:number,ry=0,rz=0){
      if(i!==root)b[i].position.copy(r[i]).sub(r[root]).applyQuaternion(b[root].quaternion).add(b[root].position)
      b[i].rotation.set(rx,ry,rz,'YXZ')
    }
    const p=tau*cycles
    const leap=hare?0:attack*.133
    const bound=hare?Math.sin(p-.75)*.028*blending:0
    const bounce=blending*(hare?bound:mix(.014*Math.sin(2*p-2),.049*Math.sin(p-2.6),run))
    const tilt=slope+blending*(hare?Math.sin(p)*.29:mix(.018*Math.sin(p),.114*Math.sin(p-.1),run))
    const roll=clamp(-a.turn*.06*blending,-.225,.225)
    const dip=eat+smooth(.25,.68,rush)*smooth(.99,.74,rush)*(hunt.lunge?1:0)
    b[0].position.copy(r[0])
    b[0].position.y+=bounce+leap+dy(-half)-dip*.035
    spin(0,0,tilt,.022*Math.sin(p)*blending,roll)
    spin(1,0,tilt+.058*Math.sin(p-.78)*run*blending-.13*dip,0,roll)
    spin(2,1,tilt-.26*dip,0,roll)
    b[2].position.y-=.088*dip
    if(hare){
      spin(3,2,tilt*.46-.08+.09*hunt.alert)
      spin(4,3,tilt*.31-.09+.07*Math.cos(t*2.7)+.21*hunt.alert,.14*Math.sin(t*2.1))
      spin(5,4,b[4].rotation.x)
    }else{
      const sniff=smooth(3.8,3.1,hunt.sniff)*smooth(1.6,2.4,hunt.sniff)
      const point=clamp(delta(a.yaw,bearing(a,hunt.sensedAt)),-.79,.79)*smooth(.11,.87,hunt.sniff)
      const look=-point*(1-sniff)*.85-a.turn*.099+(Math.sin(t*.89)*.102)*(1-blending)*(1-dip)
      const chew=eat*Math.sin(t*5.7)
      spin(3,2,tilt*.64+idle*4-.48*run*blending-.97*sniff-1.27*dip+.065*chew,look*.43,roll)
      spin(4,3,tilt*.33-.155*blending+idle*4-.81*sniff-.82*dip+.126*chew,look,roll*.72)
      spin(5,4,b[4].rotation.x-.065-.105*blending-.26*attack-.1*chew,look,roll*.72)
    }
    for(let i=0;i<2;i++){
      const twitch=Math.pow(Math.max(Math.sin(t*2.23+i*2.1),0),19)
      spin(6+i,4,b[4].rotation.x+blending*(hare?1.04:.46)+.14*twitch,b[4].rotation.y,(i?1:-1)*(-.09+twitch*.11)+roll)
    }
    for(let i=8;i<11;i++){
      const tail=mix(0,.32+.44*run,blending)+.086*blending*Math.sin(p-i*.37)
      spin(i,i===8?0:i-1,slope-tail*(hare?.1:1),.16*Math.sin(t*2-i*.47)-a.turn*.17,.09*Math.sin(t*2.68-i*.6))
    }
    for(let i=0;i<4;i++){
      const phase=stepPhase(cycles,i,hare,run)
      const lateral=(i%2===0?-1:1)*(hare?.056:.09)
      this.poseLeg(i,phase,blending,run,dy((i<2?1:-1)*half,lateral)+leap,rush,dip)
    }
    const blink=1-.92*smooth(.976,.999,Math.cos(t*1.67))
    for(const e of this.eyes){
      if(!e.userData.height)e.userData.height=e.scale.y
      e.scale.y=e.userData.height*blink
    }
    this.group.updateMatrixWorld(true)
    this.mouth.set(0,-.071,-.215).applyMatrix4(this.bones[4].matrixWorld)
  }
}
