import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import * as T from 'three'
import {maps} from './assets.ts'
import {type Point, random, tau, mix, clamp, smooth, dist} from './math.ts'
import {Forest, ground, ice, type Tree} from './terrain.ts'

const two = Math.PI*2
const sign = [-1,1]
const temp = new T.Object3D()
type Bill = {x:number,y:number,z:number,rot:number,width:number,h:number}
export const sunDir = new T.Vector3(.023,.29,-1).normalize()
export type Quality = 'low'|'medium'|'high'
const horizon = 184
function sky(){
  // Long-lens mountain panorama projected to the horizon. Keep the opposite
  // sky cool and switch to Rayleigh blue toward the zenith.
  const sphere=new T.Mesh(new T.SphereGeometry(255,60,30),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,depthTest:false,
    uniforms:{panorama:{value:maps.mountains}},
    vertexShader:`
    varying vec3 vDir;
    void main(){
      vDir=position;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader:`
    varying vec3 vDir;
    uniform sampler2D panorama;
    void main(){
      vec3 d=normalize(vDir);
      float u=atan(d.x,-d.z)/4.83322 + .4859;
      float v=.268+asin(d.y)*1.10;
      float offset=fract(u+.25);
      vec3 sky=texture2D(panorama,vec2(abs(offset*2.-1.),clamp(v,.0,1.))).rgb;
      float back=smoothstep(-.21,.52,d.z);
      float east=1.-smoothstep(.0,.92,abs(atan(d.x,-d.z)));
      sky=mix(vec3(.51,.68,.827)*(.52+.55*sky.b), sky, min(1.,.52+east));
      float light=max(0.,dot(d,normalize(vec3(.023,.108,-1.))));
      sky+=vec3(.18,.081,.013)*pow(light,66.)+vec3(.35,.25,.16)*pow(light,1320.);
      sky=mix(sky,vec3(.39,.55,.72)*(.3+.59*sky.b),back*.92);
      sky=mix(sky,vec3(.42,.55,.68),smoothstep(.88,.996,d.z));
      sky=mix(sky,vec3(.56,.68,.78),(1.-smoothstep(-.015,.064,v))*.62);
      sky=mix(sky,vec3(.036,.103,.228),smoothstep(.79,1.5,v));
      gl_FragColor=vec4(sky,1.);
      #include <colorspace_fragment>
    }`
  }))
  sphere.frustumCulled=false
  sphere.renderOrder=-9999
  return sphere
}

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
function trunk(){
  const data=blank()
  const rnd=random(448)
  const rings=[[0,.022],[.044,.016],[.31,.012],[.64,.008],[.94,.002]]
  const section=11
  for(const [j,[y,r]] of rings.entries())for(let i=0;i<=section;i++){
    const a=two*i/section
    const radius=r*(1+.064*Math.sin(a*6))
    data.p.push(radius*Math.cos(a)-y*y*.011,y,radius*Math.sin(a))
    const color=(.52+rnd()*.42)*mix(1,.54,y)
    data.c.push(color,color,color*1.12)
    data.uv.push(i/section,y*6.4)
    if(i===section||j===rings.length-1)continue
    const k=j*(section+1)+i
    data.idx.push(k,k+section+1,k+1,k+1,k+section+1,k+section+2)
  }
  return geometry(data)
}
function crown(type:number){
  const rnd=random(17*type+137)
  const g=blank()
  const count=type===1?12:17
  for(let j=0;j<count;j++){
    const frac=j/count
    const y=.046+.965*frac
    const tiers=Math.ceil(9.4-frac*3+2*rnd())
    for(let i=0;i<tiers;i++){
      const a=i/tiers*tau+j*1.67+rnd()*.43
      const x=Math.cos(a),z=Math.sin(a)
      const length=(type===1?.168:type===2?.193:.206)*(.45+.56*rnd())*Math.pow(1-frac,.67)
      const low=y+(rnd()-.5)*(.064-.038*frac)
      const drop=length*(.21+.53*rnd()-.25*frac**5)
      const dense=type===2||rnd()<(type===1?.39:.67)
      const shade=(.58+.51*rnd())*(.62+.52*frac)
      const sway=length*(rnd()-.5)*.45
      const bend=length*rnd()*.1
      for(const flat of [false,true]){
        if(flat && !dense && frac<.86)continue
        strip(g,3)
        for(let l=0;l<=3;l++){
          const u=l/3
          const t=length*u
          for(const k of sign){
            const width=k*length*(flat?.192:.21)
            const right=flat?width:width*.22
            const dy=flat?width*.29+.002:width
            g.p.push(x*t-z*(right+sway*u*u)-y*y*.011,low+dy-drop*u-Math.sin(u*3.14)*bend,z*t+x*(right+sway*u*u))
            g.uv.push(u,dense?(k<0?.444:.99):(k<0?.012:.422))
            const c=shade*(.46+.64*u)*(k>0?1:.73)
            g.c.push(c*.92,c,c*1.15)
          }
        }
      }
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
    }
  }
  return geometry(g)
}

function shrub(type:number){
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
function farTree(type:number){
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
function rocks(seed:number,lite=false){
  const src=new T.IcosahedronGeometry(1,lite?1:4)
  const v=src.getAttribute('position'),d=blank()
  for(let i=0;i<v.count;i++){
    let x=v.getX(i),y=v.getY(i),z=v.getZ(i)
    const n=Math.sin(9*x+6*z-1.6*y+seed)*Math.sin(7*y-4*x)*.125+Math.sin(7*z+5*y)*.085
    const snow=smooth(.15,.43,y-n-.15*x+.1*z)
    const round=1+n*(1-.55*snow)
    d.p.push(x*round,y*round+.037+snow*.11,z*round*.82)
    d.uv.push(.7*x+.236*z,.84*y-.132*z)
    d.c.push(snow,n+.4,0)
  }
  const geo=geometry(d)
  geo.setIndex(null)
  geo.deleteAttribute("normal")
  const smoothGeo=mergeVertices(geo,.0001)
  smoothGeo.computeVertexNormals()
  return smoothGeo
}
function rockMaterial(){
  const mat=new T.MeshLambertMaterial({map:maps.bark,vertexColors:true})
  mat.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`
      vec3 stone=vec3(.64,.74,.87)*dot(diffuseColor.rgb,vec3(.32,.44,.24));
      diffuseColor.rgb=mix(stone,vec3(.87,.914,.99),vColor.r);
    `)
  }
  return mat
}

function layer(map:T.Texture,cutout:number,shadow:T.Texture,subject:T.Vector3,prey:T.Vector4) {
  const m=new T.MeshBasicMaterial({map,vertexColors:true,side:T.DoubleSide,alphaTest:cutout})
  m.onBeforeCompile=shader=>{
    shader.uniforms.treeShade={value:shadow}
    shader.uniforms.subject={value:subject}
    shader.uniforms.prey={value:prey}
    const decl='varying float vRange; varying vec3 vWorld; varying vec3 vRel;\n'
    shader.vertexShader=decl+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vRange=length(mvPosition.xyz);
      vWorld=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
      vRel=position;
    `)
    shader.fragmentShader=decl+'uniform sampler2D treeShade; uniform vec3 subject; uniform vec4 prey;\n'+shader.fragmentShader
      .replace('#include <alphatest_fragment>',`
        #include <alphatest_fragment>
        if (vRange<6.8 || (prey.w>0. && vRange<17.)) {
          // Cut a soft corridor only where a branch or bush passes between
          // the camera and the animal. Leave the rest of the crown in place.
          vec3 ray=subject-cameraPosition;
          float p=clamp(dot(vWorld-cameraPosition,ray)/dot(ray,ray),0.,1.);
          float radial=length(vWorld-cameraPosition-p*ray);
          float cover=smoothstep(.45+.40*p,.67+.53*p,radial)*smoothstep(.57,1.42,vRange);
          if(prey.w>0.){
            vec3 sight=prey.xyz-cameraPosition;
            float t=clamp(dot(vWorld-cameraPosition,sight)/max(.01,dot(sight,sight)),0.,1.);
            float radius=prey.w*(.53+.47*t);
            float edge=length(vWorld-cameraPosition-t*sight);
            cover=min(cover,smoothstep(radius*.64,radius,edge));
          }
          float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
          if (cover<=noise) discard;
        }
        vec3 dir=normalize(vWorld-cameraPosition);
        float back=max(0.,dot(dir, normalize(vec3(.023,.108,-1.))));
        float sun=pow(back,29.);
        float shade=texture2D(treeShade,vWorld.xz/368.+.5).r;
        float lift=smoothstep(0.,.61,vRel.y);
        float warm=.23*lift+sun*(.35+.48*shade);
        vec3 lighting=mix(vec3(.51,.68,.89),vec3(1.,.98,.97),lift*.79+.21*shade);
        diffuseColor.rgb*=lighting;
        diffuseColor.rgb+=warm*vec3(.76,.39,.09)*smoothstep(.25,.78,diffuseColor.b);
        diffuseColor.rgb+=vec3(.23,.081,.025)*sun*smoothstep(3.,43.,vRange);
      `)
  }
  return m
}

class Batch {
  mesh:T.InstancedMesh
  constructor(scene:T.Scene,g:T.BufferGeometry,m:T.Material,n:number){
    this.mesh=new T.InstancedMesh(g,m,n)
    this.mesh.count=0
    this.mesh.frustumCulled=false
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(this.mesh)
  }
  add(x:number,y:number,z:number,rot:number,w:number,h:number,light:number){
    const mesh=this.mesh
    if(mesh.count>=mesh.instanceMatrix.count)return
    temp.position.set(x,y,z)
    temp.scale.set(w,h,w)
    temp.rotation.y=rot
    temp.updateMatrix()
    mesh.setMatrixAt(mesh.count,temp.matrix)
    mesh.setColorAt(mesh.count,new T.Color(light*.94,light,light*1.065))
    mesh.count++
  }
  flush(){
    this.mesh.visible=this.mesh.count>0
    this.mesh.instanceMatrix.needsUpdate=true
    if(this.mesh.instanceColor)this.mesh.instanceColor.needsUpdate=true
  }
}

// A fixed, diffuse ground shadow layer. Renders once regardless of tree count;
// moving animals use the directional shadow map and close contact shadows.
function canopy(forest:Forest){
  const dim=2048
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=dim
  const ctx=canvas.getContext('2d')!
  ctx.fillStyle='white'
  ctx.fillRect(0,0,dim,dim)
  const pixel=dim/(2*horizon)
  ctx.translate(dim/2,dim/2)
  ctx.scale(pixel,pixel)
  function shadow(x:number,z:number,r:number,strength:number){
    const g=ctx.createRadialGradient(x,z,0,x,z,r)
    g.addColorStop(0,'rgba(9,17,26,'+strength+')')
    g.addColorStop(1,'rgba(12,21,34,0)')
    ctx.fillStyle=g
    ctx.fillRect(x-r,z-r,2*r,2*r)
  }
  const source=document.createElement('canvas')
  const im=maps.spruce.image as HTMLImageElement
  source.width=source.height=324
  const tree=source.getContext('2d')!
  tree.drawImage(im,0,0,source.width,source.height)
  tree.globalCompositeOperation='source-in'
  tree.fillStyle='#192e44'
  tree.fillRect(0,0,source.width,source.height)
  for(const p of forest.trees){
    const len=p.h*3.1,w=p.h*.42
    shadow(p.x,p.z,p.h*.23,.76)
    ctx.save()
    ctx.translate(p.x,p.z)
    ctx.rotate(.023)
    ctx.scale(1,-1)
    ctx.globalAlpha=.73
    ctx.drawImage(source,p.type*source.width/3,0,source.width/3,source.height,-w/2,-len,w,len)
    ctx.restore()
  }
  for(const p of forest.rocks){
    shadow(p.x,p.z,p.r*1.6,.91)
    shadow(p.x-p.h*.1,p.z+p.h*.73,p.r*1.65,.83)
  }
  const map=new T.CanvasTexture(canvas)
  map.flipY=false
  map.anisotropy=4
  return map
}
function snowMaterial(shadow:T.Texture){
  const mat=new T.MeshPhongMaterial({map:maps.snow,specular:0x151515,shininess:8})
  mat.onBeforeCompile=s=>{
    s.uniforms.stampMap={value:shadow}
    s.vertexShader='attribute float bank; varying float vBank; varying vec2 vTerrain;\n'+s.vertexShader.replace('#include <begin_vertex>',`
       #include <begin_vertex>
       vBank=bank;
       vTerrain=position.xz;
    `)
    s.fragmentShader='varying float vBank; varying vec2 vTerrain; uniform sampler2D stampMap;\n'+s.fragmentShader
    .replace('#include <map_fragment>',`
      vec3 print=texture2D(stampMap,vTerrain/368.+.5).rgb;
      float close=1.-smoothstep(7.,23.,length(vViewPosition));
      vec2 uv=vTerrain*.1667;
      vec3 grain=texture2D(map,uv).rgb;
      vec3 coarse=texture2D(map,uv.yx*3.2).rgb;
      vec3 flakes=mix(grain,coarse,.26*close);
      float powder=clamp(.18+dot(flakes,vec3(.34,.34,.29)),.49,1.0);
      vec3 frost=vec3(.365,.515,.66)*(.65+.4*coarse.r)+.12*grain;
      float blend=smoothstep(-.26,.22,vBank+.68*(grain.r-.65));
      diffuseColor.rgb=mix(frost,vec3(1.,1.,.992)*powder,blend);
      diffuseColor.rgb*=mix(vec3(.31,.52,.73), vec3(1.,.963,.86),print.r);
      diffuseColor.rgb+=step(.9,coarse.r)*.15*close;
    `).replace('#include <specularmap_fragment>',`
      float specularStrength = 1.+(1.-blend)*5.;
    `)
  }
  return mat
}

function snowPatch(x:number,z:number,count:number){
  // Extend the outer row down so adjacent LODs meet on uneven slopes.
  const step=30/count
  const geo=new T.PlaneGeometry(30+2*step,30+2*step,count+2,count+2)
  geo.rotateX(-Math.PI/2)
  geo.translate(x,0,z)
  const p=geo.getAttribute('position')
  const depth=[]
  for(let i=0;i<p.count;i++){
    const X=clamp(p.getX(i),x-15,x+15),Z=clamp(p.getZ(i),z-15,z+15)
    const rim=X!==p.getX(i)||Z!==p.getZ(i)
    p.setXYZ(i,X,ground(X,Z)-(rim?Math.min(.76,step*.53):0),Z)
    depth.push(ice(X,Z))
  }
  geo.setAttribute('bank',new T.Float32BufferAttribute(depth,1))
  const colors=[]
  for(let i=0;i<p.count;i++){
    const frost=smooth(-.2,.17,depth[i])
    colors.push(.51+.49*frost,.79+.21*frost,1.)
    geo.getAttribute('uv').setXY(i,p.getX(i)/6,p.getZ(i)/6)
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.computeVertexNormals()
  const normal=geo.getAttribute('normal')
  const n=new T.Vector3()
  for(let i=0;i<p.count;i++){
    const X=p.getX(i),Z=p.getZ(i)
    if(Math.abs(x-X)<14.999&&Math.abs(z-Z)<14.999)continue
    n.set(ground(X-.12,Z)-ground(X+.12,Z),.24,ground(X,Z-.12)-ground(X,Z+.12)).normalize()
    normal.setXYZ(i,n.x,n.y,n.z)
  }
  geo.computeBoundingSphere()
  return geo
}

export class Landscape {
  sky=sky()
  subject=new T.Vector3()
  prey=new T.Vector4(0,0,0,0)
  sun=new T.DirectionalLight(0xffce88,2.38)
  forest:Forest
  plants:Bill[][]=[]
  detailed:Batch[]=[]
  bushes:Batch[]=[]
  distant:Batch[]=[]
  stones:Batch[]=[]
  trunk:Batch
  fullRock:T.BufferGeometry[]=[]
  basicRock:T.BufferGeometry[]=[]
  fullMat:T.Material
  fullSnow:T.Material
  basicMat=rockMaterial()
  basicSnow:T.Material
  settings:Quality
  last=new T.Vector3(0,0,900)
  lastAngle=20
  terrain:{mesh:T.Mesh,light:T.BufferGeometry,coarse:T.BufferGeometry,fine?:T.BufferGeometry,pt:Point}[]=[]
  constructor(scene:T.Scene,forest:Forest,quality:Quality) {
    this.settings=quality
    this.forest=forest
    scene.background=new T.Color(0xc3d1db)
    scene.fog=new T.FogExp2(0xb2c5d6,.0145)
    scene.add(this.sky,this.sun,this.sun.target,new T.HemisphereLight(0xd0e1ff,0xa9c6e2,1.71))
    this.sun.shadow.mapSize.set(1024,1024)
    Object.assign(this.sun.shadow.camera,{near:.33,far:78,left:-9,right:9,bottom:-9,top:9})
    this.sun.shadow.normalBias=.011
    this.sun.shadow.bias=-.0003
    this.sun.shadow.camera.updateProjectionMatrix()
    maps.snow.wrapS=maps.snow.wrapT=maps.bark.wrapS=maps.bark.wrapT=T.RepeatWrapping
    const shade=canopy(forest)
    const snow=this.fullSnow=snowMaterial(shade)
    this.basicSnow=new T.MeshBasicMaterial({map:maps.snow,vertexColors:true})
    this.basicSnow.onBeforeCompile=s=>{
      s.uniforms.stampMap={value:shade}
      s.fragmentShader='uniform sampler2D stampMap;\n'+s.fragmentShader.replace('#include <map_fragment>',`
        vec3 print=texture2D(stampMap,vMapUv*6./368.+.5).rgb;
        float snow=texture2D(map,vMapUv).g;
        diffuseColor.rgb*=mix(vec3(.31,.52,.73), vec3(1.,.963,.86),print.r)*(.27+.66*snow);
      `)
    }
    for(let i=-6;i<6;i++)for(let j=-6;j<6;j++){
      const pt={x:(i+.5)*30,z:(j+.5)*30}
      const coarse=snowPatch(pt.x,pt.z,24)
      const mesh=new T.Mesh(coarse,snow)
      mesh.receiveShadow=true
      scene.add(mesh)
      const light=snowPatch(pt.x,pt.z,9)
      this.terrain.push({mesh,coarse,light,pt})
    }
    const bark=new T.MeshLambertMaterial({map:maps.bark,vertexColors:true})
    const spruce=layer(maps.spruce,.34,shade,this.subject,this.prey)
    const branch=layer(maps.branch,.55,shade,this.subject,this.prey)
    const brush=layer(maps.brush,.33,shade,this.subject,this.prey)
    const rock=this.fullMat=rockMaterial()
    this.trunk=new Batch(scene,trunk(),bark,400)
    for(let i=0;i<3;i++){
      this.detailed.push(new Batch(scene,crown(i),branch,140))
      this.distant.push(new Batch(scene,farTree(i),spruce,700))
      this.basicRock.push(rocks(i*2,true))
      this.fullRock.push(rocks(i*2))
      this.stones.push(new Batch(scene,this.fullRock[i],rock,220))
    }
    for(let i=0;i<4;i++){
      this.bushes.push(new Batch(scene,shrub(i),brush,760))
      this.plants.push([])
    }
    const rnd=random(5551)
    for(let i=0;i<4280;i++){
      const gx=rnd()*310-155,gz=rnd()*310-155
      const type=Math.floor(rnd()*4)
      for(let j=0;j<4;j++){
        const x=gx+rnd()*3-1.5,z=gz+rnd()*3-1.5
        if(ice(x,z)<.06 || (Math.abs(x)<1.9&&z>32&&z<62))continue
        const h=(.25+rnd()**2*.63)*(type===2?1.5:type===0?.74:1)
        this.plants[type].push({x,z,y:ground(x,z)-.057,rot:rnd()*6.28,h,width:h*(.74+rnd()*.68)})
      }
    }
  }
  update(cam:T.PerspectiveCamera,focus:T.Vector3,angle:number){
    const low=this.settings==='low',mid=this.settings==='medium'
    this.subject.set(focus.x,focus.y+.56,focus.z)
    this.sky.position.copy(cam.position)
    this.sun.castShadow=!low
    this.sun.position.copy(focus).addScaledVector(sunDir,39)
    this.sun.target.position.copy(focus)
    this.sun.target.updateMatrixWorld()
    if(this.last.distanceToSquared(cam.position)<.68 && Math.abs(angle-this.lastAngle)<.11)return
    this.last.copy(cam.position)
    this.lastAngle=angle
    for(const b of [...this.detailed,...this.distant,...this.bushes,...this.stones,this.trunk])b.mesh.count=0
    for(const p of this.terrain){
      const d=dist(p.pt,focus)
      p.mesh.material=low?this.basicSnow:this.fullSnow
      if(low){
        p.mesh.geometry=d<32?p.coarse:p.light
      }else if(d<34){
        if(!p.fine)p.fine=snowPatch(p.pt.x,p.pt.z,84)
        p.mesh.geometry=p.fine
      }else p.mesh.geometry=p.coarse
      p.mesh.visible=d<(low?80:145)
    }
    for(let i=0;i<this.stones.length;i++){
      this.stones[i].mesh.material=low?this.basicMat:this.fullMat
      this.stones[i].mesh.geometry=low?this.basicRock[i]:this.fullRock[i]
    }
    const fwd=cam.getWorldDirection(new T.Vector3())
    const cx=cam.position.x,cz=cam.position.z
    const behind=(x:number,z:number,d:number,r:number)=> (x-cx)*fwd.x+(z-cz)*fwd.z < d*.29-r
    const length=low?63:mid?109:131
    const detail=low?4.8:mid?19:31
    for(const p of this.forest.trees){
      const {x,z,h,type}=p
      const d=Math.hypot(x-cx,z-cz)
      if(d>length||behind(x,z,d,7))continue
      const y=ground(x,z)
      const dir=Math.atan2(cx-x,cz-z)
      if(d<detail){
        const h0=p.high
        this.detailed[type].add(x,y+h*h0,z,p.rot,h,h*(1-h0),.9)
        this.trunk.add(x,y-.22,z,p.rot,h,h+.2,1.06)
      }else{
        this.distant[type].add(x,y-.28,z,dir,h,h, .91+.16*Math.cos(p.rot))
      }
    }
    for(let i=0;i<this.forest.rocks.length;i++){
      const p=this.forest.rocks[i],d=dist(p,cam.position)
      if(d>(low?24:55)||behind(p.x,p.z,d,4))continue
      this.stones[i%3].add(p.x,ground(p.x,p.z)-.04,p.z,p.rot,p.r,p.h,1)
    }
    for(let i=0;i<4;i++)for(const p of this.plants[i]){
      const d=dist(p,cam.position)
      if(d>(low?16:mid?25:38)||behind(p.x,p.z,d,2))continue
      this.bushes[i].add(p.x,p.y,p.z,p.rot,p.width,p.h,1)
    }
    for(const b of [...this.detailed,...this.distant,...this.bushes,...this.stones,this.trunk])b.flush()
  }
}
