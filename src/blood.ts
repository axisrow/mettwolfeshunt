import {random, type Point} from './math.ts'
import {ground} from './terrain.ts'

// Blood leaves the body at the bite, flies under gravity and settles exactly
// where it lands. The buffers are fixed and go to the GPU as they are, so a
// hunt never allocates for it. Nothing here knows about the renderer.
export const dropCapacity=320
export const markCapacity=128
// The main lobe of the painted pool spans .544 of its tile, so a pool twice
// as wide as its radius needs a tile 2/.544 times the radius.
export const poolSpan=2/.544
export const clotTime=7
export type Jet={x:number,y:number,z:number}

export class Blood {
  // x,y,z,vx,vy,vz,size,age. A size of zero is a free slot.
  drops=new Float32Array(dropCapacity*8)
  // x,z,yaw,width,length,born,window,seed. The first stain is the pool.
  marks=new Float32Array(markCapacity*8)
  alive=0
  landed=0
  count=0
  radius=0
  clock=0
  level=1
  private spent=0
  reach=0
  private next=0
  private rng=random(6117)

  reset(){
    this.drops.fill(0)
    this.marks.fill(0)
    this.alive=this.landed=this.count=this.radius=this.clock=this.spent=0
    this.next=0
    this.rng=random(6117)
  }
  // The pool lies under the prey's neck. Its size follows the size of the
  // animal, and it spreads like any drop on snow: in proportion to the root
  // of the time.
  pool(at:Point,yaw:number,body:number){
    this.reach=.17+.3*body
    this.radius=this.reach*.25
    this.mark(at.x,at.z,yaw,this.radius*poolSpan,this.radius*poolSpan,1,0)
  }
  // The strike: the jaws close at the speed of the leap. What they throw
  // carries part of that speed along the head's travel, so it lands ahead of
  // the wolf while the body is still sliding to a stop.
  bite(p:Jet,yaw:number,speed:number){
    const total=Math.round(50*this.level)
    const ahead=Math.sin(yaw),side=-Math.cos(yaw)
    for(let i=0;i<total;i++){
      const a=yaw+(this.rng()-.5)*2.4, squirt=.3+1.4*this.rng()
      const run=speed*(.06+.34*this.rng()**1.7)
      this.launch(p.x,p.y,p.z,ahead*run+Math.sin(a)*squirt,.3+2.2*this.rng(),side*run-Math.cos(a)*squirt,
        .004+.007*this.rng())
    }
  }
  // A small squirt where the head drives down into the bite, or a drip from
  // the muzzle. Both follow the motion of the head that threw them.
  spit(p:Jet,v:Jet,count:number){
    for(let i=0;i<Math.round(count*this.level);i++)
      this.launch(p.x,p.y,p.z,v.x*.7+(this.rng()-.5)*1.7,v.y*.7+this.rng()*.9-.15,v.z*.7+(this.rng()-.5)*1.7,
        .003+.005*this.rng())
  }
  drip(p:Jet,v:Jet){
    this.launch(p.x,p.y-.01,p.z,v.x*.8,v.y*.8-.05,v.z*.8,.011+.003*this.rng())
  }
  update(dt:number,feeding:boolean){
    this.clock+=dt
    if(feeding&&this.count&&this.spent<2.6){
      this.spent=Math.min(2.6,this.spent+dt)
      this.radius=this.reach*(.25+.75*Math.sqrt(this.spent/2.6))
      this.marks[3]=this.marks[4]=this.radius*poolSpan
    }
    if(!this.alive)return
    const d=this.drops,air=Math.exp(-1.9*dt)
    for(let i=0;i<dropCapacity;i++){
      const n=i*8,size=d[n+6]
      if(!size)continue
      const x0=d[n],y0=d[n+1],z0=d[n+2]
      const vx=d[n+3]*air,vy=(d[n+4]-9.81*dt)*air,vz=d[n+5]*air
      let x=x0+vx*dt,y=y0+vy*dt,z=z0+vz*dt
      const floor=ground(x,z)+.003
      if(y<=floor){
        // The exact point where the drop touched the snow.
        const part=y0>floor?(y0-floor)/(y0-y):1
        x=x0+(x-x0)*part
        z=z0+(z-z0)*part
        const run=Math.hypot(vx,vz)
        this.mark(x,z,Math.atan2(vx,-vz),size*3.2,size*(3.2+1.9*Math.min(1.6,run/2.5)),.68,this.rng())
        d[n]=d[n+1]=d[n+2]=d[n+3]=d[n+4]=d[n+5]=d[n+6]=0
        this.alive--
        this.landed++
        continue
      }
      d[n]=x;d[n+1]=y;d[n+2]=z;d[n+3]=vx;d[n+4]=vy;d[n+5]=vz
      d[n+7]+=dt
    }
  }
  private launch(x:number,y:number,z:number,vx:number,vy:number,vz:number,size:number){
    if(this.alive>=dropCapacity)return
    let n=this.next*8
    while(this.drops[n+6]){
      this.next=(this.next+1)%dropCapacity
      n=this.next*8
    }
    this.drops[n]=x;this.drops[n+1]=y;this.drops[n+2]=z
    this.drops[n+3]=vx;this.drops[n+4]=vy;this.drops[n+5]=vz;this.drops[n+6]=size
    this.next=(this.next+1)%dropCapacity
    this.alive++
  }
  private mark(x:number,z:number,yaw:number,width:number,length:number,window:number,seed:number){
    if(this.count>=markCapacity)return
    const n=this.count++*8,m=this.marks
    m[n]=x;m[n+1]=z;m[n+2]=yaw;m[n+3]=width;m[n+4]=length;m[n+5]=this.clock;m[n+6]=window;m[n+7]=seed
  }
}
