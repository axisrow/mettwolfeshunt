import {Daylight,morning,sunDir} from './daylight.ts'
import {snowMaterial,IceView} from './snow.ts'
import {SnowDepth,SnowCells,snowDivisions,type Tile} from './prints.ts'
import {type Paw} from './hunt.ts'
import {graniteMaterial,outcrop} from './granite.ts'
import {Foliage} from './foliage.ts'
import {trunk,crown,shrub,farTree,snowSkirt,barkMaterial,deadfall,bare,understory} from './trees.ts'
import * as T from 'three'
import {maps} from './assets.ts'
import {type Point, clamp, smooth, dist} from './math.ts'
import {Forest, ground, ice, type Plant} from './terrain.ts'

const instanceTint=new T.Color()
const temp = new T.Object3D()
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
      float v=.224+asin(d.y)*1.10;
      float offset=fract(u+.25);
      vec3 sky=texture2D(panorama,vec2(abs(offset*2.-1.),clamp(v,.0,1.))).rgb;
      float back=smoothstep(-.21,.52,d.z);
      float east=1.-smoothstep(.0,.92,abs(atan(d.x,-d.z)));
      sky=mix(vec3(.51,.68,.827)*(.52+.55*sky.b), sky, min(1.,.52+east));
      float light=max(0.,dot(d,normalize(${morning})));
      float luminance=dot(sky,vec3(.246,.645,.109));
      sky=mix(vec3(luminance),sky,.67);
      sky+=vec3(.164,.087,.034)*pow(light,58.)+vec3(.421,.298,.205)*pow(light,1620.);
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

class Batch {
  mesh:T.InstancedMesh
  constructor(scene:T.Scene,g:T.BufferGeometry,m:T.Material,n:number){
    this.mesh=new T.InstancedMesh(g,m,n)
    this.mesh.count=0
    this.mesh.frustumCulled=false
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(this.mesh)
  }
  add(x:number,y:number,z:number,rot:number,w:number,h:number,light:number,slope=0){
    const mesh=this.mesh
    if(mesh.count>=mesh.instanceMatrix.count)return
    temp.position.set(x,y,z)
    temp.scale.set(w,h,w)
    temp.rotation.set(0,rot,slope,"YXZ")
    temp.updateMatrix()
    mesh.setMatrixAt(mesh.count,temp.matrix)
    mesh.setColorAt(mesh.count,instanceTint.setRGB(light*.94,light,light*1.065))
    mesh.count++
  }
  flush(){
    this.mesh.visible=this.mesh.count>0
    if(!this.mesh.visible)return
    for(const attr of [this.mesh.instanceMatrix,this.mesh.instanceColor]){
      if(!attr)continue
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,this.mesh.count*attr.itemSize)
      attr.needsUpdate=true
    }
  }
}

const plantRange=38
// The same window serves all quality levels, including a change on pause.
// Retain the source order for overlapping cutouts and the shadow passes.
export class PlantWindow {
  private x=Infinity
  private z=Infinity
  private source?:Plant[][]
  private groups:Plant[][]=[]
  around(plants:Plant[][],eye:Point){
    const pad=8
    if(plants===this.source&&Math.abs(eye.x-this.x)<=pad&&Math.abs(eye.z-this.z)<=pad)
      return this.groups
    this.source=plants
    this.x=eye.x
    this.z=eye.z
    this.groups=plants.map(set=>set.filter(p=>
      Math.abs(p.x-this.x)<=plantRange+pad&&Math.abs(p.z-this.z)<=plantRange+pad))
    return this.groups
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
    const len=p.h*5.7,w=p.h*.42
    shadow(p.x,p.z,p.h*.23,.76)
    ctx.save()
    ctx.translate(p.x,p.z)
    ctx.rotate(.023)
    ctx.scale(1,-1)
    ctx.globalAlpha=.39
    ctx.drawImage(source,p.type*source.width/3,0,source.width/3,source.height,-w/2,-len,w,len)
    ctx.restore()
  }
  for(const set of forest.plants)for(const p of set){
    if(p.h>.23)shadow(p.x,p.z,.154+.49*p.width,.38)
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
export function snowPatch(x:number,z:number,count:number){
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
  tracks:SnowCells
  mirror=new IceView()
  wind=new Foliage()
  subject=this.wind.subject
  prey=this.wind.prey
  daylight:Daylight
  forest:Forest
  private plants=new PlantWindow()
  private treeHeights:Float64Array
  private rockHeights:Float64Array
  detailed:Batch[]=[]
  bushes:Batch[]=[]
  distant:Batch[]=[]
  transition:Batch[]=[]
  reflected:Batch[]=[]
  shadeTrees:Batch[]=[]
  shadeBoughs:Batch[]=[]
  stones:Batch[]=[]
  farStones:Batch[]=[]
  trunks:Batch[]=[]
  skirt:Batch
  thicket:Batch[]=[]
  dead:Batch[]=[]
  snag:Batch
  broken:Batch
  stumpSnow:Batch
  sapling:Batch
  young:Batch
  gravel:Batch
  batches:Batch[]
  fullRock:T.BufferGeometry[]=[]
  basicRock:T.BufferGeometry[]=[]
  fullMat:T.Material
  fullSnow:T.Material
  basicMat=graniteMaterial(true)
  basicSnow:T.Material
  settings:Quality
  last=new T.Vector3(0,0,900)
  lastAngle=20
  terrain:Tile[]=[]
  constructor(scene:T.Scene,forest:Forest,quality:Quality) {
    this.settings=quality
    this.forest=forest
    this.treeHeights=Float64Array.from(forest.trees,p=>ground(p.x,p.z))
    this.rockHeights=Float64Array.from(forest.rocks,p=>ground(p.x,p.z))
    this.sky.layers.enable(1)
    scene.background=new T.Color(0xc3d1db)
    this.daylight=new Daylight(scene)
    scene.add(this.sky)
    scene.fog=new T.FogExp2(0xadc2d4,.0119)
    maps.snow.wrapS=maps.snow.wrapT=maps.bark.wrapS=maps.bark.wrapT=T.RepeatWrapping
    const shade=canopy(forest)
    const depth=new SnowDepth()
    const snow=this.fullSnow=snowMaterial(shade,depth,this.mirror)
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
    this.tracks=new SnowCells(this.terrain,snowMaterial(shade,depth,this.mirror,true),depth)
    scene.add(this.tracks.mesh)
    const bark=barkMaterial()
    const spruce=this.wind.layer(maps.spruce,.12,shade,'far')
    const transition=this.wind.layer(maps.spruce,.12,shade,'transition')
    const branch=this.wind.layer(maps.branch,.28,shade,'crown')
    const brush=this.wind.layer(maps.brush,.15,shade,'grass')
    const sapling=this.wind.layer(maps.brush,.21,shade,'spruce')
    const twigs=this.wind.layer(maps.branch,.31,shade,'near')
    const stems=this.wind.brush()
    const bank=new T.MeshStandardMaterial({map:maps.snow,roughness:.92,vertexColors:true})
    const skirt=snowSkirt()
    this.skirt=new Batch(scene,skirt,bank,300)
    this.broken=new Batch(scene,trunk(true),bark,94)
    this.stumpSnow=new Batch(scene,skirt,bank,94)
    for(let i=0;i<3;i++)this.dead.push(new Batch(scene,deadfall(i),bark,65))
    this.snag=new Batch(scene,bare(),bark,90)
    for(let i=0;i<3;i++)this.thicket.push(new Batch(scene,understory(i),stems,550))
    this.sapling=new Batch(scene,crown(2,true),twigs,72)
    this.young=new Batch(scene,trunk(false,true),bark,72)
    const rock=this.fullMat=graniteMaterial()
    for(let i=0;i<3;i++){
      this.trunks.push(new Batch(scene,trunk(false,false,i),bark,170))
      this.detailed.push(new Batch(scene,crown(i),branch,140))
      this.distant.push(new Batch(scene,farTree(i),spruce,700))
      const crossing=new Batch(scene,this.distant[i].mesh.geometry,transition,96)
      crossing.mesh.renderOrder=-2
      this.transition.push(crossing)
      const reflection=new Batch(scene,farTree(i),new T.MeshBasicMaterial({
        map:maps.spruce,vertexColors:true,side:T.DoubleSide,alphaTest:.41
      }),320)
      reflection.mesh.layers.set(1)
      this.reflected.push(reflection)
      // Layer two is used only while casting sun shadows. Near branches
      // retain their full cutouts. Distant trees use a light-facing crown.
      const shade=new Batch(scene,farTree(i),new T.MeshBasicMaterial({
        map:maps.spruce,side:T.DoubleSide,alphaTest:.49
      }),500)
      const close=new Batch(scene,this.detailed[i].mesh.geometry,branch,80)
      for(const b of [shade,close]){
        b.mesh.layers.set(2)
        b.mesh.castShadow=true
      }
      this.shadeTrees.push(shade)
      this.shadeBoughs.push(close)
    }
    for(let i=0;i<6;i++){
      this.basicRock.push(outcrop(i,true))
      this.fullRock.push(outcrop(i))
      this.stones.push(new Batch(scene,this.fullRock[i],rock,220))
      this.farStones.push(new Batch(scene,this.basicRock[i],rock,220))
    }
    this.gravel=new Batch(scene,this.basicRock[4],rock,362)
    for(let i=0;i<4;i++){
      this.bushes.push(new Batch(scene,shrub(i),i===2?sapling:brush,760))
    }
    this.batches=[...this.detailed,...this.distant,...this.transition,...this.reflected,...this.shadeTrees,...this.shadeBoughs,...this.bushes,...this.stones,...this.thicket,
      ...this.trunks,this.skirt,this.snag,...this.dead,...this.farStones,this.broken,this.stumpSnow,this.sapling,this.young,this.gravel]
    for(const b of [...this.trunks,this.skirt,this.snag,...this.dead,this.broken,this.stumpSnow,this.young,this.gravel,...this.stones,...this.farStones,...this.thicket]){
      b.mesh.receiveShadow=true
    }
    for(const b of [...this.trunks,this.broken,...this.dead,this.stumpSnow,this.young,this.gravel,this.sapling,
      ...this.thicket,...this.bushes,...this.stones,...this.farStones])b.mesh.castShadow=true
    for(const b of [...this.detailed,...this.bushes,this.sapling])b.mesh.receiveShadow=true
  }
  update(cam:T.PerspectiveCamera,focus:T.Vector3,angle:number,time:number,trail:Paw[]){
    const low=this.settings==='low',mid=this.settings==='medium'
    this.wind.clock.value=time
    this.subject.set(focus.x,focus.y+.56,focus.z)
    this.sky.position.copy(cam.position)
    if(this.last.distanceToSquared(cam.position)<.29 && Math.abs(angle-this.lastAngle)<.074){
      this.tracks.update(trail,focus,this.settings)
      return
    }
    this.last.copy(cam.position)
    this.lastAngle=angle
    for(const b of this.batches)b.mesh.count=0
    for(const p of this.terrain){
      const d=dist(p.pt,focus)
      p.mesh.material=low?this.basicSnow:this.fullSnow
      if(low){
        p.mesh.geometry=d<32?p.coarse:p.light
      }else if(d<34){
        if(!p.fine)p.fine=snowPatch(p.pt.x,p.pt.z,snowDivisions)
        p.mesh.geometry=p.fine
      }else p.mesh.geometry=p.coarse
      p.mesh.visible=d<(low?80:145)
    }
    this.tracks.update(trail,focus,this.settings)
    for(let i=0;i<this.stones.length;i++){
      this.stones[i].mesh.material=low?this.basicMat:this.fullMat
      this.stones[i].mesh.geometry=low?this.basicRock[i]:this.fullRock[i]
    }
    const fwd=cam.getWorldDirection(new T.Vector3())
    const cx=cam.position.x,cz=cam.position.z
    // Account for vertical pitch and the half-metre interval between
    // scene updates. Thin grass has a tighter margin than wide crowns.
    const depth=Math.hypot(fwd.x,fwd.z)
    const halfAngle=Math.atan(Math.tan(cam.fov*Math.PI/360)*cam.aspect/Math.max(.4,depth))
    const margin=Math.cos(halfAngle+.205)*depth
    const behind=(x:number,z:number,d:number,r:number)=> (x-cx)*fwd.x+(z-cz)*fwd.z < d*margin-r
    const length=low?63:mid?109:131
    const detail=this.wind.detail.value=low?9:mid?21:34
    const radius=low?13:mid?19:29
    for(let i=0;i<this.forest.trees.length;i++){
      const p=this.forest.trees[i]
      const {x,z,h,type}=p
      if(Math.abs(x-cx)>length||Math.abs(z-cz)>length)continue
      const d=Math.hypot(x-cx,z-cz)
      if(d>length)continue
      const shadow=!low&&d<(mid?43:67)&&Math.abs(cx-x)<(mid?22:36)&&z<cz+(mid?22:37)
      const visible=!behind(x,z,d,2.1+h*.24)
      if(!visible&&!shadow)continue
      const y=this.treeHeights[i]
      const dir=Math.atan2(cx-x,cz-z)
      const bare=p.rot>5.85&&h>6
      if(shadow&&!bare){
        const h0=p.high
        if(d<(mid?9:17.2)){
          this.shadeBoughs[type].add(x,y+h*h0,z,p.rot,h,h*(1-h0),1)
        }else this.shadeTrees[type].add(x,y-.15,z,-sunDir.x,h,h,1)
      }
      if(!visible)continue
      const light=.94+.15*Math.cos(p.rot*3)
      if(!low&&!mid&&!bare&&d<74)this.reflected[type].add(x,y-.19,z,dir,h,h,light*.74)
      if(d<detail+5||bare&&d<60){
        const h0=p.high
        if(bare)this.snag.add(x,y,z,p.rot,h,h,1)
        else this.detailed[type].add(x,y+h*h0,z,p.rot,h,h*(1-h0),light)
        this.trunks[type].add(x,y-.22,z,p.rot,h,h+.2,1.14)
      }
      if(!bare&&d>detail-5){
        const batch=d<detail+3?this.transition:this.distant
        batch[type].add(x,y-.19,z,dir,h,h,light)
      }
      if(d>radius)continue
      const reach=.34+h*.056
      this.skirt.add(x,y,z,p.rot,reach,.56+h*.068,1)
      if(low)continue
      const a=p.rot
      if((a>4.09||type===1&&a<2.1)&&d<radius-1){
        const rx=1.42*Math.cos(a),rz=-1.42*Math.sin(a)
        const xx=x+rx,zz=z+rz
        // Short pieces of fallen wood are low enough to step across.
        if(ice(xx,zz)>.25){
          const roll=Math.atan2(ground(xx+rx*.5,zz+rz*.5)-ground(xx-rx*.5,zz-rz*.5),1.42)
          const variation=.87+.26*Math.sin(a*14.7)
          this.dead[type].add(xx,ground(xx,zz)-.072,zz,a,(.82+h*.052)*variation,
            (1.07+h*.052)*variation,1.15,roll)
        }
      }
      for(let j=0;j<3;j++){
        const aa=a*3.1+2.18*j, r=reach*(.62+Math.sin(aa)*.12+.29*j)
        const xx=x+r*Math.sin(aa),zz=z+r*Math.cos(aa)
        if(ice(xx,zz)<.15)continue
        const height=.18+.115*Math.sin(aa*7)+.095*j
        this.thicket[0].add(xx,ground(xx,zz)-.043,zz,aa,height*1.35,height,.9)
      }
    }
    for(let i=0;i<this.forest.rocks.length;i++){
      const p=this.forest.rocks[i],reach=low?24:58
      if(Math.abs(p.x-cx)>reach||Math.abs(p.z-cz)>reach)continue
      const d=dist(p,cam.position)
      if(d>reach||behind(p.x,p.z,d,4))continue
      const {x,z,h,r,rot}=p
      const y=this.rockHeights[i]
      const stump=r<.59&&h>r*.94&&i%4===0
      if(!stump){
        const detailed=low||d<Math.max(14,32*r)*(mid?.67:1)
        const batch=detailed?this.stones:this.farStones
        batch[i%6].add(x,y-.025,z,rot,r,h+.025,.98+.11*Math.cos(rot))
      }
      else{
        this.broken.add(x,y-.06,z,rot,r,h+.068,1)
        this.stumpSnow.add(x,y+.794*h,z,rot,r*.86,h*1.54,1)
      }
      if(low||d>radius)continue
      this.skirt.add(x,y-.016,z,rot,r*1.69,.75+r*.55,1)
      if(r<.38||stump)continue
      const n=2+Math.floor(r*3.6)
      for(let j=0;j<n;j++){
        const a=p.rot*4+j*.79,off=r*(1.+.39*Math.sin(7.23*a))+.127
        const xx=x+off*Math.cos(a),zz=z+off*Math.sin(a)
        const size=.056+.16*(.53+.47*Math.cos(14*a))
        this.gravel.add(xx,ground(xx,zz)-.035,zz,a,size,size*.71,.92)
        if(j===0||j===2)this.thicket[0].add(xx,ground(xx,zz)-.03,zz,a,.31,.32+size*.7,1.22)
      }
    }
    const groups=this.plants.around(this.forest.plants,cam.position)
    for(let i=0;i<4;i++)for(const p of groups[i]){
      const d=dist(p,cam.position)
      if(d>(low?16:mid?25:plantRange)||behind(p.x,p.z,d,2))continue
      const {x,z,h,rot,width}=p,y=ground(x,z)
      const shade=.97+.22*Math.sin(rot*5)
      if(i===2){
        if(!low&&d<(mid?12:21)){
          this.sapling.add(x,y+.116,z,rot,width*1.89,h-.087,shade)
          this.young.add(x,y-.03,z,rot,width*1.07,h,shade)
        }else this.bushes[i].add(x,y-.057,z,rot,width,h,shade)
      }else if(!low&&d<radius&&(i===0?rot<3.19:rot<5.14)){
        const k=i===0||rot<1.46?0:i===1?1:2
        this.thicket[k].add(x,y-.03,z,rot,width,h*(i===0?1:.91),shade)
        if(k>0)for(let j=0;j<2;j++){
          const a=rot+j*2.237
          const xx=x+width*.62*Math.cos(a),zz=z+width*.62*Math.sin(a)
          this.thicket[0].add(xx,ground(xx,zz)-.038,zz,a,h*.62,h*(.42+.22*j),shade)
        }
      }else{
        const s=(.82+.19*Math.cos(rot*5))*(i===0?1.07:.86)
        this.bushes[i].add(x,y-.047,z,rot,width*s,h*s,shade)
      }
    }
    for(const b of this.batches)b.flush()
  }
}
