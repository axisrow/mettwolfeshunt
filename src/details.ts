import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {type Species} from './fauna.ts'
import {random} from './math.ts'

// Group rigid details by parent joint. The pads must roll with the wrist,
// including in slow motion. Hares have fur on their soles, not exposed pads.
export function anatomy(kind:Species,bones:T.Bone[],bind:T.Vector3[]){
  const extras:T.Mesh[]=[]
  const canine=kind==='wolf'||kind==='fox'
  const scale=kind==='fox'?.55:1
  const padMaterial=new T.MeshStandardMaterial({roughness:.71,vertexColors:true})
  const definition=(parent:number,parts:T.BufferGeometry[],material:T.Material)=>{
    if(!parts.length)return
    const m=new T.Mesh(mergeGeometries(parts),material)
    bones[parent].add(m)
    m.receiveShadow=true
    extras.push(m)
  }
  const ell=(x:number,y:number,z:number,rx:number,ry:number,rz:number,tint:number,tilt=0)=>{
    const g=new T.SphereGeometry(1,10,7)
    const col=new T.Color(tint)
    const p=g.attributes.position
    const rgb=new Float32Array(p.count*3)
    for(let i=0;i<p.count;i++)col.toArray(rgb,3*i)
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    return g.scale(rx,ry,rz).rotateX(tilt).translate(x,y,z)
  }
  for(const id of [15,20,24,28]){
    const y=-bind[id].y,parts:T.BufferGeometry[]=[]
    if(canine){
      const k=scale
      parts.push(ell(0,y+.004*k,.002*k,.035*k,.008*k,.027*k,0x443832))
      for(const j of [-1.5,-.5,.5,1.5]){
        const dz=(id<21?-.07:-.067)+.012*Math.abs(j)
        parts.push(ell(j*.021*k,y+.0025*k,dz*k,.0108*k,.0054*k,.016*k,0x342f2d))
        const nail=new T.ConeGeometry(.0048*k,.022*k,7).rotateX(-1.88)
        nail.translate(j*.021*k,y+.012*k,(dz-.018)*k)
        const rgb=new Float32Array(nail.attributes.position.count*3).fill(.047)
        nail.setAttribute('color',new T.BufferAttribute(rgb,3))
        parts.push(nail)
      }
    }else if(kind==='roe'||kind==='boar'){
      const k=kind==='boar'?1.29:1
      for(const side of [-1,1])parts.push(ell(.013*k*side,y+.012*k,-.011*k,.014*k,.014*k,.03*k,0x433833,.15))
    }else if(kind==='hare'){
      // The opossum's bare toes are painted on its coat.
      for(const j of [-1,0,1])parts.push(ell(.012*j,y+.004,-.05+Math.abs(j)*.005,.007,.0065,.014,0xd4cac0))
    }
    definition(id,parts,padMaterial)
  }
  // Fine, tapered whiskers arc back toward the cheeks. Absolute coordinates
  // match the native (metre) bind pose, then move with the skull.
  const face:T.BufferGeometry[]=[],rng=random(19)
  const [offset,width,length,rise,z0]={
    wolf:[-.011,.043,.088,-.079,-.166],fox:[-.003,.029,.052,-.043,-.092],
    hare:[-.006,.039,.061,-.018,-.092],roe:[-.011,.026,.031,-.032,-.118],
    boar:[-.01,.055,.051,-.1,-.151],opossum:[-.002,.02,.078,-.016,-.084]
  }[kind]
  for(const sign of [-1,1])for(let i=0;i<11;i++){
    const a=width+offset*rng(),b=rise+(rng()-.5)*.021,c=z0+rng()*.021
    const span=length*(.6+.5*rng()),angle=(rng()-.64)*.81
    const curve=new T.QuadraticBezierCurve3(
      new T.Vector3(a*sign,b,c),
      new T.Vector3((a+span*.73)*sign,b+angle*span*.37+.01,c-span*.09),
      new T.Vector3((a+span)*sign,b+angle*span,c+span*(rng()-.22)))
    const g=new T.TubeGeometry(curve,6,.00051,3,false)
    const p=g.attributes.position
    for(let k=0;k<p.count;k++){
      const t=g.attributes.uv.getX(k)
      const v=new T.Vector3().fromBufferAttribute(p,k).lerp(curve.getPointAt(t),t*.85)
      p.setXYZ(k,v.x,v.y,v.z)
    }
    face.push(g)
  }
  definition(4,face,new T.MeshStandardMaterial({color:kind==='hare'||kind==='opossum'?0xe8dfce:0x8e8279,roughness:.88}))
  return extras
}
