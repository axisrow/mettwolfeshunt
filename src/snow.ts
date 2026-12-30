import {morning} from './daylight.ts'
import * as T from 'three'
import {extraMap,maps} from './assets.ts'
import {SnowDepth,cellCode,printCode} from './prints.ts'
import {creek,ground,ice} from './terrain.ts'
import {smooth} from './math.ts'

export class IceView {
  map={value:maps.mountains}
  transform={value:new T.Matrix4()}
  strength={value:0}
  private target=new T.WebGLRenderTarget(640,360,{
    minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true
  })
  private camera=new T.PerspectiveCamera()
  private normal=new T.Vector3()
  private direction=new T.Vector3()
  private anchor=new T.Vector3()

  // Only the sky, low-poly animal skins and distant tree silhouettes
  // occupy layer one. Never draw the creek into its own reflection.
  draw(renderer:T.WebGLRenderer,scene:T.Scene,cam:T.PerspectiveCamera,focus:T.Vector3,sky:T.Mesh,high:boolean){
    const distance=ice(focus.x,focus.z)
    this.strength.value=high?.91*(1-smooth(5,14,distance)):0
    if(!this.strength.value)return
    const direction=cam.getWorldDirection(this.direction)
    const z=focus.z+direction.z*2.7,x=creek(z)
    const point=this.anchor.set(x,ground(x,z),z)
    const normal=this.normal.set(0,1,(ground(x,z-.32)-ground(x,z+.32))/.64).normalize()
    const eye=this.camera
    eye.layers.set(1)
    eye.position.copy(cam.position).sub(point).reflect(normal).add(point)
    eye.up.set(0,1,0).applyQuaternion(cam.quaternion).reflect(normal)
    eye.lookAt(direction.reflect(normal).add(eye.position))
    eye.projectionMatrix.copy(cam.projectionMatrix)
    eye.projectionMatrixInverse.copy(cam.projectionMatrixInverse)
    eye.updateMatrixWorld()
    this.transform.value.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse)
    const prev=renderer.getRenderTarget()
    const shadows=renderer.shadowMap.autoUpdate
    renderer.shadowMap.autoUpdate=false
    sky.position.copy(eye.position)
    try{
      renderer.setRenderTarget(this.target)
      renderer.render(scene,eye)
      this.map.value=this.target.texture
    }finally{
      renderer.setRenderTarget(prev)
      renderer.shadowMap.autoUpdate=shadows
      sky.position.copy(cam.position)
    }
  }
}

// The pool of blood under a kill is painted into the snow by its own shader,
// from the world position of each pixel, so it lies flush with the surface
// however the bank is shaped. at holds the centre, the inverse of its width
// and its turn; age is how far it has dried.
export const bloodField={at:{value:new T.Vector4(0,0,0,0)},age:{value:0}}

// Ice and snow share the valley mesh. The snow on a bank is porous, with
// a thin fringe of slush. In the clear centre the reflected sky gets
// brighter at grazing angles and roughness follows the trapped bubbles.
export function snowMaterial(shadow:T.Texture,depth:SnowDepth,mirror:IceView,cells=false){
  const detail=extraMap('ice-hd',maps.snow)
  const pool=extraMap('blood-hd',maps.blood)
  const mat=new T.MeshStandardMaterial({map:maps.snow,roughness:.92})
  mat.customProgramCacheKey=()=>cells?'packed-tracks':'bank-snow'
  mat.onBeforeCompile=s=>{
    s.uniforms.stampMap={value:shadow}
    s.uniforms.poolAt=bloodField.at
    s.uniforms.poolAge=bloodField.age
    s.uniforms.poolMap={value:maps.blood}
    s.uniforms.poolDetail=pool.tex
    s.uniforms.poolMix=pool.mix
    s.uniforms.printOrigin={value:depth.origin}
    s.uniforms.depthField={value:depth.texture}
    s.uniforms.crystal=detail.tex
    s.uniforms.iceDetail=detail.mix
    s.uniforms.reflection=mirror.map
    s.uniforms.iceView=mirror.transform
    s.uniforms.liveReflection=mirror.strength
    s.uniforms.hills={value:maps.mountains}
    const vary='varying float vBank; varying vec3 vTerrain;\n'
    s.vertexShader=vary+printCode+(cells?cellCode:'attribute float bank;\n')+s.vertexShader
      .replace('#include <beginnormal_vertex>',`
        #include <beginnormal_vertex>
        ${cells?`
          objectNormal.x=corner(nx);
          objectNormal.z=corner(nz);
          objectNormal.y=sqrt(max(.0,1.-dot(objectNormal.xz,objectNormal.xz)));
        `:''}
      `)
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        ${cells?`
          vBank=corner(bankDepth);
          transformed.xz+=origin;
          transformed.y=corner(elev);
          transformed.y+=heightAt(fieldUV(transformed.xz))*smoothstep(-.21,.17,vBank);
        `:'vBank=bank;'}
        vTerrain=transformed;
      `)
    s.fragmentShader=vary+printCode+`
      uniform sampler2D stampMap;
      uniform sampler2D crystal;
      uniform sampler2D reflection;
      uniform sampler2D hills;
      uniform vec4 poolAt;
      uniform float poolAge;
      uniform sampler2D poolMap;
      uniform sampler2D poolDetail;
      uniform float poolMix;
      uniform mat4 iceView;
      uniform float liveReflection;
      uniform float iceDetail;
      float hashSnow(vec2 coord){
        vec3 p=fract(vec3(coord.xyx)*vec3(.1031,.1030,.0973));
        p+=dot(p,p.yzx+33.33);
        return fract((p.x+p.y)*p.z);
      }
      // Narrow pressure fractures and short offshoots seen through the
      // clear upper sheet. Filter along the screen pixel's footprint.
      float fissure(vec2 p,float width){
        float band=floor(p.x*.232+.5);
        float phase=hashSnow(vec2(band,17.74))*19.;
        float t=p.y+phase;
        float bend=.162*abs(sin(t*1.73))+.093*abs(sin(t*2.7+.34))
                  +.024*abs(sin(t*9.31))+.009*abs(sin(t*25.71));
        float stem=p.x-band/.232-bend;
        float decay=smoothstep(.04,.77,.53+.48*sin(phase+p.y*1.128));
        float start=fract(t*.478)-.38;
        float twig=abs(stem+start*1.21-.045*abs(sin(t*11.)));
        float a=1.-smoothstep(.0,width+.013,abs(stem));
        float b=(1.-smoothstep(.0,width+.008,twig))*smoothstep(-.05,.05,start)*(1.-smoothstep(.1,.34,start));
        return (a+.6*b)*decay*.015/(width+.007);
      }
    `+s.fragmentShader
    .replace('#include <map_fragment>',`
      vec2 world=vTerrain.xz;
      float range=length(vViewPosition);
      float nearGrain=1.-smoothstep(3.,16.,range);
      float shelter=texture2D(stampMap,world/368.+.5).r;
      // Use uncorrelated scales and rotations. Snow grains are smaller
      // than wind ripples. Both disappear into the distant albedo.
      mat2 angle=mat2(.844,.536,-.536,.844);
      vec2 uv=angle*world*.133;
      float bankTexture=texture2D(map,uv).g;
      float drifts=texture2D(map,world.yx*vec2(.159,.41)).g;
      float grain=texture2D(map,angle*uv*4.68).g;
      float grit=texture2D(map,world*.972).g;
      float low=.58*bankTexture+.42*drifts;
      float sand=mix(1.,.798+.286*grain,nearGrain);
      float snow=clamp(.474+.548*low,.49,1.01)*sand;
      float border=vBank+.86*(bankTexture-.687)+.46*(grain-.71)+.148*(grit-.63);
      float slush=smoothstep(-.42,.09,border);
      float powder=smoothstep(-.14,.08,border);
      float glaze=1.-powder;
      float iceDirt=smoothstep(.72,.93,grain+.095*bankTexture);
      vec2 sheet=angle*world*.207;
      vec2 dx=dFdx(sheet),dy=dFdy(sheet);
      mat2 split=mat2(.247,.969,-.969,.247);
      float pixel=max(.0004,.41*length(fwidth(world)));
      vec3 surface=vec3(0.);
      float fracture=.0;
      if(glaze>.0){
        vec3 layer=textureGrad(crystal,sheet,dx,dy).rgb;
        vec3 cracks=textureGrad(crystal,split*sheet*.662-.71,split*dx*.662,split*dy*.662).rgb;
        vec3 buried=mix(vec3(.078,.158,.226),(.79*layer+.21*cracks)*2.31,iceDetail);
        surface=buried*vec3(.89,1.,1.11)+vec3(.052,.059,.071)*grain;
        surface+=vec3(.31,.445,.507)*smoothstep(.094,.272,layer.g)*iceDetail;
        fracture=fissure(angle*world,pixel)+.66*fissure(split*world+.795,pixel);
        fracture*=1.-smoothstep(8.,23.,range);
        surface+=fracture*vec3(.319,.418,.476);
        float frost=smoothstep(.2,.72,slush+.73*(grit-.65));
        surface=mix(surface,vec3(.488,.615,.732)*snow,.073+.69*frost+.125*iceDirt);
        // Wind-driven patches of opaque hoarfrost in the lee of each
        // bank help the ice read as a solid surface at grazing angles.
        float rime=smoothstep(.648,.861,.29*drifts+.42*bankTexture+.22*grit+.18*slush+.06*grain);
        float scratch=smoothstep(.071,.174,layer.g+.15*(cracks.g-.052))*iceDetail;
        surface+=vec3(.125,.138,.152)*scratch;
        surface=mix(surface,vec3(.79,.866,.924)*snow,rime*.81);
        iceDirt=clamp(iceDirt+.75*rime+.31*scratch,.0,1.);
      }
      vec2 field=fieldUV(world);
      float relief=heightAt(field);
      float cavity=smoothstep(.001,.033,-relief);
      float lip=smoothstep(.0008,.011,relief);
      diffuseColor.rgb=mix(surface,vec3(.995,1.,1.)*snow,powder);
      diffuseColor.rgb*=mix(vec3(.553,.706,.841),vec3(1.,.989,.968),shelter);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.417,.568,.69),cavity);
      diffuseColor.rgb+=lip*vec3(.092,.116,.13);
      diffuseColor.rgb+=glaze*vec3(.137,.155,.156)*smoothstep(.0005,.012,-relief);
      // Blood from the kill soaks into the snow under the prey. A pixel looks
      // at the pool from straight above, so nothing has to float above it.
      float stain=0.;
      float rough=roughness;
      // Where the pixel is in the world, taken from the position it is drawn at.
      vec3 drawn=cameraPosition+transpose(mat3(viewMatrix))*(-vViewPosition);
      vec2 toPool=(drawn.xz-poolAt.xy)*poolAt.z;
      float turn=poolAt.w,turned=cos(turn),aside=sin(turn);
      vec2 poolUV=mat2(turned,-aside,aside,turned)*toPool+.5;
      // Inside the square of the pool: both coordinates, not just one of them.
      if(poolAt.z>0. && max(abs(poolUV.x-.5),abs(poolUV.y-.5))<.5){
        vec2 fresh=poolUV*vec2(.5,1.);
        vec2 crust=fresh+vec2(.5,0.);
        vec4 blood=mix(mix(texture2D(poolMap,fresh),texture2D(poolDetail,fresh),poolMix),
          mix(texture2D(poolMap,crust),texture2D(poolDetail,crust),poolMix),poolAge);
        stain=blood.a;
        // Liquid on the shore stays wet. Soaked snow and a dried crust are dull.
        rough=mix(mix(.24,.78,1.-smoothstep(.1,.3,length(poolUV-.5))),.72,poolAge);
        diffuseColor.rgb=mix(diffuseColor.rgb,blood.rgb,stain);
      }
    `)
    .replace('#include <roughnessmap_fragment>',`
      float roughnessFactor=mix(mix(.345+.119*grain+.18*iceDirt+.13*slush,.794+.14*grit,powder),rough,stain);
    `)
    .replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      // Take filtered samples at a constant world distance. Screen
      // derivatives alone leave a visible 2x2 quad pattern in grazing light.
      vec2 di=vec2(.0038,0.);
      vec2 across=vec2(texture2D(map,uv+di).g-texture2D(map,uv-di).g,
        texture2D(map,uv+di.yx).g-texture2D(map,uv-di.yx).g)*angle;
      vec2 small=vec2(texture2D(map,world*.972+di).g-grit,
        texture2D(map,world*.972+di.yx).g-grit);
      vec2 wave=(across*.341+small*.256)*(.238+.762*nearGrain)*(1.-stain);
      normal=normalize(normal-mat3(viewMatrix)*vec3(wave.x,0.,wave.y)*mix(.37,1.,powder));
      if(abs(relief)>.0001){
        vec2 tx=vec2(printOrigin.w,0.);
        float ex=heightAt(field+tx)-heightAt(field-tx);
        float ez=heightAt(field+tx.yx)-heightAt(field-tx.yx);
        vec3 grad=mat3(viewMatrix)*vec3(ex,0.,ez);
        normal=normalize(normal-grad*mix(7.,33.,powder));
      }
    `)
    .replace('#include <opaque_fragment>',`
      vec3 N=inverseTransformDirection(normal,viewMatrix);
      vec3 V=normalize(cameraPosition-vTerrain);
      vec3 R=reflect(-V,N);
      float sunlight=smoothstep(.017,.13,reflectedLight.directDiffuse.r);
      outgoingLight-=totalSpecular*.59*powder;
      // Wet blood keeps the sheen that dry powder loses, until it dries.
      outgoingLight+=totalSpecular*.59*powder*stain*(1.-.55*poolAge);
      if(glaze>.001){
        float fresnel=.081+.72*pow(1.-clamp(dot(N,V),0.,1.),3.8);
        float a=atan(R.x,-R.z)/4.83322+.7359;
        vec2 skyUV=vec2(abs(fract(a)*2.-1.),.224+asin(clamp(R.y,-1.,1.))*1.1);
        vec3 sky=textureLod(hills,skyUV,3.54).rgb;
        sky=mix(vec3(.318,.484,.644)*(.54+.57*sky.b),sky,.66*(1.-smoothstep(-.98,.11,R.z)));
        vec4 mirrorCoord=iceView*vec4(vTerrain,1.);
        vec2 proj=mirrorCoord.xy/max(.01,mirrorCoord.w)*.5+.5+N.xz*.095;
        vec2 margin=abs(proj-.5);
        float live=(1.-smoothstep(.43,.5,max(margin.x,margin.y)))*liveReflection;
        vec3 environment=mix(sky,textureLod(reflection,proj,.85+iceDirt*1.68+slush*.7).rgb,live);
        float visible=glaze*max(.0,1.-.53*slush-.33*iceDirt-.89*fracture)*(.56+.44*shelter)*(1.-stain);
        outgoingLight-=glaze*totalSpecular*.71;
        outgoingLight=mix(outgoingLight,environment*vec3(.825,.923,1.),fresnel*visible);
      }
      float cell=hashSnow(floor(world*192.37));
      float flash=pow(max(0.,dot(R,normalize(${morning}))),12.);
      float flakes=smoothstep(.995,1.,cell)*(.074+.42*flash)*nearGrain*powder;
      outgoingLight+=vec3(1.,.948,.851)*flakes*sunlight*(1.-cavity);
      outgoingLight+=vec3(.015,.028,.049)*(.27+.73*sunlight)*powder*(1.-cavity);
      #include <opaque_fragment>
    `)
  }
  return mat
}
