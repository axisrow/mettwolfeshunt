import * as T from 'three'
import {extraMap,maps} from './assets.ts'
import {smooth,clamp} from './math.ts'
import type {Species,PreyKind} from './fauna.ts'
import type {CoatMotion} from './pelage.ts'

// Dimensions are in the same sagittal plate as the muzzle and joint
// landmarks in art/sculpt.py. Nothing is recomputed as the head moves.
const unit=.001055
const bell=(x:number,y:number)=>Math.exp(-x*x-y*y)
// The four other coats share an atlas. Coordinates below are anatomical
// landmarks in each native side plate, measured before skinning.
const head={
  wolf:{unit,origin:810,floor:1000,x:49,y:187,z:133,width:13.4,height:8.15,yaw:.61,iris:0xb78342},
  hare:{unit:.00046,origin:800,floor:1000,x:104,y:327,z:200,width:25,height:18.8,yaw:.99,iris:0x644127},
  roe:{unit:.00107,origin:848,floor:1010,x:54,y:172,z:333,width:16,height:10.1,yaw:1.16,iris:0x624329},
  fox:{unit:.000607,origin:699,floor:955,x:43,y:213,z:139,width:14,height:9.55,yaw:.7,iris:0xce7422},
  boar:{unit:.000808,origin:932,floor:1001,x:99,y:283,z:256,width:11.5,height:9.7,yaw:1.1,iris:0x60391d},
  opossum:{unit:.00062,origin:566,floor:1000,x:38,y:686,z:150,width:7.5,height:6.8,yaw:.55,iris:0x1a1210}
}
// Where a wolf's jaws meet each fallen animal, measured in the bind pose: a
// patch of its left shoulder, and the reach of the wound around it.
const bite={
  hare:[[-.04,.18,-.035],[.06,.07,.12]],
  roe:[[-.115,.615,-.05],[.05,.09,.08]],
  boar:[[-.145,.56,-.08],[.06,.1,.13]],
  fox:[[-.05,.33,-.06],[.05,.085,.09]],
  opossum:[[0,.14,-.04],[.06,.1,.1]]
} as const
// Blood on a coat takes its pattern from the pool atlas. The wolf wears it
// on its muzzle, the prey carries the bite on its shoulder.
export const bloodUniforms='uniform sampler2D blood; uniform sampler2D bloodDetail; uniform float bloodMix; uniform vec4 gore;\n'
export const bloodCode=(kind:Species)=>`
  void bloodAt(out vec4 tex, out float stain){
    stain=0.; tex=vec4(0.);
    if(gore.x<.001)return;
    float reach;
    vec2 st;
    ${kind==='wolf'?`
    vec3 muzzle=vec3(abs(restPoint.x),restPoint.y,restPoint.z);
    // Lips, chin and the sides of the nose, up to the line of the eyes. The
    // chart is drawn out downwards, so the pattern runs off in streaks.
    reach=(1.-smoothstep(-.68,-.58,muzzle.z))*(1.-smoothstep(.845,.895,muzzle.y))*(1.-smoothstep(.075,.115,muzzle.x));
    st=vec2((-muzzle.z-.58)*3.4+.16,(muzzle.y-.63)*1.8+.27);`:
    `vec3 q=(restPoint-vec3(${bite[kind as PreyKind][0].join(',')}))/vec3(${bite[kind as PreyKind][1].join(',')});
    reach=1.-smoothstep(.45,1.15,length(q));
    st=q.zy+.5;`}
    // The atlas holds two square tiles side by side, so it is twice as wide.
    vec2 fresh=st*vec2(.5,1.);
    vec2 crust=fresh+vec2(.5,0.);
    // Blood dries from scarlet to a dark crust, and matts the fur it soaks.
    // Its edge frays into the strands instead of sitting on them like a patch.
    tex=mix(mix(texture2D(blood,fresh),texture2D(bloodDetail,fresh),bloodMix),
      mix(texture2D(blood,crust),texture2D(bloodDetail,crust),bloodMix),gore.y);
    stain=smoothstep(.25,.8,tex.a)*reach*gore.x;
  }`
export function faceUV(geometry:T.BufferGeometry,kind:Species){
  if(kind==='opossum'){
    // No separate face chart: the white muzzle and the dark patch around
    // each eye are painted on the coat itself.
    geometry.setAttribute('faceUV',new T.BufferAttribute(new Uint16Array(geometry.attributes.position.count*4),4,true))
    return
  }
  if(kind!=='wolf')return preyUV(geometry,kind)
  const {x:eyeX,y:eyeY}=head.wolf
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

function preyUV(geometry:T.BufferGeometry,kind:PreyKind){
  const pos=geometry.attributes.position
  const chart=new Uint16Array(pos.count*4)
  const spec=head[kind]
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i)/spec.unit,y=spec.floor-pos.getY(i)/spec.unit,z=spec.origin+pos.getZ(i)/spec.unit
    if(z>spec.z+201||y>spec.y+297)continue
    const a=Math.abs(x)
    // Align the atlas with both the nasal plane and the broader zygoma.
    // The foreshortening of the snout differs between a hare and a deer.
    let u,v,weight
    if(kind==='hare'){
      const ear=smooth(264,115,y),nose=smooth(361,422,y)
      u=317-x*(.656+.14*ear+.37*nose)
      v=323+(y-327)*(.98+.25*nose)
      weight=Math.max(smooth(326,215,z),ear*smooth(401,340,z))
        *smooth(547,458,y)*smooth(157,111,a)
    }else if(kind==='roe'){
      const ear=smooth(150,45,y),nose=smooth(183,225,y)
      // Roll the plane around the nostrils. On an elongated muzzle a
      // straight projection would pull the dark nose over both cheeks.
      const cheek=nose*smooth(228,263,z)*smooth(318,264,z)*smooth(59,38,a)
      u=941-x*(1.46+.34*ear-.18*nose+.66*cheek)
      v=290+(y-172)*(1.73+.17*nose)
      weight=Math.max(smooth(421,343,z),ear*smooth(440,410,z))
        *smooth(345,250,y)*smooth(128,78,a)
    }else if(kind==='boar'){
      const ear=smooth(242,114,y),nose=smooth(330,448,y)
      u=320-x*(.835+.47*ear+.23*nose)
      v=894+(y-283)*(1.01+.23*nose)
      weight=Math.max(smooth(400,270,z),ear*smooth(405,348,z))
        *smooth(555,487,y)*smooth(197,119,a)
    }else{
      const ear=smooth(180,65,y),nose=smooth(226,282,y)
      u=942-x*(1.67-.32*nose+.17*ear)
      v=933+(y-213)*(1.53+.15*nose)
      weight=Math.max(smooth(242,164,z),ear*smooth(258,213,z))
        *smooth(369,294,y)*smooth(143,83,a)
    }
    const row=kind==='hare'||kind==='roe'?0:627
    const col=kind==='hare'||kind==='boar'?0:627
    // Keep every sample inside its tile even along triangle edges.
    u=clamp(u,col+13,col+614)
    v=clamp(v,row+13,row+614)
    const shadow=smooth(spec.z+spec.width*2.7,spec.z+spec.width,z)
    chart.set([u/1254,1-v/1254,weight,shadow].map(f=>Math.round(clamp(f)*65535)),i*4)
  }
  geometry.setAttribute('faceUV',new T.BufferAttribute(chart,4,true))
}

// Use the tangent to the animal's orbital rim when hiding the iris
// painted on either coat. This also follows a nearly side-facing eye.
export function orbitFrame(kind:Species){
  const s=head[kind]
  const v=new T.Vector4(s.x*s.unit,(s.floor-s.y)*s.unit,(s.z-s.origin)*s.unit,kind==='fox'?.19:.09)
  const basis=new T.Vector4(Math.cos(s.yaw),Math.sin(s.yaw),s.width*s.unit,s.height*s.unit)
  return {v,basis}
}

function nose(kind:Species){
  const snout=kind==='boar'
  const g=kind==='wolf'||snout?new T.SphereGeometry(1,64,40):new T.SphereGeometry(1,44,28)
  const p=g.attributes.position
  const rgb=new Float32Array(p.count*3)
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    const ax=Math.abs(x)
    const pit=snout?bell((ax-.427)/.207,(y+.045-(ax-.427)*.37)/.37)*smooth(-.2,-.59,z)
      :bell((ax-.49)/.244,(y+.1-(ax-.49)*.63)/.264)*smooth(-.2,-.57,z)
    const seam=bell(x/.051,(y+.61)/.42)*smooth(0,-.7,z)
    const groove=bell((ax-.69)/.36,(y+.37)/.064)*smooth(.1,-.38,z)
    const grain=Math.sin(x*109+3*Math.sin(y*31))*Math.sin(z*135-2.7*Math.cos(x*28))
    const width=snout?1+.056*y:.95+.137*y+.12*smooth(-.89,.01,y)
    // The boar's nasal disc is flattened, rimmed and pierced vertically.
    const tip=snout?Math.sign(z)*(1-(1-Math.abs(z))**3)-.08*Math.sin(6*Math.abs(z))+.075*y:z-.098*y
    p.setXYZ(i,x*width,y,tip+.38*pit+.075*seam+.064*groove+.005*grain)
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
  const dimensions={
    wolf:[29,18,23],fox:[21,13,16],hare:[16,6.6,6.4],roe:[23,14,17],boar:[48,32,25],opossum:[20,15,18]
  }[kind]
  if(kind==='hare')leather.color.setHex(0x775854)
  if(kind==='boar')leather.color.setHex(0x624a45)
  if(kind==='opossum')leather.color.setHex(0xd08a84)
  nose.name=kind+' nose'
  nose.scale.fromArray(dimensions).multiplyScalar(head[kind].unit)
  return nose
}

// A single draw on Low and in the ice reflection. The base atlas already
// contains the iris, so this path needs no extra eye meshes or HD maps.
export function lightFace(material:T.MeshBasicMaterial,mask:T.Texture,kind:Species,gore:CoatMotion){
  material.onBeforeCompile=s=>{
    const detail=extraMap('blood-hd',maps.blood)
    s.uniforms.baseHead={value:mask}
    s.uniforms.blood={value:maps.blood}
    s.uniforms.bloodDetail=detail.tex
    s.uniforms.bloodMix=detail.mix
    s.uniforms.gore=gore
    material.customProgramCacheKey=()=>'face-'+kind
    s.vertexShader='attribute vec4 faceUV; varying vec3 faceChart; varying vec3 restPoint;\n'+s.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nfaceChart=faceUV.xyz;\nrestPoint=position;')
    s.fragmentShader='uniform sampler2D baseHead; varying vec3 faceChart; varying vec3 restPoint;\n'
      +bloodUniforms+bloodCode(kind)+s.fragmentShader.replace(
      '#include <map_fragment>',`
      vec4 flank=texture2D(map,vMapUv);
      if(faceChart.z>.0001){
        vec3 head=textureLod(baseHead,faceChart.xy,.18).rgb;
        flank.rgb=mix(flank.rgb,head,clamp(faceChart.z,0.,1.));
      }
      vec4 bloodTex; float stain;
      bloodAt(bloodTex,stain);
      // This coat is unlit. Blood on it keeps the darkness the lit one gives,
      // and lets the fur show through, or it reads as a red mask.
      flank.rgb=mix(flank.rgb,bloodTex.rgb*.5,stain*.82);
      diffuseColor*=flank;`)
  }
}

// Almond-shaped corneas. The pigmented iris is offset towards the
// muzzle so the two visual axes converge instead of looking outwards.
function eye(side:number,lids:{value:number},kind:Species){
  const spec=head[kind]
  const hare=kind==='hare',deer=kind==='roe',fox=kind==='fox',wolf=kind==='wolf'
  const co=Math.cos(spec.yaw),si=Math.sin(spec.yaw)
  const cols=wolf||hare?38:30
  const g=new T.PlaneGeometry(2,2,cols,wolf||hare?22:18)
  const p=g.attributes.position
  const rgb=new Float32Array(p.count*3)
  const dark=new T.Color(0x171313),iris=new T.Color(spec.iris)
  const pupil=new T.Color(0x08070b),glint=new T.Color(0xe4f6ff)
  const c=new T.Color()
  for(let i=0;i<p.count;i++){
    const t=p.getX(i)*side,v=p.getY(i)
    const u=t*13.4
    const h=v*(1-Math.pow(Math.abs(t),hare?2:1.72))**(hare?.51:.81)*8.15
    const y=h+u*(wolf?.253:fox?.18:.067)
    const d=Math.hypot((u+1.55)/(hare?11:deer?9:7.62),(y-.75)/(hare?8:7.48))
    const angle=Math.atan2(y-.75,u+1.55)
    const fibre=.093*Math.sin(angle*24+d*.62)+.059*Math.cos(angle*67)
    const color=(1-.6*smooth(-.8,7,y))*(1.02+fibre-.53*smooth(.81,1,d))
    c.copy(iris).multiplyScalar(color).lerp(dark,smooth(.83,1.05,d))
    const pupilRadius=deer?Math.hypot((u+1)/8.5,y/2.95):
      fox?Math.hypot((u+1.6)/2.65,(y-.3)/6.64):d/(hare?.83:.53)
    c.lerp(pupil,smooth(1.09,.91,pupilRadius)).lerp(dark,smooth(.75,.99,Math.abs(v)))
    c.lerp(glint,.86*bell((u+1.4-side*2.7)/1.39,(y-3.7)/1.02))
    c.toArray(rgb,i*3)
    const bevel=1-t*t-.66*(y/8)**2
    if(wolf)p.setXYZ(i,u*side,y,.69*u+.88-6.75*bevel)
    else{
      const along=t*spec.width,vertical=y*spec.height/8.15
      const pitch=hare?.52:deer?.24:fox?.12:.08
      const depth=spec.width*(.09-(hare?.59:.46)*bevel)+vertical*pitch
      p.setXYZ(i,(along*co-depth*si)*side,vertical,along*si+depth*co)
    }
  }
  g.setAttribute('color',new T.BufferAttribute(rgb,3))
  // Both corners close to a single point. Remove the collapsed triangles
  // and wind the others outwards, toward the front of the animal (-Z).
  const index=g.index!,triangles:number[]=[]
  const corner=(i:number)=>i%(cols+1)===0?0:i%(cols+1)===cols?cols:i
  for(let i=0;i<index.count;i+=3){
    const a=corner(index.getX(i)),b=corner(index.getX(i+1)),c=corner(index.getX(i+2))
    if(a!==b&&b!==c&&a!==c)triangles.push(b,a,c)
  }
  g.setIndex(triangles)
  g.attributes.uv.setY(0,.5)
  g.attributes.uv.setY(cols,.5)
  g.computeVertexNormals()
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.41})
  // Slide the upper and lower rims over a fixed cornea. Scaling the
  // eyeball vertically would also deform its pupil and catchlight.
  material.onBeforeCompile=s=>{
    s.uniforms.closure=lids
    s.uniforms.lidPelt={value:new T.Color({wolf:0x766354,fox:0x78452b,hare:0x948b82,roe:0x755b49,boar:0x584944,opossum:0xd9d3c9}[kind])}
    s.vertexShader='varying vec2 eyePosition;\n'+s.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\neyePosition=uv*2.-1.;')
    s.fragmentShader='uniform float closure; uniform vec3 lidPelt; varying vec2 eyePosition;\n'+s.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        float arch=.13*eyePosition.x*eyePosition.x;
        float y=eyePosition.y-arch;
        float upper=1.-1.34*closure;
        float lower=-1.+.78*closure;
        float edge=min(upper-y,y-lower);
        float lid=1.-smoothstep(-.075,.008,edge);
        float hair=1.+.09*sin(47.*eyePosition.x-9.*y+4.*sin(11.*eyePosition.x));
        float margin=1.-.84*smoothstep(.55,1.05,length(eyePosition*vec2(1.,.86)));
        vec3 skin=mix(vec3(.006,.004,.003),lidPelt*hair,margin*smoothstep(.066,.6,-edge));
        diffuseColor.rgb=mix(diffuseColor.rgb,skin,lid);
      `).replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,.88,lid);
      `)
  }
  const lens=new T.Mesh(g,material)
  lens.name=side===1?'Left eye':'Right eye'
  lens.scale.setScalar(spec.unit)
  return lens
}

export function features(kind:Species,bone:T.Bone,rest:T.Vector3,lids:{value:number}){
  const s=head[kind]
  const attach=(m:T.Mesh,x:number,y:number,z:number)=>{
    m.receiveShadow=true
    m.position.set(x*s.unit,(s.floor-y)*s.unit,(z-s.origin)*s.unit).sub(rest)
    bone.add(m)
    return m
  }
  const [y,z]={wolf:[281,34],hare:[428,80],fox:[284,40],boar:[473,34],roe:[233,225],opossum:[692,22]}[kind]
  attach(nose(kind),0,y,z)
  return [-1,1].map(side=>attach(eye(side,lids,kind),s.x*side,s.y,s.z))
}
