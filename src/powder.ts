import * as T from 'three'
import {type Hunt,type Paw} from './hunt.ts'
import {type Point,clamp,smooth,random,offset} from './math.ts'
import {ground,ice} from './terrain.ts'
import {fauna} from './fauna.ts'

// Ballistic grain spray is separate from the slow suspended powder. A
// fixed-size GPU ring covers consecutive paws through a gallop and landing.
const capacity=1400
export class Spray {
  mesh:T.Points<T.BufferGeometry,T.ShaderMaterial>
  private data=new Float32Array(capacity*10)
  private buffer=new T.InterleavedBuffer(this.data,10)
  private next=0
  private previousSpeed=0
  private charging=false
  private resting=false
  private rng=random(9141)
  private frame=0
  private lastSkid=-.2
  private dirty=false
  enabled=true
  constructor(scene:T.Scene){
    const geometry=new T.BufferGeometry()
    this.buffer.setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('position',new T.InterleavedBufferAttribute(this.buffer,3,0))
    geometry.setAttribute('launch',new T.InterleavedBufferAttribute(this.buffer,3,3))
    geometry.setAttribute('properties',new T.InterleavedBufferAttribute(this.buffer,4,6))
    this.mesh=new T.Points(geometry,new T.ShaderMaterial({
      uniforms:{time:{value:0},screenY:{value:900}},
      depthWrite:false,transparent:true,
      vertexShader:`
        uniform float time;
        uniform float screenY;
        attribute vec3 launch;
        attribute vec4 properties;
        varying float opacity;
        varying float angle;
        varying float tint;
        void main(){
          float t=time-properties.x;
          vec3 point=position;
          float flight=max(.0,1.-exp(-t*2.15))/2.15;
          point.xz+=launch.xz*flight;
          point.y+=t*(launch.y-4.905*t);
          vec4 view=modelViewMatrix*vec4(point,1.);
          gl_Position=projectionMatrix*view;
          float arc=clamp(t/max(.01,properties.y),.0,1.);
          float radius=properties.z*screenY/max(.1,-view.z);
          gl_PointSize=clamp(radius*(1.-arc*.19),.93,11.);
          angle=properties.w*19.+t*11.;
          opacity=smoothstep(.0,.08,arc)*(1.-smoothstep(.72,1.,arc))*min(1.,radius)*.87;
          tint=properties.w;
          if(opacity<.003)gl_Position=vec4(2.,2.,2.,1.);
        }
      `,
      fragmentShader:`
        varying float opacity;
        varying float angle;
        varying float tint;
        void main(){
          vec2 uv=gl_PointCoord-.5;
          float ca=cos(angle),sa=sin(angle);
          uv=mat2(ca,sa,-sa,ca)*uv;
          float d=length(uv*vec2(1.46,1.));
          float edge=1.-smoothstep(.15,.492,d);
          vec3 c=mix(vec3(.48,.623,.789),vec3(1.,.959,.86),tint);
          gl_FragColor=vec4(c,edge*opacity);
          #include <colorspace_fragment>
        }
      `
    }))
    this.mesh.renderOrder=10
    this.mesh.frustumCulled=false
    scene.add(this.mesh)
  }
  reset(){
    this.next=0
    this.frame=this.previousSpeed=0
    this.charging=this.resting=false
    this.lastSkid=-.2
    this.data.fill(0)
    this.dirty=true
  }
  burst(p:Point,yaw:number,energy:number,mass:number,side:number,count:number){
    if(!this.enabled||ice(p.x,p.z)<-.11)return
    const rng=this.rng,y=ground(p.x,p.z)
    for(let i=0;i<count;i++){
      const n=this.next*10
      const angle=yaw+(rng()-.5)*(1.26+Math.abs(side))+.52*side
      const e=energy*(.63+.54*rng()),size=.4+.6*rng()
      const v=.25+e*(.42+rng()*1.84)*(.7+.3*mass)
      const u=e*(.41+2.84*size)
      this.data[n]=p.x+(rng()-.5)*.136*mass
      this.data[n+1]=y+.018
      this.data[n+2]=p.z+(rng()-.5)*.129*mass
      this.data[n+3]=-Math.sin(angle)*u
      this.data[n+4]=v
      this.data[n+5]=Math.cos(angle)*u
      this.data[n+6]=this.frame
      this.data[n+7]=v/4.905
      this.data[n+8]=(.003+.014*rng()**2)*mass
      this.data[n+9]=rng()
      this.next=(this.next+1)%capacity
      this.dirty=true
    }
  }
  step(p:Paw,speed:number,turn:number){
    const size=p.kind==='wolf'?1:fauna[p.kind].scale
    const stride=smooth(.08,11,speed),lean=clamp(turn/2.5,-1,1)
    const power=.12+stride*.78+.23*Math.abs(lean)
    const count=Math.floor((7+31*stride)*(p.foot>=2?1:.73)*size)
    this.burst(p,p.yaw,power,size,lean,count)
  }
  update(h:Hunt,dt:number,size:number){
    this.mesh.visible=this.enabled
    if(!this.enabled)return
    this.frame+=dt
    const w=h.wolf
    const stop=h.phase==='feeding'&&h.finishTime>.108
    const impact=(this.charging&&!h.lunge&&!h.contact)||(!this.resting&&stop)
    const braking=dt>.00001&&this.previousSpeed-w.speed>dt*11&&this.previousSpeed>3&&!h.contact
    if(impact||braking&&this.frame-this.lastSkid>.106){
      for(const k of [-1,1]){
        const source=offset(w,w.yaw,impact?.32:.08,.119*k)
        this.burst(source,w.yaw,impact?1.31:.87,1,-k,impact?95:32)
      }
      this.lastSkid=this.frame
    }
    this.charging=h.lunge>0
    this.resting=stop
    this.previousSpeed=w.speed
    this.mesh.material.uniforms.time.value=this.frame
    this.mesh.material.uniforms.screenY.value=size
    if(this.dirty){
      this.buffer.needsUpdate=true
      this.dirty=false
    }
  }
}
