import * as T from 'three'
import {type Hunt,type Paw} from './hunt.ts'
import {type Creature} from './animal.ts'
import {brace} from './braking.ts'
import {ground,ice} from './terrain.ts'
import {type Point,dist,smooth,clamp,offset} from './math.ts'

// The simulation records steps from the gait, even on a skipped frame.
// The opening stance and the last steps after the catch instead depend
// on the final, slope-corrected skeleton. Keep them out of the hunt's
// sound, scent, prediction and collision event stream.
export class PlantedMarks {
  private last?:Paw
  private length=0
  private leave=new Array<Paw|undefined>(4)
  private bank:Paw[]=[]
  private combined:Paw[]=[]
  private position=new T.Vector3()
  reset(){
    this.bank=[]
    this.combined=[]
    this.length=0
    this.leave.fill(undefined)
    this.last=undefined
  }
  update(h:Hunt,wolf:Creature){
    const trail=h.trail,last=trail[trail.length-1]
    let dirty=last!==this.last||trail.length!==this.length
    const still=h.wolf.speed<.11&&Math.abs(h.pivotSpeed)<.092
    if((still||h.missed>0)&&!h.lunge&&h.wolf.lift<.025){
      for(const [foot,{id,down}] of brace.entries()){
        if(h.contact&&h.finishTime<down)continue
        const q=this.position.setFromMatrixPosition(wolf.bones[id].matrixWorld)
        if(Math.abs(q.y-ground(q.x,q.z)-wolf.rest[id].y)>.014)continue
        const p=offset(q,h.wolf.yaw,.027)
        const prev=this.leave[foot]
        if(prev&&dist(p,prev)<.084)continue
        const step:Paw={...p,kind:'wolf',yaw:h.wolf.yaw,time:h.elapsed,foot}
        this.leave[foot]=step
        this.bank.push(step)
        if(this.bank.length>128)this.bank.shift()
        dirty=true
      }
    }
    if(dirty){
      this.last=last
      this.length=trail.length
      this.combined=trail.concat(this.bank)
    }
    return this.combined
  }
}

// A 1-channel moving height field, anchored on exact multiples of the texel
// size. Moving the window cannot make an old footprint swim along the trail.
const metres=16
const samples=96
const dim=samples*metres
const neutral=137
export const snowDivisions=75
const cell=30/snowDivisions
type Pad=[x:number,z:number,rx:number,rz:number,slope:number,pressure:number]

// Pad centres in centimetres. The local negative Z axis is the animal's
// forward direction. A hare leaves a long, fur-lined hind-foot depression.
const wolf:Pad[]=[[0,2.1,3.8,3.5,0,1]]
const fox:Pad[]=[],roe:Pad[]=[],boar:Pad[]=[],opossum:Pad[]=[]
const fore:Pad[]=[[0,.6,3.2,4.1,0,.81]]
const hind:Pad[]=[[0,1.3,4.1,7.2,0,.94]]
for(const k of [-1,1]){
  wolf.push([k*1.86,-3.85,1.81,2.77,k*.14,.91],[k*4.64,-1.7,1.54,2.52,k*.26,.86],
            [k*1.53,-6.42,.64,1.42,0,.53])
  roe.push([k*1.58,0,1.62,4.33,k*.22,1])
  boar.push([k*2.18,-.34,2.53,4.48,k*.21,1],[k*3.35,4.78,1.29,1.68,k*.48,.6])
  fore.push([k*1.44,-3.32,1.74,2.1,k*.1,.89])
  hind.push([k*2.02,-5.24,2.13,2.57,k*.17,.89])
}
for(const [x,z,r,h,t,a] of wolf)fox.push([x*.68,z*.67,r*.66,h*.72,t,a*.84])
// A plantigrade hand-like print: a palm and five splayed toes on every foot.
opossum.push([0,1.3,2.2,2.5,0,1])
for(const i of [-2,-1,0,1,2])opossum.push([i*1.75,-2.9+Math.abs(i)*.55,1.05,1.5,i*.2,.82])
const pads={wolf,fox,roe,boar,opossum,fore,hind}

// A step is immutable once it enters the trail. Rasterize the pads in
// world texels just once. The depth window scrolls in whole metres so
// only the destination address and the fade at its rim change afterwards.
type Impression={base:number,offset:Int16Array,pressure:Float64Array,powder:number,weight:number}
function impress(p:Paw):Impression{
  const px=p.x*samples-.5,pz=p.z*samples-.5
  const cos=Math.cos(p.yaw),sin=Math.sin(p.yaw)
  const set=p.kind==='hare'?p.foot<2?pads.fore:pads.hind:pads[p.kind]
  const phase=Math.floor((p.time+14.2)*131-p.foot*511)
  const base=Math.floor(px)+Math.floor(pz)*dim
  const offset:number[]=[],pressure:number[]=[]
  const unit=samples*.01
  for(const [x,z,rx,rz,slope,strength] of set){
    const u=px+(x*cos-z*sin)*unit,v=pz+(x*sin+z*cos)*unit
    const radius=(Math.max(rx,rz)+3.6)*unit
    const left=Math.floor(u-radius),right=Math.ceil(u+radius)
    const top=Math.floor(v-radius),bottom=Math.ceil(v+radius)
    for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
      const dx=(i-u)/unit,dz=(j-v)/unit
      const f=dz*cos-dx*sin,side=dx*cos+dz*sin-f*slope
      const d=(Math.sqrt((side/rx)**2+(f/rz)**2)-1)*Math.min(rx,rz)
      if(d>3.32)continue
      const a=i+j*73+phase
      const noise=((Math.imul(a^(a>>>11),17482713)>>>4)&255)/255-.5
      const pad=smooth(1.13,-1.13,d+.36*noise)
      const ridge=smooth(.03,1.29,d)*smooth(3.21,1.25,d)
      const h=strength*((128+noise*14)*pad-(32+16*noise)*ridge)
      if(h!==0){
        offset.push(i+j*dim-base)
        pressure.push(h)
      }
    }
  }
  const powder=smooth(-.32,.19,ice(p.x,p.z))
  const weight=p.kind==='wolf'?1:p.kind==='hare'?.69:p.kind==='fox'?.78:p.kind==='opossum'?.55:1
  return {base,offset:Int16Array.from(offset),pressure:Float64Array.from(pressure),powder,weight}
}

export class SnowDepth {
  data=new Uint8Array(dim*dim).fill(neutral)
  texture=new T.DataTexture(this.data,dim,dim,T.RedFormat)
  // x,z corner, reciprocal window size and reciprocal sample spacing.
  origin=new T.Vector4(Infinity,Infinity,1/metres,1/dim)
  last?:Paw
  private previous?:Paw[]
  private cache=new WeakMap<Paw,Impression>()
  private visible:Paw[]=[]
  private pending:Paw[]=[]
  lastLength=0
  marks:Paw[]=[]
  constructor(){
    this.texture.magFilter=this.texture.minFilter=T.LinearFilter
    this.texture.needsUpdate=true
  }
  update(trail:Paw[],focus:Point){
    const o=this.origin
    const x=Math.round(focus.x)-metres/2,z=Math.round(focus.z)-metres/2
    const last=trail[trail.length-1]
    if(x===o.x&&z===o.y&&this.previous===trail&&this.last===last&&this.lastLength===trail.length)return false
    this.previous=trail
    this.last=last
    this.lastLength=trail.length
    // Ignore steps taken by distant prey. They still enter the field when
    // the wolf follows that trail, including after a jump or a restart.
    const next=this.pending
    next.length=0
    let dirty=x!==o.x||z!==o.y
    for(const p of trail){
      const u=p.x-x,v=p.z-z
      // The largest impression fits in this 16 cm clear border.
      if(u<=.16||v<=.16||u>=metres-.16||v>=metres-.16)continue
      if(p!==this.visible[next.length])dirty=true
      next.push(p)
    }
    if(!dirty&&this.visible.length===next.length)return false
    this.pending=this.visible
    this.visible=next
    o.set(x,z,1/metres,1/dim)
    const buf=this.data,first=(x+z*dim)*samples
    buf.fill(neutral)
    this.marks.length=0
    for(const p of next){
      let print=this.cache.get(p)
      if(!print)this.cache.set(p,print=impress(p))
      const {base,pressure,offset,powder,weight}=print
      const u=p.x-x,v=p.z-z
      const fade=smooth(.16,1.14,Math.min(u,v,metres-u,metres-v))
      const power=weight*fade*(.34+.66*powder)
      // Overlaps retain the deeper pad and the highest uncompacted lip.
      for(let i=0;i<offset.length;i++){
        const index=base-first+offset[i],old=buf[index]-neutral,h=pressure[i]*power
        if(h>0&&h>old||h<old&&old<=0)buf[index]=clamp(Math.round(neutral+h),0,255)
      }
      if(powder>.03)this.marks.push(p)
    }
    this.texture.needsUpdate=true
    return true
  }
  sample(x:number,z:number){
    const u=clamp(Math.floor((x-this.origin.x)*samples),0,dim-1)
    const v=clamp(Math.floor((z-this.origin.y)*samples),0,dim-1)
    return (neutral-this.data[u+v*dim])*.0003
  }
}

export type Tile={mesh:T.Mesh,light:T.BufferGeometry,coarse:T.BufferGeometry,fine?:T.BufferGeometry,pt:Point}
const row=snowDivisions+3
const capacity=440
const corners=['elev','bankDepth','nx','nz'] as const
const tileKey=(x:number,z:number)=>Math.floor(x/30)+Math.floor(z/30)*64

// Replace only 40 cm cells touched by a print with 20 mm geometry. The
// extra mesh and its parent share all four edges, even across a tile border.
// The same continuous displacement is used in the vertex and pixel stages.
export class SnowCells {
  depth:SnowDepth
  mesh:T.Mesh<T.InstancedBufferGeometry,T.Material>
  tiles=new Map<number,Tile>()
  private changed=new Map<T.BufferGeometry,number[]>()
  private active=new Set<number>()
  private quality=''
  constructor(tiles:Tile[],material:T.Material,depth:SnowDepth){
    this.depth=depth
    for(const t of tiles)this.tiles.set(tileKey(t.pt.x,t.pt.z),t)
    const grid=new T.PlaneGeometry(cell,cell,20,20)
    grid.rotateX(-Math.PI*.5)
    grid.translate(cell*.5,0,cell*.5)
    const g=new T.InstancedBufferGeometry()
    for(const name of ['position','normal','uv'])g.setAttribute(name,grid.getAttribute(name))
    g.setIndex(grid.index)
    g.setAttribute('origin',new T.InstancedBufferAttribute(new Float32Array(2*capacity),2).setUsage(T.DynamicDrawUsage))
    for(const name of corners)g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(4*capacity),4).setUsage(T.DynamicDrawUsage))
    g.instanceCount=0
    this.mesh=new T.Mesh(g,material)
    this.mesh.frustumCulled=false
    this.mesh.receiveShadow=true
  }
  update(trail:Paw[],focus:Point,quality:string){
    const g=this.mesh.geometry
    const low=quality==='low'
    const dirty=!low&&this.depth.update(trail,focus)
    if(!dirty&&quality===this.quality)return
    this.quality=quality
    for(const [geo,offsets] of this.changed){
      const idx=geo.index!
      for(const i of offsets){
        const z=Math.floor(i/(6*(row-1))),a=i/6+z
        idx.setXYZ(i,a,a+row,a+1)
        idx.setXYZ(i+3,a+row,a+row+1,a+1)
      }
      idx.needsUpdate=true
    }
    this.changed.clear()
    this.active.clear()
    g.instanceCount=0
    this.mesh.visible=false
    if(low)return
    for(const p of this.depth.marks){
      if(dist(p,focus)>(quality==='high'?7.42:4.7))continue
      for(let j=Math.floor((p.z-.14)/cell);j<=Math.floor((p.z+.14)/cell);j++){
        for(let i=Math.floor((p.x-.14)/cell);i<=Math.floor((p.x+.14)/cell);i++){
          const key=i+2048*j
          if(this.active.has(key)||g.instanceCount>=capacity)continue
          this.active.add(key)
          const x=i*cell,z=j*cell
          const t=this.tiles.get(tileKey(x+.2,z+.2))
          if(!t?.fine||t.fine!==t.mesh.geometry)continue
          const a=Math.round((x-t.pt.x+15)/cell)+1
          const b=Math.round((z-t.pt.z+15)/cell)+1
          const at=6*(a+b*(row-1)),base=a+b*row
          const source=t.fine,idx=source.index!
          idx.array.fill(0,at,at+6)
          if(!this.changed.has(source))this.changed.set(source,[])
          this.changed.get(source)!.push(at)
          const k=g.instanceCount++
          g.attributes.origin.setXY(k,x,z)
          const inputs=[source.attributes.position,source.attributes.bank,source.attributes.normal,source.attributes.normal]
          for(let l=0;l<4;l++){
            const data=inputs[l],channel=l===0?1:l===3?2:0
            g.attributes[corners[l]].setXYZW(k,data.getComponent(base,channel),data.getComponent(base+1,channel),
              data.getComponent(base+row,channel),data.getComponent(base+row+1,channel))
          }
        }
      }
    }
    this.mesh.visible=g.instanceCount>0
    for(const geo of this.changed.keys())geo.index!.needsUpdate=true
    for(const name of ['origin',...corners])g.attributes[name].needsUpdate=true
  }
}

export const printCode=`
  uniform sampler2D depthField;
  uniform vec4 printOrigin;
  vec2 fieldUV(vec2 world){return (world-printOrigin.xy)*printOrigin.z;}
  float heightAt(vec2 xy){
    return (.537254902-texture2D(depthField,xy).r)*.0765;
  }
`
export const cellCode=`
  attribute vec2 origin;
  attribute vec4 elev;
  attribute vec4 bankDepth;
  attribute vec4 nx;
  attribute vec4 nz;
  float corner(vec4 data){
    vec2 t=position.xz*2.5;
    return mix(mix(data.x,data.y,t.x),mix(data.z,data.w,t.x),t.y);
  }
`
