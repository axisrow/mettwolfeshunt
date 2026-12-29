import {type Point, dist, smooth, random, clamp, mix} from './math.ts'

export const start = {x:0,z:58}
export const edge = 148
export function creek(z:number) {
  return 3 - z*.16 + Math.sin(z*.054+1.6)*7 + 4*Math.sin(z*.112+1.4)
}
export const width = (z:number)=> 1.65+.35*Math.cos(z*.13)+.18*Math.sin(z*.36)
export const ice = (x:number,z:number)=>Math.abs(x-creek(z))-width(z)
export function ground(x:number,z:number) {
  const d=ice(x,z), wet=smooth(-.32,1.58,d)
  const valley=.014*z+Math.sin(z*.078)*.28
  const drift = .12*Math.cos(x*.44-z*.21)*Math.sin(z*.48)+.043*Math.sin(x*1.1+z*.44)*Math.sin(z*1.2-x*.43)
  const slope=.58 + (.32+.68*smooth(0,30,Math.abs(x))) * (
    .54*Math.sin(x*.15+z*.04) + .36*Math.cos(z*.17-.05*x)
    + 1.17*Math.sin(z*.091)*Math.sin(x*.084) + .93*Math.sin(x*.031+1)*Math.cos(z*.051))
  const bank=smooth(2,15,d)
  const wall=smooth(125,162,Math.max(Math.abs(x),Math.abs(z))) * (12+2*Math.cos(x*.22)*Math.cos(z*.3))
  return valley+wet*(mix(.37,slope,bank)+drift)+wall
}
export type Tree = {kind:'tree', x:number,z:number,r:number,h:number, rot:number, type:number, high:number}
export type Stone = {kind:'rock', x:number,z:number,r:number,h:number, rot:number}
export type Plant = Point & {h:number,rot:number,width:number}
export type Sapling = Plant & {kind:'sapling',r:number}
export type Obstacle = Tree | Stone | Sapling
export type Impact = {t:number,obstacle:Obstacle}
const size=8
const bin=(x:number,z:number)=>Math.floor(x/size)+Math.floor(z/size)*1000
export class Forest {
  trees:Tree[]=[]
  rocks:Stone[]=[]
  plants:Plant[][]=[[],[],[],[]]
  saplings:Sapling[]=[]
  bins=new Map<number,Obstacle[]>()
  constructor(){
    const rng=random(0xe9122)
    const insert=(p:Obstacle)=>{
      const key=bin(p.x,p.z)
      if(!this.bins.has(key))this.bins.set(key,[])
      this.bins.get(key)!.push(p)
      if(p.kind==='tree') this.trees.push(p)
      else if(p.kind==='rock')this.rocks.push(p)
      else this.saplings.push(p)
    }
    const pine=(x:number,z:number,h:number,type:number,high:number)=>{
      insert({kind:'tree',x,z,h,type,high,r:h*(.011+.005*rng())+.032,rot:rng()*6.28})
    }
    const stone=(x:number,z:number,r:number,h:number)=>insert({kind:'rock',x,z,r,h,rot:rng()*6.28})
    // Frame the initial trail, leaving a broad path to the valley.
    for(const [x,z,h,t,c] of [
      [-4.3,55,14,1,.21],[-5.1,50.7,8,2,.07],[-5.9,45.1,16,0,.15],
      [5.4,55.6,13,0,.17],[4.3,51.3,10,1,.05],[7,49,17,1,.23],
      [-9.6,47,18,0,.1],[6.1,42.4,10,0,.23],[3.3,35,7,2,.1],[-6.2,38,12,1,.18],
      [7.6,58.4,7,0,.11],[-8.3,57.2,14,1,.22],
      [9,40,13,1,.26],[-8.2,36.1,10,2,.05]
    ])pine(x,z,h,t,c)
    // Leave room between the boulder and the pine on the first fox trail.
    for(const [x,z,r,h] of [[-2.95,54.2,.62,.48],[-3.34,53.25,.84,.83],[3.29,53.1,.46,.39],
      [3.65,53.25,.25,.24],[4.67,48.2,.92,.79],[-4.75,46.6,.6,.81]])stone(x,z,r,h)
    for(let i=0;i<6200;i++){
      const x=rng()*360-180,z=rng()*360-180
      const outer=Math.max(Math.abs(x),Math.abs(z))>148
      if((Math.abs(x)<8.6 && z>33 && z<66) || (Math.abs(x)<3 && z>3 && z<33)) continue
      if((!outer && ice(x,z)<.71)||this.blocked(x,z,2.4+rng()*1.23,false))continue
      const clearing=Math.sin(x*.103-z*.046)*Math.sin(z*.125+x*.04)
      if(!outer && clearing>.22&&rng()<.8) continue
      const h=4.5+rng()*10.7+Math.max(0,clearing)*4
      pine(x,z,h,Math.floor(rng()*3),.06+rng()*.22)
    }
    // A mix of saplings and mature trees keeps a window to the sunrise
    // above the winding creek on the initial approach.
    for(const tree of this.trees){
      const dx=tree.x+.78,dz=61-tree.z
      if(dz<22||dz>114)continue
      const angle=Math.atan2(dx,dz)
      const cap=1.5+dz*(.048+Math.min(1,Math.abs(angle-.012)/.32)**1.72*.33)
      if(cap<tree.h){
        const scale=cap/tree.h
        tree.h=cap;tree.r*=scale
        tree.high=Math.min(tree.high,.083)
      }
    }
    for(let i=0;i<1150;i++){
      const x=rng()*305-152,z=rng()*305-152
      if(ice(x,z)<.2||(Math.abs(x)<4 && z>20 && z<66))continue
      const r=.18+Math.pow(rng(),2)*1.5
      if(this.blocked(x,z,r+.29,false))continue
      stone(x,z,r,r*(.57+rng()*.7))
      // The small neighbouring rock is a step, not a second collision wall.
      if(r>.93)stone(x+r,z+r*.39,r*.42,Math.min(.46,r*.32))
    }
    // The trunk flares to .022 of the tree height at the snow line.
    // Reserve a little extra room around the lowest, dense branch tiers.
    for(const tree of this.trees){
      tree.r=.022*tree.h+.045+.27*smooth(1.7,.58,tree.high*tree.h)
    }
    // Share the undergrowth layout with the renderer at every detail level.
    // A young spruce has a solid stem. Grass and twigs can bend underfoot.
    const rnd=random(5551)
    for(let i=0;i<4280;i++){
      const gx=rnd()*310-155,gz=rnd()*310-155
      const type=Math.floor(rnd()*4)
      for(let j=0;j<4;j++){
        const x=gx+rnd()*3-1.5,z=gz+rnd()*3-1.5
        if(ice(x,z)<.06 || (Math.abs(x)<1.9&&z>32&&z<62))continue
        const h=(.25+rnd()**2*.63)*(type===2?1.5:type===0?.74:1)
        const p={x,z,rot:rnd()*6.28,h,width:h*(.74+rnd()*.68)}
        if(type!==2)this.plants[type].push(p)
        else if(h>=.76&&!this.blocked(x,z,1.08,false)){
          const sapling:Sapling={...p,kind:'sapling',r:.11+.17*p.width}
          insert(sapling)
          this.plants[type].push(sapling)
        }else this.plants[0].push({...p,h:h*.47,width:p.width*.64})
      }
    }
  }
  near(x:number,z:number,fn:(a:Obstacle)=>void) {
    const k=bin(x,z)
    for(let a=-1000;a<=1000;a+=1000)for(let b=-1;b<=1;b++){
      const bucket=this.bins.get(k+a+b)
      if(bucket)for(let i=0;i<bucket.length;i++)fn(bucket[i])
    }
  }
  blocked(x:number,z:number,r:number,skipLow=true) {
    let hit=false
    this.near(x,z,a=>{
      if(skipLow && a.kind==='rock'&&a.h<.51)return
      if((x-a.x)**2+(z-a.z)**2<(a.r+r)**2) hit=true
    })
    return hit
  }
  resolve(p:Point,r:number){
    p.x=clamp(p.x,-edge,edge)
    p.z=clamp(p.z,-edge,edge)
    this.near(p.x,p.z,a=>{
      if(a.kind==='rock'&&a.h<.51)return
      const d=dist(a,p), m=a.r+r
      if(d<m){
        const scale=m/(d||1)
        p.x=a.x+(p.x-a.x)*scale
        p.z=a.z+(p.z-a.z)*scale
      }
    })
  }
  vault(p:Point,r:number) {
    let height=0
    this.near(p.x,p.z,a=>{
      if(a.kind!=='rock'||a.h>=.51)return
      height=Math.max(height,(a.h+.08)*smooth(a.r+r,a.r*.62,dist(p,a)))
    })
    return height
  }
  // Earliest contact of a swept disk with a stem or a high boulder. Inspect
  // each grid cell once, even if an entire jump fits in one simulation tick.
  sweep(from:Point,to:Point,r:number,allowExit=false):Impact|null {
    const dx=to.x-from.x,dz=to.z-from.z,len2=dx*dx+dz*dz
    const pad=r+1.7 // Maximum boulder radius is 1.68 m.
    const x0=Math.floor((Math.min(from.x,to.x)-pad)/size)
    const x1=Math.floor((Math.max(from.x,to.x)+pad)/size)
    const z0=Math.floor((Math.min(from.z,to.z)-pad)/size)
    const z1=Math.floor((Math.max(from.z,to.z)+pad)/size)
    let hit:Impact|null=null
    for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
      const bin=this.bins.get(x+1000*z)
      if(!bin)continue
      for(const obstacle of bin){
        if(obstacle.kind==='rock'&&obstacle.h<.51)continue
        const u=from.x-obstacle.x,v=from.z-obstacle.z
        const c=u*u+v*v-(r+obstacle.r)**2
        const dot=u*dx+v*dz
        if(c<0&&!(allowExit&&dot>=0&&len2>0))return {t:0,obstacle}
        if(dot>=0)continue
        const disc=dot*dot-len2*c
        if(disc<=0)continue
        const t=(-dot-Math.sqrt(disc))/len2
        if(t<=1&&(!hit||t<hit.t))hit={t:Math.max(0,t),obstacle}
      }
    }
    return hit
  }
  clear(a:Point,b:Point,r=.06) {
    return !this.sweep(a,b,r)
  }
}
