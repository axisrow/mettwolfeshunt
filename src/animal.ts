import * as T from 'three'
import {binary,maps} from './assets.ts'
import {type Hunt,strideTime} from './hunt.ts'
import {fauna,resting,preyWeight,pivotStride,pivotClock,turnFoot,trackLane,type Species} from './fauna.ts'
import {Locomotion,parent} from './motion.ts'
import {smooth,clamp,random,delta,bearing,mix} from './math.ts'
import {ground} from './terrain.ts'
import {groom,pelage} from './pelage.ts'
import {anatomy} from './details.ts'
import {wolfFace,wolfFeatures,lightFace} from './wolf-face.ts'
import {Braking} from './braking.ts'
const V=T.Vector3


function skin(kind:Species,low=false) {
  const b=binary(kind+(low?'-low':'')+'.skin')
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
  if(kind==='wolf')wolfFace(mesh)
  mesh.computeVertexNormals()
  return {mesh,rest}
}

// Guard hair geometry inherits the weights of its root. Comb backward over
// the saddle, toward the brisket on the chest and down toward the tail tip.
function coat(base:T.BufferGeometry,kind:Species){
  const hare=kind==='hare'
  const n={wolf:74700,hare:10400,fox:23400,boar:30200,roe:16400}[kind]
  const p=new Float32Array(n*9),nm=new Float32Array(n*9)
  const c=new Uint8Array(n*9),uv=new Uint16Array(n*6)
  const filament=new Float32Array(n*9),chart=new Float32Array(n*12)
  const baseUV=base.getAttribute('coatUV')
  const mask=base.getAttribute('faceUV')
  const facial=mask&&new Uint16Array(n*12)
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
    if((face&&rng()<.61) || (bone>=12 && rng()<.4))continue
    root.fromBufferAttribute(pos,l).multiplyScalar(l0)
    root.addScaledVector(v.fromBufferAttribute(pos,m),m0).addScaledVector(v.fromBufferAttribute(pos,r),r0)
    normal.fromBufferAttribute(norm,l).multiplyScalar(l0)
    normal.addScaledVector(v.fromBufferAttribute(norm,m),m0).addScaledVector(v.fromBufferAttribute(norm,r),r0).normalize()
    const ruff=kind==='wolf'&&face?smooth(.063,.098,Math.abs(root.x))*smooth(-.705,-.614,root.z):0
    if(face&&ruff<.02&&root.z<({wolf:-.63,hare:-.25,roe:-.51,fox:-.336,boar:-.541})[kind])continue
    const isTail=bone>=8&&bone<11
    const ear=bone===6||bone===7
    const down=smooth(.82,.43,root.y)
    const wisp=Math.sin(root.z*73+root.y*51+root.x*29)
    const under=rng()<.57
    dir.set((isTail?.13:1.04)*root.x+(rng()-.5)*.39+wisp*.068,
        ear?.85:isTail?-1:bone>=11?-1:-down-.21-(rng()-.5)*.28,
        ear?.22:isTail?.49:bone>=11?.32:root.z<-.35?.61:1)
    dir.addScaledVector(normal,-normal.dot(dir)).normalize().addScaledVector(normal,.34+.53*rng()).normalize()
    side.crossVectors(normal,dir).normalize().applyAxisAngle(dir,(rng()-.5)*1.44)
    const coatScale={roe:.49,fox:.62,boar:.84,wolf:1,hare:.43}[kind]
    const mane=1+smooth(-.1,-.38,root.z)*.37
    const length=coatScale*(face?.012+.014*ruff:ear?.012:bone>=11?.016:isTail?.062:.046*mane)
      *(.64+.6*rng())*(under?.54:1)
    const width=length*(under?.098:.027)*(.67+.79*rng())*(1-.46*ruff)
    const br=(.73+.425*rng())*(1-.22*ruff)
    const seed=rng()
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
      a.copy(root).addScaledVector(normal,-length*.081)
      if(!j)a.addScaledVector(dir,length)
      else a.addScaledVector(side,(j===1?-1:1)*width)
      a.toArray(p,index*3)
      normal.toArray(nm,index*3)
      filament.set([j===0?0:j===1?-1:1,Number(j===0),seed],index*3)
      for(let k=0;k<4;k++){
        chart[4*index+k]=baseUV.getComponent(l,k)*l0+baseUV.getComponent(m,k)*m0+baseUV.getComponent(r,k)*r0
        if(facial)facial[4*index+k]=Math.round(65535*(mask.getComponent(l,k)*l0+mask.getComponent(m,k)*m0+mask.getComponent(r,k)*r0))
      }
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
  geo.setAttribute('filament',new T.BufferAttribute(filament,3))
  geo.setAttribute('coatUV',new T.BufferAttribute(chart,4))
  if(facial)geo.setAttribute('faceUV',new T.BufferAttribute(facial,4,true))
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
  kind:Species
  get hare(){return this.kind==='hare'}
  get size(){return this.kind==='wolf'?1:fauna[this.kind].scale}
  bones:T.Bone[]
  rest:T.Vector3[]
  eyes:T.Mesh[]=[]
  appendages:T.Mesh[]
  mouth=new V()
  basic:T.BufferGeometry
  detailed:T.BufferGeometry
  fast:T.MeshBasicMaterial
  full:T.MeshStandardMaterial
  private breathing={value:new T.Vector4()}
  private lids={value:0}
  setLow(low:boolean){
    this.mesh.geometry=low?this.basic:this.detailed
    this.mesh.material=low?this.fast:this.full
    for(const node of this.bones[4].children)node.visible=!low
    for(const node of this.appendages)node.visible=!low
  }
  constructor(input:Species|boolean='wolf'){
    const kind=typeof input==='boolean'?input?'hare':'wolf':input
    this.kind=kind
    const {mesh,rest}=skin(kind)
    this.rest=rest
    const tex=kind==='wolf'?maps.pelt:maps[kind]
    groom(mesh,kind)
    const material=pelage(kind,tex,this.breathing)
    this.basic=skin(kind,true).mesh
    this.detailed=mesh
    this.full=material
    this.fast=new T.MeshBasicMaterial({map:tex,color:0xd9dce1})
    if(kind==='wolf')lightFace(this.fast,maps.mask)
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
    const furmat=pelage(kind,tex,this.breathing,true)
    this.fur=new T.SkinnedMesh(coat(mesh,kind),furmat)
    this.fur.receiveShadow=true
    this.fur.frustumCulled=false
    this.fur.bind(this.mesh.skeleton,new T.Matrix4())
    this.fur.normalizeSkinWeights()
    this.group.add(this.fur)
    this.details()
    this.appendages=anatomy(kind,this.bones,this.rest)
  }
  details(){
    const hare=this.hare
    const [s,ax,floor]={
      wolf:[.001055,810,1000],hare:[.00046,800,1000],roe:[.00107,848,1010],
      boar:[.000808,932,1001],fox:[.000607,699,955]
    }[this.kind]
    const head=this.bones[4]
    const ell=(x:number,y:number,z:number,rx:number,ry:number,rz:number,tint:number,gloss=0)=>{
      const obj=new T.Mesh(new T.SphereGeometry(1,20,14),new T.MeshStandardMaterial({
        color:tint,roughness:gloss?clamp(.65-gloss*.005,.16,.51):.76}))
      obj.receiveShadow=true
      obj.scale.set(rz*s,ry*s,rx*s)
      obj.position.set(z*s,(floor-y)*s,(x-ax)*s).sub(this.rest[4])
      head.add(obj)
      return obj
    }
    if(this.kind!=='wolf'&&!hare){
      const dog=this.kind==='fox',deer=this.kind==='roe'
      const [x,y,z,rx,ry]=dog?[158,213,62,13,10]:deer?[336,172,66,16,10]:[258,283,110,13,10]
      if(dog)ell(42,284,0,14,12,25,0x211c1e,30)
      else if(deer)ell(226,233,0,14,14,29,0x252326,38)
      else ell(46,479,0,27,34,52,0x554847,15).rotation.z=.64
      for(const sign of [-1,1]){
        this.eyes.push(ell(x,y,z*sign,rx,ry,9,0x1e1514,45))
        this.eyes.push(ell(x-2,y,(z+6)*sign,rx*.74,ry*.85,5,dog?0xbd6c27:0x583119,24))
        this.eyes.push(ell(x-3,y,(z+10)*sign,dog?2.8:rx*.56,dog?6.6:5,3,0x0b0908,66))
        this.eyes.push(ell(x-5,y-3,(z+12)*sign,1.9,1.45,1.8,0xebefff))
        if(!dog&&!deer)ell(28,471,sign*27,12,14,9,0x130e0c)
      }
      return
    }
    if(!hare){
      this.eyes.push(...wolfFeatures(head,this.rest[4],this.lids))
      ell(102,308,0,53,6.1,42,0x1a1618)
      ell(46,292,0,19,5,21,0x30292b)
      return
    }
    ell(94,426,0,17,13,31,0x5b4741,28)
    ell(104,452,0,8,16,10,0x75635c)
    for(const sign of [-1,1]){
      this.eyes.push(ell(200,327,sign*121,22,18,17,0x4a2d17,57))
      this.eyes.push(ell(199,327,sign*131,15,12,9,0x141519,72))
      this.eyes.push(ell(192,318,sign*137,4,3,2,0xeeeeff))
    }
  }
  motion=new Locomotion()
  private braking?:Braking
  private plane=new T.Quaternion()
  private ray=new V()
  private target=new V()
  private lane(first:number,end:number,offset:number){
    // Offset each segment by a fixed share of the lane, using a rotation.
    // Dividing by hip-to-toe distance when the limb folds makes feet jerk
    // outwards and then snap back. Link lengths here are constant.
    const b=this.bones,r=this.rest
    for(let i=first;i<end;i++){
      const v=this.ray.copy(r[i+1]).sub(r[i]).applyQuaternion(b[i].quaternion)
      const deltaX=offset*(i===first?.27:i===first+1?.46:.27)
      const x=v.x+deltaX
      const yz=Math.sqrt(Math.max(0,(v.lengthSq()-x*x)/(v.y*v.y+v.z*v.z)))
      this.target.set(x,v.y*yz,v.z*yz)
      b[i+1].position.copy(this.target).add(b[i].position)
      this.plane.setFromUnitVectors(v.normalize(),this.target.normalize())
      b[i].quaternion.premultiply(this.plane)
    }
  }
  private foot=new V()
  private arcFoot=new V()
  private arcDistal=new V()
  private arcAim=new V()
  private arcBend=new V()
  private arcOld=new V()
  // When the ribcage rolls onto the bank the world vertical stops
  // coinciding with the local vertical. Let the lower pair rest on the
  // surface and the upper pair drape across them. Rotate each chain as a
  // unit so the elbow and hock keep their angles and segment lengths.
  private settleLimbs(t:number,flat:boolean){
    if(this.kind==='wolf'||t<=.26)return
    const b=this.bones,body=this.group
    const up=this.ray.set(0,1,0).applyQuaternion(this.plane.copy(body.quaternion).invert())
    const padding={hare:.027,roe:.034,boar:.041,fox:.024}[this.kind]
    for(const id of [20,28,15,24]){
      const high=id===15||id===24
      const ease=smooth(high?.32:.26,high?.62:.479,t)
      if(!ease)continue
      // The lower thigh and shoulder already carry the weight. Let the
      // pasterns and shanks take up the small remaining drop on this side.
      const start=high?id-(id<=20?4:3):id-(id<=20?2:1)
      const joint=b[start].position,foot=b[id].position
      const above=padding*(high?2.36:1)
      const axis=this.arcOld.subVectors(foot,joint)
      const length=axis.length()
      axis.normalize()
      const vertical=axis.dot(up)
      const dir=this.arcAim.copy(axis).addScaledVector(up,-vertical).normalize()
      const target=this.arcFoot.copy(foot)
      let rise=vertical
      for(let j=0;j<3;j++){
        const world=this.target.copy(target).applyQuaternion(body.quaternion).add(body.position)
        const diff=above+(flat?0:ground(world.x,world.z))-world.y
        rise=clamp(rise+diff/length,-.59,.23)
        target.copy(joint).addScaledVector(up,rise*length)
          .addScaledVector(dir,length*Math.sqrt(1-rise*rise))
      }
      const goal=this.arcBend.copy(foot).lerp(target,ease).sub(joint).normalize()
      const turn=this.plane.setFromUnitVectors(axis,goal)
      for(let j=start;j<=id;j++){
        b[j].quaternion.premultiply(turn)
        if(j>start)b[j].position.sub(joint).applyQuaternion(turn).add(joint)
      }
    }
  }
  // Preserve the stride's joint angles by aiming the whole leg at the
  // footprint. The snow contact solve below handles height on sloping ground.
  private followTrack(h:Hunt,weight:number){
    const a=h.wolf,b=this.bones,r=this.rest
    if(!a.legs||!weight)return
    const c=Math.cos(a.yaw),s=Math.sin(a.yaw)
    const curvature=clamp(a.turn/Math.max(a.speed,2.9),-.75,.75)
    const lean=-h.bend*mix(.095,.29,smooth(2,10,a.speed))
    for(let i=0;i<4;i++){
      const anchor=h.supports[i]
      const q=a.legs[i],fore=i<2,last=fore?15+i*5:24+(i-2)*4,first=last-3
      const base=b[first].position
      const toe=b[last].position
      const sign=i%2?1:-1
      // Start aiming during swing so touchdown doesn't snap the toes
      // sideways, and release the old footprint gradually after toe-off.
      const tangent=trackLane(i,clamp(toe.z,-.695,.68),curvature)
      let x=mix(toe.x,tangent,q<1?1:.48+.52*smooth(1.38,1.97,q))
      let z=0,turn=0
      if(anchor&&q<1.26){
        const dx=anchor.x-a.x,dz=anchor.z-a.z
        const planted=smooth(1.26,1,q)*smooth(-.03,.095,q)
        x=mix(x,dx*c+dz*s,planted)
        z=clamp(-dx*s+dz*c-toe.z,-.06,.06)*planted
        turn=clamp(a.yaw-anchor.yaw,-.45,.45)*planted
      }
      x=(x+Math.sin(lean)*toe.y)/Math.cos(lean)
      x=clamp(sign*Math.max(.04,sign*x)-toe.x,-.14,.14)
      const old=this.arcOld.subVectors(toe,base)
      const goal=this.arcAim.copy(old)
      goal.x+=weight*x
      goal.z+=weight*z
      if(q<1.17&&old.y<-.3){
        const height=Math.sqrt(Math.max(.01,old.lengthSq()-goal.x**2-goal.z**2))
        goal.y+=clamp(-height-old.y,-.028,.028)*smooth(1.17,1,q)
      }
      this.plane.setFromUnitVectors(old.normalize(),goal.normalize())
      for(let j=first;j<last;j++){
        b[j].quaternion.premultiply(this.plane)
        b[j+1].position.subVectors(r[j+1],r[j]).applyQuaternion(b[j].quaternion).add(b[j].position)
      }
      b[last].rotation.y+=turn*weight
    }
  }
  // Each pair steps around the same point as the walking turn. The outside
  // pair covers more ground. Invert the arc under each loaded paw, then
  // bring it forward on the unloaded half of its stride. The two-link solve
  // leaves each elbow and stifle on its own side of the bend plane.
  private pivot(phase:number,weight:number,sign:number){
    const b=this.bones,r=this.rest
    const align=(i:number,vector:T.Vector3)=>{
      const link=this.ray.copy(r[i+1]).sub(r[i]).applyQuaternion(b[i].quaternion)
      const length=link.length()
      this.plane.setFromUnitVectors(link.normalize(),vector.normalize())
      b[i].quaternion.premultiply(this.plane)
      b[i+1].position.copy(b[i].position).addScaledVector(vector,length)
    }
    for(let i=0;i<4;i++){
      const fore=i<2,last=fore?15+i*5:24+(i-2)*4,from=last-3
      const q=pivotClock(phase,i)
      const swing=clamp((q-.52)/.48)
      const lift=Math.sin(swing*Math.PI)**2
      const theta=sign*pivotStride*(q-.26-smooth(0,1,swing))
      const {x,z}=turnFoot(i,sign,theta)
      const foot=this.arcFoot.set(x,r[last].y+(fore?.074:.079)*lift,z)
      foot.lerp(b[last].position,1-weight)
      const base=b[from].position
      const distal=this.arcDistal.subVectors(b[last].position,b[last-1].position)
      // Roll the front pastern back as the loaded paw passes the shoulder.
      // Keeping the neutral angle here would straighten the elbow too far
      // and force the wrist to bend the wrong way at toe-off.
      const roll=fore?.05+.45*lift+.32*smooth(-.36,-.19,z):.12*lift
      distal.applyAxisAngle(this.target.set(1,0,0),-weight*roll)
      const aim=this.arcAim.copy(foot).sub(distal).sub(base)
      const l0=r[from+1].distanceTo(r[from]),l1=r[from+2].distanceTo(r[from+1])
      const distance=clamp(aim.length(),Math.abs(l0-l1)+.001,l0+l1-.001)
      const along=(l0*l0-l1*l1+distance*distance)/(2*distance)
      aim.normalize()
      const bend=this.arcBend.subVectors(b[from+1].position,base)
      const old=this.arcOld.subVectors(b[from+2].position,base).normalize()
      bend.addScaledVector(old,-bend.dot(old))
      bend.addScaledVector(aim,-bend.dot(aim)).normalize()
      const elbow=bend.multiplyScalar(Math.sqrt(Math.max(0,l0*l0-along*along))).addScaledVector(aim,along)
      const shin=aim.multiplyScalar(distance).sub(elbow)
      align(from,elbow)
      align(from+1,shin)
      align(from+2,distal)
      b[last].rotation.y+=theta*weight
      b[last].rotation.x-=lift*weight*.2
    }
  }
  private clearance(last:number,flat:boolean){
    const foot=this.foot.copy(this.bones[last].position).applyQuaternion(this.group.quaternion).add(this.group.position)
    // A compact toe pad rolls forward as the wrist leaves the snow.
    const tip=this.hare?.046:this.kind==='roe'?.032:.056*this.size
    const inclination=this.bones[last].rotation.x
    const pad=this.rest[last].y
    const height=pad*Math.cos(inclination)+Math.max(0,-tip*Math.sin(inclination))
    return foot.y-(flat?0:ground(foot.x,foot.z))-height
  }
  private plant(flat:boolean,legs?:number[],moving=0){
    const b=this.bones,r=this.rest
    const size=this.size
    const paws=[15,20,24,28]
    // Remember which paws the clip planted before correcting any of them.
    const supports=paws.map((last,j)=>{
      const y=b[last].position.y-r[last].y
      const auto=smooth(size*.032,size*.002,y)
      if(!legs||moving<=0)return auto
      const clock=legs[j]
      const swing=Math.min(clock-1,2-clock)
      const support=smooth(.16,.009,swing)*mix(1,auto,.74*smooth(.005,.097,swing))
      return mix(auto,support,moving)
    })
    // At gait changes the torso and a recovering foot may be at different
    // phases. Keep that paw off the ground in the middle of the swing.
    const airborne=legs?.map(q=>q<1?0:.04*moving*smooth(.06,.32,Math.min(q-1,2-q)))
    if(!flat||moving>0){
      // Fit a tangent line through the load-bearing paws on convex banks.
      // Weight by the clip's contact envelope to avoid snapping at toe-off.
      let mass=0,lever=0,error=0,lever2=0,torque=0
      for(let j=0;j<4;j++){
        const q=legs?.[j]??.5
        const swing=q>1?Math.min(q-1,2-q):-Math.min(q,1-q)*.19
        const underlying=smooth(.04*size,.004*size,b[paws[j]].position.y-r[paws[j]].y)
        const w=supports[j]*(1-(1-underlying)*smooth(-.02,.087,swing))
        if(w===0)continue
        const reach=-b[paws[j]].position.z
        const depth=this.clearance(paws[j],flat)
        mass+=w
        error+=w*depth
        lever+=w*reach
        lever2+=w*reach*reach
        torque+=w*depth*reach
      }
      const tilt=(lever*error-mass*torque)/((.036+moving*.072)*size*size+mass*lever2-lever*lever)
      const raise=-(error+lever*tilt)/(.22+moving*.34+mass)
      this.group.rotation.x+=clamp(tilt,-.098,.098)
      this.group.position.y+=clamp(raise,-.06*size,.06*size)
    }
    for(let iter=0;iter<3;iter++){
      let deepest=-Infinity,worst=0
      for(const [index,last] of paws.entries()){
        const clearance=this.clearance(last,flat)-(airborne?.[index]??0)
        const loading=supports[index]
        // A soft constraint only near contact. In midair retain the source
        // animation. Slopes change the foot height, never the segment scale.
        if(clearance>.001 && loading<.01)continue
        const lift=clamp(-clearance*(clearance<0?1:loading),-.046*size,.064*size)
        const first=last<21?last-4:last-3
        if(Math.abs(lift)>.001*size){
          let aa=.002*size*size,ab=0,bb=.021*size*size
          for(let i=first;i<last;i++){
            const v=b[i+1].position,q=b[i].position
            const dy=v.y-q.y,dz=v.z-q.z
            aa+=dz*dz;ab-=dz*dy;bb+=dy*dy
          }
          // Damped least squares. Distribute the height adjustment across
          // all segments with a bound on the change of joint angle.
          const norm=lift/(aa*bb-ab*ab)
          for(let i=first;i<last;i++){
            const v=b[i+1].position,q=b[i].position
            const theta=norm*(-bb*(v.z-q.z)-ab*(v.y-q.y))
            b[i].rotation.x+=clamp(theta,iter===0?-.068:-.035,iter===0?.068:.035)
          }
          for(let i=first+1;i<=last;i++)
            b[i].position.copy(r[i]).sub(r[i-1]).applyQuaternion(b[i-1].quaternion).add(b[i-1].position)
        }
        const remaining=this.clearance(last,flat)
        deepest=Math.max(deepest,-remaining)
        worst=Math.max(worst,remaining*loading)

      }
      if(deepest>0)this.group.position.y+=deepest
      if(deepest<.003*size&&worst<.004*size)break
    }
  }
  animate(hunt:Hunt,t:number,flat=false){
    const kind=this.kind,hare=this.hare,wolf=kind==='wolf'
    const a=wolf?hunt.wolf:hunt.animals[kind]
    const feeding=(hunt.phase==='feeding'||hunt.phase==='won')&&(wolf||kind===hunt.target)
    const p=this.motion.animate(hunt,t,kind)
    const b=this.bones,r=this.rest
    const gnd=flat?0:ground(a.x,a.z)
    const c=Math.cos(a.yaw),s=Math.sin(a.yaw)
    const dy=(f:number,right=0)=>flat?0:ground(a.x+s*f+c*right,a.z-c*f+s*right)-gnd
    const half=hare?.139:.35*this.size
    const pitch=clamp(Math.atan2(dy(half)-dy(-half),half*2),-.42,.42)
    const cross=clamp(Math.atan2(dy(0,.17)-dy(0,-.17),.34),-.32,.32)
    const travel=feeding?(hunt.contact?.[wolf?'wolf':'quarry']?.speed??0):a.speed
    const speed=(wolf?smooth(.03,1.75,travel):preyWeight(travel,hunt.animals[kind]))
      *(feeding?1-smooth(0,.38,hunt.finishTime):1)
    const lean=wolf?-hunt.bend*mix(.095,.29,smooth(2,10,travel))*speed*(1-smooth(0,.35,hunt.finishTime))
      :clamp(-a.turn*(hare?.036:.062)*speed,-.2,.2)
    // Rotate about the surface at the feet. Offsets and all bone vectors
    // keep their length, including during blends between gaits.
    const settle=feeding?smooth(0,.35,hunt.finishTime):0
    // At rest the left forepaw is slightly ahead. The right hock rests
    // under the hip, leaving the other hind leg extended. Adjust whole
    // joint chains with equal vertical reach, then let plant() refine
    // contact on the bank. Release the stance on the first weight shift.
    if(wolf&&!flat&&!feeding){
      const stance=(1-speed)*smooth(1.59,.05,Math.abs(hunt.pivotSpeed))
        *smooth(.17,.0,a.lift)*(hunt.lunge?smooth(.14,.0,strideTime-hunt.lunge):1)
      p[11]-=.036*stance;p[12]+=.08*stance;p[13]+=.105*stance;p[14]+=.106*stance
      p[17]-=.09*stance;p[18]-=.16*stance;p[19]-=.153*stance
      p[21]-=.072*stance;p[22]-=.02*stance;p[23]-=.124*stance
      p[25]+=.214*stance;p[26]+=.09*stance;p[27]+=.106*stance
    }
    this.breathing.value.set(t,
      mix(Math.sin(t*(hare?4.7:2.9)),Math.cos(a.cycle*Math.PI*2),speed)*(feeding&&!wolf?1-settle:1),
      wolf?hunt.follow:clamp(a.turn*.12,-1,1),speed)
    const air=feeding?(hunt.contact?.[wolf?'wolf':'quarry']?.lift??0)*(1-settle):a.lift
    this.group.position.set(a.x,gnd+air,a.z)
    this.group.rotation.set(pitch,-a.yaw,cross+lean,'YXZ')
    if(!wolf&&feeding){
      const w=hunt.wolf
      const bite=fauna[kind].bite-.01
      const x=w.x+bite*Math.sin(w.yaw),z=w.z-bite*Math.cos(w.yaw)
      const fall=hunt.contact?settle:1
      const {center,forward,turn}=resting[kind]
      const anchorX=hunt.contact?a.x:x,anchorZ=hunt.contact?a.z:z
      const yaw=a.yaw+delta(a.yaw,w.yaw+turn)*fall
      const roll=-Math.PI*.5*fall,spread=-Math.sin(roll)
      const c=Math.cos(yaw),s=Math.sin(yaw)
      const base=flat?0:ground(anchorX,anchorZ)
      const gradient=(dx:number,dz:number)=>flat?0:Math.atan2(
        ground(anchorX+dx*.22,anchorZ+dz*.22)-ground(anchorX-dx*.22,anchorZ-dz*.22),.44)
      const slope=clamp(gradient(s,-c),-.4,.4)
      const bank=clamp(gradient(c,s),-.32,.32)
      // Roll around the torso, with the feet on the far side of the wolf.
      // The ground pivot alone would displace a roe by over half a metre.
      this.group.rotation.set(mix(pitch,slope,fall),-yaw,mix(cross+lean,bank,fall),'YXZ')
      this.group.position.set(-center*spread,fauna[kind].fall*spread,forward*fall)
        .applyQuaternion(this.group.quaternion)
      this.group.position.x+=anchorX
      this.group.position.y+=base+air
      this.group.position.z+=anchorZ
      this.group.rotation.z+=roll
    }
    let look=0
    if(!wolf){
      const alert=hunt.animals[kind].alert
      const turn=clamp(delta(a.yaw,bearing(a,hunt.wolf)),-.83,.83)
      look=(1-settle)*(1-speed)*(.23*Math.sin(t*1.6)*(1-alert)-.65*turn*alert)
    }
    else{
      const seeking=smooth(3.21,2.2,hunt.sniff)*smooth(.12,.76,hunt.sniff)
      const point=clamp(delta(a.yaw,bearing(a,hunt.sensedAt)),-.8,.8)
      look=-point*seeking-(hunt.gaze*.41+hunt.bend*.19)*(1-settle)+.106*Math.sin(t*.89)*(1-speed)*(feeding?.26:1)
    }
    // The forequarters lead the turn. The pelvis follows the heading lag
    // of the previous bound while the outside feet take a wider arc.
    const bend=wolf?-hunt.bend*.17*(1-settle):-a.turn*(hare?.039:.034)*speed
    b[0].position.copy(r[0])
    if(wolf)b[0].position.x+=.029*hunt.follow*(1-settle)
    b[0].position.y+=p[30]
    b[0].position.z-=p[29]
    for(let i=0;i<29;i++){
      const pr=parent[i]
      if(i>0)b[i].position.copy(r[i]).sub(r[pr]).applyQuaternion(b[pr].quaternion).add(b[pr].position)
      let yaw=i<3?(i-1)*bend:i===3?look*.41:i<8?look:0
      if(wolf&&i===0)yaw=hunt.follow*.16*(1-settle)
      if(wolf&&i===1)yaw=bend*.52
      let tilt=p[i],roll=0
      if(i===6||i===7){
        const twitch=Math.pow(Math.max(Math.sin(t*2.23+i*2.1),0),19)*(feeding&&!wolf?1-settle:1)
        tilt+=twitch*.14
        roll=(i===7?1:-1)*(-.063+twitch*.105)
        if(hare)roll+=clamp(a.turn*.031,-.108,.108)*speed
      }
      if(i>=8&&i<=10&&!hare){
        yaw=.17*Math.sin(t*2-i*.47)+(wolf?hunt.follow*(.21+.068*(i-8)):-a.turn*.15)*(1-settle)
        roll=.085*Math.sin(t*2.68-i*.6)
        // A travelling wave from the rump reaches the tail tip after the
        // base. The clips remain exactly periodic in the motion viewer.
        if(!flat&&(wolf||kind==='fox')){
          const delay=(i-8)*.70
          const wave=Math.sin(a.cycle*Math.PI*2-delay-.6)
          tilt+=speed*(.032+.019*(i-8))*wave
          yaw+=speed*.058*Math.sin(t*4.1-delay)
        }
        if(feeding&&!wolf){yaw*=1-settle;roll*=1-settle}
      }
      if(i>3&&i<8)tilt-=pitch*.27
      b[i].rotation.set(tilt,yaw,roll,'YXZ')
    }
    if(speed>0){
      const gallop=wolf?hunt.contact?.gallop??hunt.gallop:1
      const split=hare?.8:kind==='boar'?.59:kind==='roe'?.42:.37
      const phase=a.cycle
      // The hind feet pass outside the forefeet. The path is locked to the
      // stride before the limbs approach each other, even on uneven terrain.
      const sweep=.5+.5*Math.cos((phase-split)*2*Math.PI)
      for(let side=0;side<2;side++){
        const sign=side===0?-1:1
        const local=.5+.5*Math.cos((phase-.44-.5*side)*2*Math.PI)
        const drift=mix(.6+.4*local,.58+.42*sweep,gallop)*speed*this.size
        const front=12+5*side,hind=21+4*side
        const narrow=hare?.045:kind==='roe'?.023:kind==='fox'?.037:.034
        const wide=hare?.098:kind==='roe'?.038:kind==='fox'?.059:kind==='boar'?.063:.062
        const sideStep=hare?clamp(-a.turn*.0028,-.012,.012)*speed:0
        this.lane(front,front+3,-sign*narrow*drift+sideStep)
        this.lane(hind,hind+3,sign*wide*drift+sideStep*.67)
      }
    }
    if(wolf&&!feeding&&hunt.lunge===0){
      const weight=smooth(.03,1.75,Math.abs(hunt.pivotSpeed))*smooth(1.85,.1,travel)
      if(weight>0)this.pivot(hunt.pivotPhase,weight,Math.sign(hunt.pivotSpeed))
    }
    if(air<.006 && !(feeding&&!wolf)){
      const weight=wolf&&!feeding&&hunt.lunge===0?smooth(1.7,3.8,Math.min(hunt.progressSpeed,a.speed)):0
      const curve=Math.max(Math.abs(hunt.bend),Math.abs(hunt.follow),Math.abs(a.turn)*.32)
      if(weight>0)this.followTrack(hunt,weight*smooth(.018,.21,curve))
      this.plant(flat,weight?a.legs:undefined,weight)
    }
    if(feeding&&!wolf)this.settleLimbs(hunt.finishTime,flat)
    if(wolf&&feeding&&hunt.contact){
      this.braking??=new Braking()
      this.braking.apply(hunt,b,r,this.group,flat,(i,j,x)=>this.lane(i,j,x))
    }
    if(wolf){
      this.lids.value=smooth(.98,.999,Math.cos(t*1.67+.55*Math.sin(t*.92)))
    }else{
      const blink=feeding?1-.996*settle:1-.92*smooth(.976,.999,Math.cos(t*1.67))
      for(const e of this.eyes){
        if(!e.userData.height)e.userData.height=e.scale.y
        e.scale.y=e.userData.height*blink
      }
    }
    this.group.updateMatrixWorld(true)
    this.mouth.set(0,-.077,-.212).applyMatrix4(this.bones[4].matrixWorld)
  }
}
