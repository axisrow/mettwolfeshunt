import * as T from 'three'
import {smooth,clamp} from './math.ts'

// Dimensions are in the same sagittal plate as the muzzle and joint
// landmarks in art/sculpt.py. Nothing is recomputed as the head moves.
const unit=.001055
const bell=(x:number,y:number)=>Math.exp(-x*x-y*y)
const eyeX=49,eyeY=187,eyeZ=133
export function wolfFace(geometry:T.BufferGeometry){
  const pos=geometry.attributes.position.clone()
  const chart=new Uint16Array(pos.count*4)
  for(let i=0;i<pos.count;i++){
    let x=pos.getX(i)/unit,y=1000-pos.getY(i)/unit,z=810+pos.getZ(i)/unit
    if(z>384||y>466)continue
    const a=Math.abs(x)
    const side=Math.sign(x)
    const pinna=smooth(27,61,a)*smooth(152,78,y)*smooth(302,235,z)*smooth(164,209,z)
    const tip=pinna*smooth(90,31,y)
    // Set the eyes in an oblique, forward-facing plane instead of the
    // sides of the skull. Roll the brow smoothly into the nasal bridge.
    const orbit=bell((a-53)/30,(y-185)/42)*smooth(210,133,z)
    const socket=bell((a-eyeX)/15,(y-eyeY)/11)
    const ridge=bell((a-49)/20,(y-162)/15)
    z+=orbit*(11-12*smooth(53,76,a)+5.5*socket+11*ridge)
    x-=side*4*smooth(183,125,z)*bell((a-27)/20,(y-213)/46)
    pos.setXYZ(i,x*unit,(1000-y)*unit,(z-810)*unit)
    // Split projection at the cheek. The brow, lips and ear cartilage
    // have different scale along the depth of the muzzle.
    const ear=smooth(136,54,y)
    const nose=smooth(228,282,y)
    const u=.5-(x*(2.84+.23*ear-.19*nose)+side*tip*26)/1254
    const v=1-(503+(y-187)*(2.95+.29*nose)-14*ear+49*tip)/1254
    const cheek=smooth(28,44,Math.abs(x))*smooth(208,267,y)*smooth(176,107,z)
    const coverage=(1-.84*cheek)*Math.max(smooth(250,158,z)*smooth(137,90,Math.abs(x)),pinna*smooth(268,228,z))
      *smooth(407,304,y)
    chart.set([u,v,coverage,smooth(184,140,z)].map(f=>Math.round(clamp(f)*65535)),i*4)
  }
  geometry.setAttribute('position',pos)
  geometry.setAttribute('faceUV',new T.BufferAttribute(chart,4,true))
}

function nose(){
  const g=new T.SphereGeometry(1,64,40)
  const p=g.attributes.position
  const rgb=new Float32Array(p.count*3)
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    const ax=Math.abs(x)
    const pit=bell((ax-.49)/.244,(y+.1-(ax-.49)*.63)/.264)*smooth(-.2,-.57,z)
    const seam=bell(x/.051,(y+.61)/.42)*smooth(0,-.7,z)
    const groove=bell((ax-.69)/.36,(y+.37)/.064)*smooth(.1,-.38,z)
    const grain=Math.sin(x*109+3*Math.sin(y*31))*Math.sin(z*135-2.7*Math.cos(x*28))
    const width=.95+.137*y+.12*smooth(-.89,.01,y)
    p.setXYZ(i,x*width,y,z+.38*pit+.075*seam+.064*groove-.098*y+.005*grain)
    const shade=(1+.13*grain)*(1-.96*smooth(.06,.68,pit))*(1-.53*seam)*(1-.7*groove)
    rgb.set([shade,shade,shade],i*3)
  }
  g.setAttribute('color',new T.BufferAttribute(rgb,3))
  g.computeVertexNormals()
  const leather=new T.MeshStandardMaterial({color:0x282428,roughness:.48,vertexColors:true})
  leather.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=mix(.96,roughnessFactor,smoothstep(.04,.67,vColor.r));
    `)
  }
  const nose=new T.Mesh(g,leather)
  nose.name='Wolf nose'
  nose.scale.set(29*unit,18*unit,23*unit)
  return nose
}

// A single draw on Low and in the ice reflection. The base atlas already
// contains the iris, so this path needs no extra eye meshes or HD maps.
export function lightFace(material:T.MeshBasicMaterial,mask:T.Texture){
  material.onBeforeCompile=s=>{
    s.uniforms.baseHead={value:mask}
    s.vertexShader='attribute vec4 faceUV; varying vec3 faceChart;\n'+s.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nfaceChart=faceUV.xyz;')
    s.fragmentShader='uniform sampler2D baseHead; varying vec3 faceChart;\n'+s.fragmentShader.replace(
      '#include <map_fragment>',`
      vec4 flank=texture2D(map,vMapUv);
      if(faceChart.z>.0001){
        vec3 head=textureLod(baseHead,faceChart.xy,.18).rgb;
        flank.rgb=mix(flank.rgb,head,clamp(faceChart.z,0.,1.));
      }
      diffuseColor*=flank;`)
  }
}

// Almond-shaped corneas. The pigmented iris is offset towards the
// muzzle so the two visual axes converge instead of looking outwards.
function eye(side:number,lids:{value:number}){
  const g=new T.PlaneGeometry(2,2,38,22)
  const p=g.attributes.position
  const rgb=new Float32Array(p.count*3)
  const dark=new T.Color(0x171313),iris=new T.Color(0xb78342)
  const pupil=new T.Color(0x08070b),glint=new T.Color(0xe4f6ff)
  const c=new T.Color()
  for(let i=0;i<p.count;i++){
    const t=p.getX(i)*side,v=p.getY(i)
    const u=t*13.4
    const h=v*(1-Math.pow(Math.abs(t),1.72))**.81*8.15
    const y=h+u*.253
    const d=Math.hypot((u+1.55)/7.62,(y-.75)/7.48)
    const angle=Math.atan2(y-.75,u+1.55)
    const fibre=.093*Math.sin(angle*24+d*.62)+.059*Math.cos(angle*67)
    const color=(1-.6*smooth(-.8,7,y))*(1.02+fibre-.53*smooth(.81,1,d))
    c.copy(iris).multiplyScalar(color).lerp(dark,smooth(.83,1.05,d))
    c.lerp(pupil,smooth(.58,.47,d)).lerp(dark,smooth(.75,.99,Math.abs(v)))
    c.lerp(glint,.86*bell((u+1.4-side*2.7)/1.39,(y-3.7)/1.02))
    c.toArray(rgb,i*3)
    const bevel=1-t*t-.66*(y/8)**2
    p.setXYZ(i,u*side,y,.69*u+.88-6.75*bevel)
  }
  g.setAttribute('color',new T.BufferAttribute(rgb,3))
  // Reverse the default plane so the outward normal points towards -Z.
  const index=g.index!
  for(let i=0;i<index.count;i+=3){
    const a=index.getX(i)
    index.setX(i,index.getX(i+1))
    index.setX(i+1,a)
  }
  g.computeVertexNormals()
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.41})
  // Slide the upper and lower rims over a fixed cornea. Scaling the
  // eyeball vertically would also deform its pupil and catchlight.
  material.onBeforeCompile=s=>{
    s.uniforms.closure=lids
    s.vertexShader='varying vec2 eyePosition;\n'+s.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\neyePosition=uv*2.-1.;')
    s.fragmentShader='uniform float closure; varying vec2 eyePosition;\n'+s.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        float arch=.13*eyePosition.x*eyePosition.x;
        float y=eyePosition.y-arch;
        float upper=1.-1.34*closure;
        float lower=-1.+.78*closure;
        float edge=min(upper-y,y-lower);
        float lid=1.-smoothstep(-.075,.008,edge);
        vec3 skin=mix(vec3(.006,.004,.003),vec3(.072,.048,.036),smoothstep(.1,.79,-edge));
        diffuseColor.rgb=mix(diffuseColor.rgb,skin,lid);
      `).replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,.88,lid);
      `)
  }
  const lens=new T.Mesh(g,material)
  lens.name=side===1?'Left eye':'Right eye'
  lens.scale.setScalar(unit)
  return lens
}

export function wolfFeatures(head:T.Bone,rest:T.Vector3,lids:{value:number}){
  const attach=(m:T.Mesh,x:number,y:number,z:number)=>{
    m.receiveShadow=true
    m.position.set(x*unit,(1000-y)*unit,(z-810)*unit).sub(rest)
    head.add(m)
    return m
  }
  attach(nose(),0,281,34)
  return [-1,1].map(s=>attach(eye(s,lids),eyeX*s,eyeY,eyeZ))
}
