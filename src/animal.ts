import * as T from 'three'
import {binary,maps} from './assets.ts'
import {type Hunt} from './hunt.ts'
import {Locomotion,parent} from './motion.ts'
import {smooth,clamp,random,delta,bearing} from './math.ts'
import {ground} from './terrain.ts'
const V=T.Vector3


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
  const sourceIds=base.attributes.skinIndex.array,sourceWeights=base.attributes.skinWeight.array
  const influence=new Float32Array(29)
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
    const length=(hare?.010:ear?.011:bone>=11?.013:isTail?.046:.029)*(.36+.92*rng())
    const width=length*(.021+.059*rng())
    const br=.72+.27*rng()
    // Interpolate weights at the actual root on the triangle. A nearest
    // vertex approximation leaves tufts floating at the moving joints.
    influence.fill(0)
    for(let k=0;k<4;k++){
      influence[sourceIds[4*l+k]]+=sourceWeights[4*l+k]*l0
      influence[sourceIds[4*m+k]]+=sourceWeights[4*m+k]*m0
      influence[sourceIds[4*r+k]]+=sourceWeights[4*r+k]*r0
    }
    let used=0
    for(let k=0;k<influence.length && used<4;k++){
      if(influence[k]<.5)continue
      ids[12*made+used]=k
      w[12*made+used++]=Math.round(influence[k])
    }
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
        ids[4*index+k]=ids[12*made+k]
        w[4*index+k]=w[12*made+k]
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
  motion=new Locomotion()
  private plane=new T.Quaternion()
  private axis=new V()
  private pass(first:number,end:number,amount:number){
    const b=this.bones,r=this.rest
    const a=b[first].position,e=b[end].position
    const dy=e.y-a.y,dz=e.z-a.z
    // Rotate a whole limb about the shoulder or hip, preserving its bend.
    this.axis.set(0,dz,-dy)
    const radius=this.axis.length()
    this.plane.setFromAxisAngle(this.axis.normalize(),clamp(amount/Math.max(.14,radius),-.32,.32))
    for(let i=first;i<=end;i++){
      if(i!==first)b[i].position.copy(r[i]).sub(r[i-1]).applyQuaternion(b[i-1].quaternion).add(b[i-1].position)
      b[i].quaternion.premultiply(this.plane)
    }
  }
  animate(hunt:Hunt,t:number){
    const hare=this.hare,a=hare?hunt.hare:hunt.wolf
    const feeding=hunt.phase==='feeding'||hunt.phase==='won'
    const p=this.motion.animate(hunt,t,hare)
    const b=this.bones,r=this.rest
    const gnd=ground(a.x,a.z)
    const c=Math.cos(a.yaw),s=Math.sin(a.yaw)
    const dy=(f:number,right=0)=>ground(a.x+s*f+c*right,a.z-c*f+s*right)-gnd
    const half=hare?.139:.35
    const pitch=clamp(Math.atan2(dy(half)-dy(-half),half*2),-.42,.42)
    const cross=clamp(Math.atan2(dy(0,.17)-dy(0,-.17),.34),-.32,.32)
    const speed=smooth(.03,hare?2:1.75,a.speed)
    const lean=clamp(-a.turn*(hare?.024:.062)*speed,-.185,.185)
    // Rotate about the surface at the feet. Offsets and all bone vectors
    // keep their length, including during blends between gaits.
    this.group.position.set(a.x,gnd+a.lift,a.z)
    this.group.rotation.set(pitch,-a.yaw,cross+lean,'YXZ')
    if(hare&&feeding){
      const w=hunt.wolf
      const x=w.x+.67*Math.sin(w.yaw),z=w.z-.67*Math.cos(w.yaw)
      this.group.position.set(x,ground(x,z)+.065,z)
      this.group.rotation.set(0,-w.yaw-1.28,1.52,'YXZ')
    }
    let look=0
    if(hare)look=(1-speed)*.23*Math.sin(t*1.6)*(1-hunt.alert)
    else{
      const seeking=smooth(3.21,2.2,hunt.sniff)*smooth(.12,.76,hunt.sniff)
      const point=clamp(delta(a.yaw,bearing(a,hunt.sensedAt)),-.8,.8)
      look=-point*seeking-a.turn*.09+.106*Math.sin(t*.89)*(1-speed)*(feeding?.26:1)
    }
    const bend=-a.turn*.034*speed
    b[0].position.copy(r[0])
    b[0].position.y+=p[30]
    b[0].position.z-=p[29]
    for(let i=0;i<29;i++){
      const pr=parent[i]
      if(i>0)b[i].position.copy(r[i]).sub(r[pr]).applyQuaternion(b[pr].quaternion).add(b[pr].position)
      let yaw=i<3?(i-1)*bend:i===3?look*.41:i<8?look:0
      let tilt=p[i],roll=0
      if(i===6||i===7){
        const twitch=Math.pow(Math.max(Math.sin(t*2.23+i*2.1),0),19)
        tilt+=twitch*.14
        roll=(i===7?1:-1)*(-.063+twitch*.105)
      }
      if(i>=8&&i<=10&&!hare){
        yaw=.17*Math.sin(t*2-i*.47)-a.turn*.15
        roll=.085*Math.sin(t*2.68-i*.6)
      }
      if(i>3&&i<8)tilt-=pitch*.27
      b[i].rotation.set(tilt,yaw,roll,'YXZ')
    }
    if(speed>0){
      for(const side of [0,1]){
        const front=12+5*side,hind=21+4*side
        const reach=b[front+3].position
        const wrist=b[front+2].position
        const foot=b[hind+3].position
        const sign=side===0?-1:1
        const crossed=smooth(hare?.20:.37,hare?.10:.135,Math.min(
          reach.distanceTo(foot),wrist.distanceTo(foot),reach.distanceTo(b[hind+2].position),
          wrist.distanceTo(b[hind+2].position)))*speed
        if(crossed>.001){
          this.pass(front,front+3,-sign*(hare?.013:.027)*crossed)
          this.pass(hind,hind+3,sign*(hare?.052:.097)*crossed)
        }
      }
    }
    const blink=1-.92*smooth(.976,.999,Math.cos(t*1.67))
    for(const e of this.eyes){
      if(!e.userData.height)e.userData.height=e.scale.y
      e.scale.y=e.userData.height*blink
    }
    this.group.updateMatrixWorld(true)
    this.mouth.set(0,-.077,-.212).applyMatrix4(this.bones[4].matrixWorld)
  }
}
