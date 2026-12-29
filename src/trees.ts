import * as T from 'three'
import {maps} from './assets.ts'
import {random, tau, mix, smooth} from './math.ts'

const two=tau,sign=[-1,1]
type Data = {p:number[],uv:number[],c:number[],idx:number[]}
function geometry(data:Data) {
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(data.p,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(data.uv,2))
  g.setAttribute('color',new T.Float32BufferAttribute(data.c,3))
  g.setIndex(data.idx)
  g.computeVertexNormals()
  return g
}
function blank():Data{return {p:[],uv:[],c:[],idx:[]}}
function strip(g:Data,n:number){
  const k=g.p.length/3
  for(let i=0;i<n;i++){
    const j=k+2*i
    g.idx.push(j,j+2,j+1,j+1,j+2,j+3)
  }
}
function join(data:Data,first:number,j:number,i:number,n:number){
  const k=first+j*(n+1)+i
  data.idx.push(k,k+n+1,k+1,k+1,k+n+1,k+n+2)
}
type XYZ = [number,number,number]
// Tapered sticks for broken limbs, saplings and dead wood. Orthogonal
// sections avoid a crossed-card silhouette when viewed down the branch.
function stick(data:Data,a:XYZ,b:XYZ,base:number,tip:number,col:XYZ,segments=4,repeat=1){
  const origin=new T.Vector3(...a),end=new T.Vector3(...b)
  const dir=end.clone().sub(origin).normalize()
  const u=new T.Vector3(0,0,1)
  if(Math.abs(dir.z)>.9)u.set(1,0,0)
  u.cross(dir).normalize()
  const v=u.clone().cross(dir)
  const first=data.p.length/3,pt=new T.Vector3()
  for(let j=0;j<=1;j++){
    const r=j?tip:base
    for(let i=0;i<=segments;i++){
      const angle=i*tau/segments
      pt.copy(j?end:origin).addScaledVector(u,r*Math.cos(angle)).addScaledVector(v,r*Math.sin(angle))
      const frost=1+.39*Math.max(0,(pt.y-(j?end:origin).y)/r)
      data.p.push(pt.x,pt.y,pt.z)
      data.uv.push(i/segments,j*repeat)
      data.c.push(col[0]*frost,col[1]*frost,col[2]*frost)
      if(!j&&i<segments)join(data,first,0,i,segments)
    }
  }
  for(let i=1;i<segments-1;i++){
    const k=first+segments+1
    data.idx.push(k,k+i+1,k+i)
  }
}
export function trunk(broken=false,young=false,variant=0){
  const data=blank()
  const rnd=random(448+variant*239)
  const rings=broken?[[0,1.14],[.28,.88],[.74,.61],[.82,.59],[.83,.43],[.78,0]]:
    [[-.04,.029],[.016,.023],[.042,.018],[.078,.0156],[.164,.0135],[.31,.012],[.64,.008],[.955,.001]]
  const section=broken?17:young?7:15
  for(const [j,[y,r]] of rings.entries())for(let i=0;i<=section;i++){
    const a=two*i/section
    const radius=r*(1+(.05+.18*smooth(.063,0,y))*Math.sin(5*a+.7)+.043*Math.cos(8*a))
    const y0=y+(broken&&j>1?.117*Math.sin(a*7)+.08*Math.sin(a*4):0)
    data.p.push(radius*Math.cos(a)-y*y*.011,y0,radius*Math.sin(a))
    const color=(.71+rnd()*.48)*mix(1,.51,y)*mix(.56,1,smooth(.012,.06,y))
    if(broken&&j>3)data.c.push(2.4,1.78,1.26)
    else data.c.push(color,color,color*1.1)
    data.uv.push(i/section,y*(broken?.61:7.7))
    if(i===section||j===rings.length-1)continue
    join(data,0,j,i,section)
  }
  // Old lower whorls lose most of their sprays. Alternate short broken
  // knots and the occasional intact, sagging limb with a terminal fork.
  if(!broken&&!young)for(let j=0;j<17;j++){
    const a=j*2.39+.65*rnd()
    const y=.093+j*.018+rnd()*.058
    const len=.018+.072*rnd()**2
    const x=Math.cos(a),z=Math.sin(a)
    const rise=len*(rnd()-.69)*.81
    const base:XYZ=[-y*y*.011,y,0]
    const thick=.0016+.0017*rnd()
    const col:XYZ=[.81,.735,.64]
    if(len<.038){
      stick(data,base,[x*len,y+rise,z*len],thick,.00119,col)
      continue
    }
    const side=len*.28*(rnd()-.5)
    const mid:XYZ=[x*len*.52,y+rise*.49-len*.095,z*len*.52]
    const tip:XYZ=[x*len-z*side,y+rise,z*len+x*side]
    stick(data,base,mid,thick,.00164,col)
    stick(data,mid,tip,.00164,.00042,col)
    for(let k=0;k<3;k++){
      const t=rnd()*.84
      const from:XYZ=[mix(mid[0],tip[0],t),mix(mid[1],tip[1],t),mix(mid[2],tip[2],t)]
      const u=len*(.12+.27*rnd()),v=(k%2?1:-1)*u*rnd()
      const to:XYZ=[from[0]+x*u-z*v,from[1]+(rnd()-.64)*u,from[2]+z*u+x*v]
      stick(data,from,to,.00091,.00022,col,3)
    }
  }
  return geometry(data)
}
export function snowSkirt(){
  const data=blank()
  const section=21
  const rim=[[.11,.04],[.19,.119],[.26,.124],[.36,.091],[.59,.04],[.84,-.032],[1.08,-.28]]
  for(const [j,[r,y]] of rim.entries())for(let i=0;i<=section;i++){
    const a=tau*i/section
    const swell=Math.sin(5*a-.61)*.12+Math.sin(3*a)*.145+Math.cos(a)*.11
    const radius=r*(1+swell*.96)
    const py=y*(1+1.12*swell+.27*Math.sin(a+.53)+.086*Math.sin(a*8+j*.8))
    const x=radius*Math.cos(a),z=radius*Math.sin(a)
    data.p.push(x,py,z)
    const ao=mix(.49,1,smooth(.14,.45,r))
    data.c.push(.92*ao,.957*ao,ao)
    data.uv.push(x*.33,z*.33)
    const k=j*(section+1)+i
    if(i<section&&j<rim.length-1)data.idx.push(k,k+1,k+section+1,k+1,k+section+2,k+section+1)
  }
  return geometry(data)
}
export function barkMaterial(){
  const mat=new T.MeshStandardMaterial({map:maps.bark,bumpMap:maps.bark,bumpScale:.009,roughness:.92,vertexColors:true})
  mat.onBeforeCompile=s=>{
    s.vertexShader='centroid varying vec3 localBark;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      localBark=position;
    `)
    s.fragmentShader='centroid varying vec3 localBark;\n'+s.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      float crag=texture2D(map,vMapUv*1.71+vec2(.21,.368)).g;
      float dust=smoothstep(.096,.218,crag+diffuseColor.g*.36);
      float side=smoothstep(-.018,.021,localBark.x);
      float foot=1.-smoothstep(.0,.11,localBark.y);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.69,.792,.9),dust*(.055+.42*side+.57*foot));
    `).replace('#include <opaque_fragment>',`
      outgoingLight=clamp(outgoingLight,vec3(.003),vec3(1.26));
      #include <opaque_fragment>
    `)
  }
  return mat
}
export function crown(type:number,young=false){
  const rnd=random(17*type+137)
  const g=blank()
  const bough:number[]=[]
  const count=young?7:type===1?13:17
  for(let j=0;j<count;j++){
    const frac=j/count
    const y=.063+.936*frac
    const tiers=Math.ceil((young?6.7:8.7)-frac*3+2*rnd())
    for(let i=0;i<tiers;i++){
      const a=i/tiers*tau+j*1.67+rnd()*.43
      const x=Math.cos(a),z=Math.sin(a)
      const length=(young?.227:type===1?.168:type===2?.193:.206)*(.45+.56*rnd())*Math.pow(1-frac,.67)
      const low=y+(rnd()-.5)*(.088-.067*frac)
      const drop=length*(.14+.59*rnd()-.35*frac**5)
      const dense=type===2||rnd()<(type===1?.39:.67)
      const shade=(.58+.51*rnd())*(.62+.52*frac)
      const sway=length*(rnd()-.5)*.61
      const bend=length*rnd()*.18
      const start=g.p.length/3
      for(const flat of [false,true]){
        if(flat && !dense && frac<.86)continue
        strip(g,3)
        for(let l=0;l<=3;l++){
          const u=l/3
          const t=length*u
          for(const k of sign){
            const width=k*length*(young?.35:flat?.195:.214)*(1-.18*u*u)
            const right=flat?width:width*.16
            const dy=flat?width*.18+.004:width
            g.p.push(x*t-z*(right+sway*u*u)-y*y*.011,low+dy-drop*u-Math.sin(u*3.14)*bend,z*t+x*(right+sway*u*u))
            g.uv.push(u,dense?(k<0?.444:.99):(k<0?.012:.422))
            const c=shade*(.52+.64*u)*(k>0?1:.72)*(young?1.26:1.)
            g.c.push(c*.92,c,c*1.15)
          }
        }
      }
      // Separate sprays hang below a main bough, like needles heavy with
      // powder. Attach to the same curved centreline as the top layers.
      if(!young&&frac<.7&&dense&&length>.088){
        for(const f of sign){
          const at=.34+.31*rnd(),extent=length*(.19+.23*rnd())
          const r0=sway*at*at,l0=length*at,depth=extent*(.39+rnd()*.52)
          const root=low-drop*at-Math.sin(at*3.14)*bend
          strip(g,2)
          for(let l=0;l<=2;l++)for(const k of sign){
            const u=l*.5, t=l0+extent*.69*u
            const right=r0+f*extent*(u*.79+k*.05)
            g.p.push(x*t-z*right-y*y*.011,root-u*depth+extent*k*(.19-u*.05),z*t+x*right)
            g.uv.push(u,k>0?.418:.018)
            const c=shade*(.55+.42*u)*(k>0?1:.72)
            g.c.push(c*.92,c,c*1.1)
          }
        }
      }
      // The top, hanging sprays and edges of a limb move as one, even
      // when the camera brushes through a branch. xyz is its end point,
      // w its height at the trunk. Young trees retain their solid stems.
      if(!young)for(let k=start;k<g.p.length/3;k++)
        bough.push(x*length-z*sway-y*y*.011,low-drop,z*length+x*sway,low)
    }
  }
  // Use the narrow branch, rising up from the trunk at the tip.
  for(let j=0;j<7;j++){
    const a=j*2.39
    strip(g,1)
    for(const u of [0,1])for(const k of sign){
      const w=k*(.014-u*.006)
      const reach=.029*(1-j/7)*u
      g.p.push(Math.cos(a)*w+Math.sin(a)*reach-.011,.876+j*.009+.069*u,
               Math.sin(a)*w-Math.cos(a)*reach)
      g.uv.push(u,k>0?.417:.023)
      g.c.push(.91,.952,.99)
      if(!young)bough.push(0,0,0,0)
    }
  }
  const geo=geometry(g)
  if(!young)geo.setAttribute('bough',new T.Float32BufferAttribute(bough,4))
  return geo
}

export function shrub(type:number){
  const g=blank()
  for(let i=0;i<3;i++){
    const a=i*1.047
    strip(g,1)
    for(let j=0;j<2;j++)for(const k of sign){
      const offset=j*.11
      g.p.push(k*.52*Math.cos(a)+offset*Math.sin(a),j,k*.52*Math.sin(a)-offset*Math.cos(a))
      g.uv.push((type%2+(k<0?.006:.994))/2,1-(Math.floor(type/2)+(j===0?.997:.009))/2)
      const tint=mix(.41,1.02,j)
      g.c.push(.92*tint,tint,tint*1.08)
    }
  }
  return geometry(g)
}
export function farTree(type:number){
  const g=blank()
  strip(g,1)
  for(const j of [0,1])for(const k of sign){
    g.p.push(k*(type===2?.199:.175),j,0)
    const u=[[.001,.354],[.357,.68],[.687,.999]][type]
    g.uv.push(u[Number(k>0)],j*(type===2?.851:1))
    const tint=.58+.44*j
    g.c.push(tint*.82,tint*.96,tint*1.12)
  }
  return geometry(g)
}

// Clusters hang from a common stem. At this scale an icosahedron keeps
// the fruit round in silhouette with no additional draw calls.
const fruit=new T.IcosahedronGeometry(1,0).getAttribute('position')
function berries(g:Data,root:XYZ,tone:XYZ,rnd:()=>number){
  const fork:XYZ=[root[0]+.021,root[1]-.011,root[2]+.012]
  stick(g,root,fork,.0041,.0025,tone,3)
  for(let i=0;i<4;i++){
    const a=2.4*i+rnd()*.51
    const radius=.011+.0046*rnd()
    const shade=.61+.46*rnd()
    const x=fork[0]+Math.cos(a)*.021
    const y=fork[1]-(i%2?.039:.021)-i*.004
    const z=fork[2]+Math.sin(a)*.024
    stick(g,fork,[x,y+radius*.69,z],.0024,.0016,tone,3)
    const start=g.p.length/3
    for(let k=0;k<fruit.count;k++){
      const top=fruit.getY(k)
      const c=(.72+.29*top)*shade
      const frost=.21*smooth(.52,.92,top)
      g.p.push(x+radius*fruit.getX(k),y+radius*1.14*top,z+radius*fruit.getZ(k))
      g.c.push(.34*c+frost,.026*c+frost,.011*c+frost*1.1)
      g.uv.push(fruit.getX(k),top)
      g.idx.push(start+k)
    }
  }
}

// Tussocks have an inclined centre with slumped outer blades and a few thin
// tall seed heads. Shrubs are deciduous dogwood and willow, with bare forks.
export function understory(kind:number){
  const g=blank(),rnd=random(5549+17*kind)
  if(kind===0){
    for(let i=0;i<27;i++){
      const a=i*2.399
      const x=Math.cos(a),z=Math.sin(a)
      const lean=.12+.62*rnd()
      const origin=lean*rnd()*.26
      const tall=(1.34-.82*lean)*(.47+.53*rnd())
      const shade=(.56+.79*rnd())*(.91+.14*lean)
      strip(g,3)
      for(let j=0;j<=3;j++){
        const s=j/3,y=-.11+tall*s-.51*lean*s*s*s
        const reach=origin+lean*(s*s*.67+s*.22)
        for(const k of sign){
          const w=(.0094-.0079*s)*k
          g.p.push(x*reach-z*w+.14*s*s,y,z*reach+x*w)
          g.uv.push(s,k)
          const b=(.47+.61*s)*shade
          g.c.push(.63*b,.413*b,.198*b)
        }
      }
      if(tall>.89){
        const r=origin+.89*lean,y=-.11+tall-lean*.51
        const tip:XYZ=[x*r+.14,y,z*r]
        const base:XYZ=[tip[0]-.05*x-.04,y-.145+.28*lean,tip[2]-.09*z]
        stick(g,base,tip,.015,.003,[.61,.48,.32],3)
      }
    }
  }else{
    const red=kind===1
    for(let i=0;i<(red?6:9);i++){
      const a=tau*rnd()
      const dx=Math.cos(a),dz=Math.sin(a)
      let origin:XYZ=[dx*.106,-.19,dz*.106]
      const tilt=rnd()*.41+.14,span=.43+.72*rnd()-.25*tilt
      const hue=.61+.83*rnd()
      const tone:XYZ=red?[.229*hue,.078*hue,.052*hue]:[.186*hue,.123*hue,.084*hue]
      for(let j=0;j<4;j++){
        const s=(j+1)*.25
        const reach=.122+tilt*s+.054*rnd()
        const pt:XYZ=[dx*reach+rnd()*.069,span*s-.05,dz*reach-.071*rnd()]
        stick(g,origin,pt,.017-.0039*j,.013-.0039*j,tone,3)
        if(j>0){
          const f=(j%2?1:-1)*(.13+.12*rnd())
          const sub:XYZ=[origin[0]+dx*.085+dz*f,origin[1]+.131+.19*rnd(),origin[2]+dz*.085-dx*f]
          stick(g,origin,sub,.006,.0017,tone,3)
          if(rnd()<.6){
            const tip:XYZ=[sub[0]+dx*.061,sub[1]+.069,sub[2]+dz*.075]
            stick(g,sub,tip,.0035,.001,tone,3)
          }
          if(!red&&rnd()<.29)stick(g,sub,[sub[0]+.026,sub[1]-.072,sub[2]+.057],.022,.008,[.54,.265,.073],3)
          if(red&&rnd()<.23)berries(g,sub,tone,rnd)
        }
        origin=pt
      }
    }
  }
  return geometry(g)
}

// Snapped limbs lie mostly buried in drifts. Only the ends, the broken
// lateral twigs and a narrow strip of bark interrupt the snow surface.
export function deadfall(type=0){
  const g=blank()
  const rnd=random(521+type*117)
  const segments=10
  let prev:XYZ=[-.47,-.014,0]
  let last=.05+.011*rnd()
  for(let i=0;i<=segments;i++){
    const u=i/segments
    const joint:XYZ=[u-.48,.012+.028*Math.sin(u*4.2)+.016*rnd(),.035*Math.sin(u*6)+.02*rnd()]
    const r=(.044+.012*rnd())*(1.-u*.91)
    if(i>0)stick(g,prev,joint,last,r,[.79,.74,.72],7,.68)
    if(i>0&&i<9&&rnd()>.39){
      const k=rnd()>.5?-1:1
      const length=.068+.113*rnd()
      const y=.016+.064*rnd()
      const mid:XYZ=[joint[0]+length*.43,joint[1]+y*.54,joint[2]+k*length*.39]
      const end:XYZ=[mid[0]+length*.6,mid[1]+y*.47,mid[2]+k*length*.36]
      const color:XYZ=[.91,.824,.706]
      stick(g,joint,mid,r*.31,.0058,color,4)
      stick(g,mid,end,.0058,.0023,color,4)
      for(let j=0;j<3;j++){
        const turn=.072*(rnd()-.61)
        stick(g,j===2?mid:end,[end[0]+.071*rnd(),end[1]+turn,end[2]+k*(rnd()-.56)*.108],.0029,.00063,color,3)
      }
    }
    prev=joint
    last=r
  }
  return geometry(g)
}

export function bare(){
  const g=blank(),rnd=random(23)
  for(let j=0;j<56;j++){
    const a=2.399*j
    const x=Math.cos(a),z=Math.sin(a)
    const v=j/56
    const h=.14+.74*v
    const reach=(.047+.079*rnd())*(1.-v*.73)
    const from:XYZ=[-.011*h*h,h,0]
    const end:XYZ=[from[0]+x*reach,h+reach*(rnd()-.63),z*reach]
    const mid:XYZ=[from[0]+x*reach*.43,h+(end[1]-h)*.43-reach*.096,z*reach*.43]
    const color:XYZ=[1.11,1.04,.92]
    stick(g,from,mid,.0034-.002*v,.00168-.00075*v,color,4)
    stick(g,mid,end,.00168-.00075*v,.00046,color,4)
    for(let f=0;f<3;f++){
      const t=rnd()*.89
      const start:XYZ=[mix(mid[0],end[0],t),mix(mid[1],end[1],t),mix(mid[2],end[2],t)]
      const side=(rnd()-.5)*reach*.64
      const u=reach*(.15+.16*rnd())
      const pt:XYZ=[start[0]+x*u+z*side,start[1]+(rnd()-.62)*u,start[2]+z*u-x*side]
      stick(g,start,pt,.00108,.00024,color,3)
      const split:XYZ=[pt[0]+x*u*.46-z*side*.4,pt[1]-.009*rnd(),pt[2]+z*u*.46+x*side*.4]
      stick(g,pt,split,.00047,.00017,color,3)
    }
  }
  return geometry(g)
}
