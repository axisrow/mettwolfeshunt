import * as T from 'three'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {extraMap,maps} from './assets.ts'
import {random,smooth,tau} from './math.ts'

// Break a convex stone along joint planes, then grow a separate, softer layer
// of snow above its ledges. Unit dimensions refer to the collision volume.
export function outcrop(seed:number,coarse=false){
  const source=new T.IcosahedronGeometry(1,coarse?2:9)
  source.deleteAttribute('normal')
  source.deleteAttribute('uv')
  const g=mergeVertices(source,.0001)
  source.dispose()
  const rnd=random(6118+seed*79)
  const planes:T.Vector4[]=[]
  const faces=5+seed%4
  for(let i=0;i<faces;i++){
    const a=tau*(i+rnd()*.41)/faces
    planes.push(new T.Vector4(Math.sin(a),(rnd()-.33)*.58,Math.cos(a),.73+.26*rnd()))
  }
  for(let j=0;j<4;j++){
    const a=j*1.57+rnd()*.72, slope=.43+.53*rnd()
    planes.push(new T.Vector4(Math.sin(a)*slope,1,Math.cos(a)*slope,.81+rnd()*.27))
  }
  const pitch=.22*Math.cos(seed*13),roll=.19*Math.sin(seed*31+2)
  planes.push(new T.Vector4(pitch,1,roll,.75+rnd()*.14))
  const p=g.attributes.position
  const hints=new Float32Array(p.count*3)
  const depth=.78+rnd()*.18
  for(let i=0;i<p.count;i++){
    let x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    let r=.978
    for(const f of planes)r=Math.min(r,f.w/Math.max(.0001,f.x*x+f.y*y+f.z*z))
    const seam=(x*.77+y+z*.26)*13+seed
    const strata=.047*Math.sin(seam)-.036*Math.exp(-47*Math.cos(seam*.73)**2)
    const cut=.037*Math.sin(16*z+7*y+seed)*Math.sin(17*x+12*y-5*z)
    const chip=rnd()*.03-.015
    const m=r+(.21+.79*smooth(.0,.44,y))*(strata+cut+chip)
    const shape=m*(1+.11*smooth(.31,.03,y))
    const tint=.87+strata*2+cut+.066*rnd()
    hints.set([y,tint,rnd()],i*3)
    p.setXYZ(i,x*shape,y*m*.99+.04,z*shape*depth)
  }
  g.computeVertexNormals()
  const n=g.attributes.normal
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    const tilt=n.getY(i)
    const windward=Math.cos(seed+.14)*x+Math.sin(seed)*z
    const spot=.086*Math.sin(7*x+1.6*seed+9*z)*Math.sin(10*y+8*x+7*z)
    const cover=smooth(.41,.70,tilt*.61+y*.39+spot+.057*windward)
    const drift=.168*cover*(1+.13*Math.cos(5*x+seed)+.12*Math.sin(6*z))+.03*cover*windward
    // A lip of powder projects past upper edges. Retain the silhouette
    // of the fracture where rock shows through on the windward side.
    p.setXYZ(i,x+cover*.049*n.getX(i),y+drift,z+cover*.049*n.getZ(i))
    hints[i*3]=cover
  }
  let high=0
  for(let i=0;i<p.count;i++)high=Math.max(high,p.getY(i))
  for(let i=0;i<p.count;i++){
    const r=Math.hypot(p.getX(i),p.getZ(i))
    const edge=r>.88?(.88+.12*Math.tanh((r-.88)/.14))/r:1
    p.setXYZ(i,p.getX(i)*edge,p.getY(i)/high,p.getZ(i)*edge)
  }
  p.needsUpdate=true
  g.setAttribute('vein',new T.BufferAttribute(hints,3))
  g.computeVertexNormals()
  return g
}

export function graniteMaterial(simple=false){
  const detail=extraMap('gneiss-hd',maps.bark)
  const mat=simple ? new T.MeshLambertMaterial() : new T.MeshStandardMaterial({roughness:.89})
  mat.customProgramCacheKey=()=>simple?'shale-low':'shale'
  mat.onBeforeCompile=s=>{
    s.uniforms.granite=detail.tex
    s.uniforms.hdAmount=detail.mix
    s.uniforms.snowField={value:maps.snow}
    const vary='varying vec3 vHints; varying vec3 vRock; varying vec3 vStoneNormal;\n'
    s.vertexShader=vary+'attribute vec3 vein;\n'+s.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vHints=vein;
      vRock=(instanceMatrix*vec4(transformed,1.)).xyz;
      vStoneNormal=inverseTransformDirection(transformedNormal,viewMatrix);
    `)
    s.fragmentShader=vary+`
      uniform sampler2D granite;
      uniform sampler2D snowField;
      uniform float hdAmount;
    `+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 axis=pow(abs(normalize(vStoneNormal)),vec3(4.));
      axis/=max(.002,axis.x+axis.y+axis.z);
      vec3 uvw=vRock*.89;
      ${simple?`
        vec3 quartz=texture2D(granite,uvw.xy-uvw.z*vec2(.59,.22)).rgb;
      `:`
        vec3 quartz=texture2D(granite,uvw.zy).rgb*axis.x
                   +texture2D(granite,uvw.xz).rgb*axis.y
                   +texture2D(granite,uvw.xy).rgb*axis.z;
        quartz*=.70+texture2D(granite,uvw.xy*.29+uvw.z*.095).g*2.7;
      `}
      float luma=dot(quartz,vec3(.29,.57,.14));
      quartz=mix(vec3(luma*.76+.014),quartz,hdAmount*.92);
      float powder=texture2D(snowField,vRock.xz*.58+vRock.y*.264).g;
      float lip=smoothstep(.35,.68,vHints.r+(powder-.65)*.63+(luma-.13)*.56);
      vec3 gneiss=quartz*vHints.g*vec3(.78,.787,.81);
      gneiss*=1.-.39*smoothstep(.06,.48,vHints.r);
      vec3 cap=vec3(.969,.984,1.)*(.654+.43*powder);
      diffuseColor.rgb*=mix(gneiss,cap,lip);
    `)
    if(!simple){
      s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_begin>',`
        #include <normal_fragment_begin>
        vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
        vec3 face=normalize(cross(dx,dy));
        normal=normalize(mix(normal,face,(1.-lip)*.37));
        vec3 a=cross(dy,normal),b=cross(normal,dx);
        float det=dot(dx,a);
        float h=mix(.018*luma,.0022*powder,lip);
        vec3 slope=sign(det)*(dFdx(h)*a+dFdy(h)*b);
        normal=normalize(max(abs(det),.00000001)*normal-slope);
      `)
    }
  }
  return mat
}
