import {morning} from './daylight.ts'
import * as T from 'three'
import {extraMap,maps} from './assets.ts'
import {type Species} from './fauna.ts'
import {smooth} from './math.ts'
import {orbitFrame,bloodCode,bloodUniforms} from './faces.ts'

// Each bind-space fibre chart is aligned with the growth direction. The
// photographed flank contributes pigment, not stretched hairs on the back.
// A second chart follows individual limbs and the underside of the brush.
export function groom(geo:T.BufferGeometry,kind:Species){
  const pos=geo.attributes.position,norm=geo.attributes.normal,joints=geo.attributes.skinIndex
  const fur=new Float32Array(pos.count*4)
  const scale={wolf:1,hare:.41,fox:.62,roe:.88,boar:1.04,opossum:.42}[kind]
  for(let i=0;i<pos.count;i++){
    const bone=joints.getX(i)
    const tail=bone>=8&&bone<11,ear=bone===6||bone===7
    const x=pos.getX(i)/scale,y=pos.getY(i)/scale,z=pos.getZ(i)/scale
    const n=Math.abs(norm.getX(i))
    const leg=bone>=11
    // Naked skin of an opossum: the tail past its furred root, the pinnae
    // and the hands and feet take pigment straight from the coat.
    const skin=kind==='opossum'&&(tail||ear||leg&&pos.getY(i)<.031)
    const neck=smooth(-.62,-.3,z)
    const legWrap=leg?smooth(.66,.38,y):0
    const back=skin?0:tail?1:Math.max(smooth(.83,.25,n),smooth(.64,.83,y)*.53)
    // Keep facial markings around eyes, nostrils, lips and ear tips intact.
    const facial=bone===4||bone===5||ear
    const mask=skin?0:facial?Math.max(.045,smooth(.83,.23,n)*.92):back*(.55+.45*neck)
    // Tangential chart deformation breaks any axial symmetry or repetition.
    const u=x+.013*Math.sin(18*z+4*y)+.0032*Math.sin(x*63+z*48-y*14)
    const haunch=smooth(.14,.46,z)*smooth(.81,.55,y)
    let v=-z*.84+y*(.25+.46*haunch)
    if(tail)v=y-.48*z
    else v+=(y-v)*legWrap
    const size=(ear||leg?4.65:tail?3.12:2.62)
    const lateral=leg?Math.abs(z)*.54:tail?Math.abs(y)*.12:.45*y-.35*z
    const offset=(1-back)*Math.sign(x)*lateral
    fur.set([(u+offset*.22)*size+.44,v*size+.054*Math.sin(x*18+v*6),mask,tail?1:leg?-1:facial?0:.35],4*i)
  }
  geo.setAttribute('coatUV',new T.BufferAttribute(fur,4))
}

export type CoatMotion={value:T.Vector4}
export function pelage(kind:Species,map:T.Texture,move:CoatMotion,tufts=false,gore:CoatMotion){
  const fibre=extraMap('fibre-hd',map)
  const name=kind==='wolf'?'mask':'faces'
  const mask=extraMap(name+'-hd',maps[name])
  const blood=extraMap('blood-hd',maps.blood)
  const orbit=orbitFrame(kind)
  const white=kind==='hare'
  const material=new T.MeshStandardMaterial({map,roughness:.89,metalness:0,
    color:white?0xffffff:kind==='wolf'?0xfffdfb:0xf2f1f0,vertexColors:tufts})
  if(tufts){
    material.side=T.DoubleSide
    material.alphaToCoverage=true
    material.shadowSide=T.FrontSide
  }
  material.customProgramCacheKey=()=> 'pelage-r2-'+kind+(tufts?'-tips':'-base')
  material.onBeforeCompile=s=>{
    s.uniforms.hairMap=fibre.tex
    s.uniforms.detailMix=fibre.mix
    s.uniforms.headMap=mask.tex
    s.uniforms.baseHead={value:maps[name]}
    s.uniforms.headMix=mask.mix
    s.uniforms.blood={value:maps.blood}
    s.uniforms.bloodDetail=blood.tex
    s.uniforms.bloodMix=blood.mix
    s.uniforms.gore=gore
    s.uniforms.eyeCenter={value:orbit.v}
    s.uniforms.eyeBasis={value:orbit.basis}
    s.uniforms.animation=move
    const vary=`
      centroid varying vec4 coat;
      centroid varying vec3 restPoint;
      centroid varying vec3 card;
      centroid varying vec4 faceChart;
    `
    s.vertexShader=vary+`
      attribute vec4 coatUV;
      attribute vec4 faceUV;
      uniform vec4 animation;
      ${tufts?'attribute vec3 filament;':''}
    `+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      coat=coatUV;
      faceChart=faceUV;
      restPoint=position;
      card=${tufts?'filament':'vec3(0.)'};
      // Radial expansion of the rib cage and an independent ripple at
      // tuft tips. Roots, skin, undercoat and bones remain in registration.
      float rib=(1.-smoothstep(.085,.295,abs(position.z+.178)))*smoothstep(.39,.55,position.y);
      transformed.x+=.006*animation.y*rib*clamp(position.x*8.,-1.,1.);
      transformed.y+=.0023*animation.y*rib;
      ${tufts?`
      float gust=sin(position.z*14.+position.y*4.+animation.x*4.);
      float part=card.y*card.y;
      transformed.x+=part*(animation.z*.005+gust*.002)*(.55+abs(coat.w));
      transformed.z+=part*.003*animation.w*gust;
      `:''}
    `)
    s.fragmentShader=vary+bloodUniforms+bloodCode(kind)+`
      uniform sampler2D hairMap;
      uniform float detailMix;
      uniform sampler2D baseHead;
      uniform sampler2D headMap;
      uniform float headMix;
      uniform vec4 eyeCenter;
      uniform vec4 eyeBasis;
    `+s.fragmentShader
      .replace('#include <map_fragment>',`
        // A sub-pixel triangle can cover one MSAA sample without covering
        // the pixel centre. Extrapolating the root-to-tip gradient there
        // can produce negative radiance. Keep the samples on the strand.
        float hairTip=clamp(card.y,.0,1.);
        // All three vertices sample the same root. An implicit anisotropic
        // lookup on a zero-area UV triangle is undefined on some drivers.
        float strandLod=clamp(log2(max(.01,length(vViewPosition))*.66),.75,5.);
        vec3 pigment=${tufts?'textureLod(map,vMapUv,strandLod)':'texture2D(map,vMapUv)'}.rgb;
        float wrap=clamp(coat.z,0.,1.);
        vec3 average=textureLod(map,vMapUv,4.35).rgb;
        vec2 st=coat.xy;
        // Two uncorrelated samples suppress the seam of the tile. The
        // close fibres are mip-filtered as the camera moves away.
        float edge=max(abs(fract(st.x)-.5),abs(fract(st.y)-.5));
        vec3 fuzz=mix(${tufts?'textureLod(hairMap,st,strandLod)':'texture2D(hairMap,st)'}.rgb,
          ${tufts?'textureLod(hairMap,st+vec2(.361,.32),strandLod)':'texture2D(hairMap,st+vec2(.361,.32))'}.rgb,
          smoothstep(.35,.50,edge));
        float hair=dot(fuzz,vec3(.29,.57,.14));
        float strand=mix(1.,clamp(.36+hair*4.25,.42,2.95),detailMix);
        float relief=mix(1.,strand,${white?'.20':kind==='roe'?'.44':'.87'}*(.14+.86*wrap));
        vec3 coatColour=mix(pigment,average,wrap*.94);
        ${kind==='wolf'?`
          // A dark ridge with pale silver feathering along the guard hairs.
          float spine=(1.-smoothstep(.018,.125,abs(restPoint.x)))*smoothstep(.67,.805,restPoint.y)*smoothstep(-.64,-.33,restPoint.z);
          float brush=smoothstep(.64,.99,coat.w);
          float tip=1.-smoothstep(.21,.43,restPoint.y);
          vec3 heather=mix(vec3(.199,.148,.108),vec3(.084,.071,.063),spine);
          coatColour=mix(coatColour,heather,wrap*smoothstep(.57,.82,restPoint.y)*.71);
          vec3 guard=mix(vec3(.35,.25,.16),vec3(.12,.093,.076),1.-smoothstep(.006,.078,abs(restPoint.x)));
          coatColour=mix(coatColour,guard*(1.-tip*.84),brush*.70);
          coatColour+=detailMix*wrap*max(0.,strand-1.09)*vec3(.064,.062,.059);
          float brow=smoothstep(.75,.828,restPoint.y)*(1.-smoothstep(-.653,-.588,restPoint.z));
          coatColour=mix(coatColour,vec3(.13,.105,.087),brow*wrap*.64);
          float toes=1.-smoothstep(.003,.023,restPoint.y);
          coatColour*=1.-toes*.43;
        `:''}
        ${white?`
          float back=smoothstep(.07,.24,restPoint.y);
          coatColour*=mix(vec3(.78,.765,.73),vec3(1.05,1.015,.995),back);
          coatColour*=1.-.28*smoothstep(.058,.096,abs(restPoint.x))*wrap;
        `:''}
        float blend=clamp(faceChart.z,0.,1.);
        // The rest of the pelt deliberately has constant (0,0) face
        // coordinates. Implicit anisotropic sampling with zero area can
        // corrupt an HDR pixel even when multiplied by a zero weight.
        ${tufts?'float faceLod=strandLod;':`
        vec2 frequency=fwidth(faceChart.xy)*vec2(textureSize(headMap,0));
        float faceLod=clamp(log2(max(.01,max(frequency.x,frequency.y)))-.47,0.,6.);`}
        if(blend>.0001){
          vec3 facial=textureLod(headMap,faceChart.xy,faceLod).rgb;
          if(headMix<1.)facial=mix(textureLod(baseHead,faceChart.xy,max(0.,faceLod-${kind==='wolf'?'2.3':'1.56'})).rgb,facial,headMix);
          coatColour=mix(coatColour,facial,blend);
          relief=mix(relief,1.,blend);
        }
        // Suppress both painted irises beneath the animated corneas.
        vec3 q=vec3(abs(restPoint.x),restPoint.yz)-eyeCenter.xyz;
        vec2 offset=vec2(dot(q.xz,eyeBasis.xy),q.y);
        offset.y-=eyeCenter.w*offset.x;
        float socket=1.-smoothstep(.97,1.39,length(offset/(eyeBasis.zw*vec2(1.09,1.23))));
        float layer=clamp(faceChart.w,.0,1.)*socket;
        coatColour=mix(coatColour,vec3(.009,.0055,.004),layer);
        ${kind==='wolf'?`
          // Thin dark edge where the upper lip meets the jaw. Fade it
          // into the whisker follicles before the corner of the mouth.
          float jaw=clamp((restPoint.z+.82)/.116,0.,1.);
          float arc=.729-.0056*sin(jaw*3.47)+.009*jaw*jaw;
          float mouth=(1.-smoothstep(.0012,.004,abs(restPoint.y-arc)))
              *smoothstep(-.829,-.799,restPoint.z)*(1.-smoothstep(-.726,-.692,restPoint.z));
          coatColour*=1.-.72*mouth;
        `:''}
        // Blood soaks the undercoat and lays the strands flat.
        vec4 bloodTex; float stain;
        bloodAt(bloodTex,stain);
        coatColour=mix(coatColour,bloodTex.rgb,stain*.94);
        relief=mix(relief,1.,stain);
        diffuseColor.rgb=clamp(diffuseColor.rgb,.21,1.)*coatColour*relief;
        ${tufts?`
          float vane=1.-hairTip;
          float stripe=sin(clamp(card.x,-1.,1.)*13.+hairTip*3.+card.z*5.);
          float cover=smoothstep(.0,.11,vane)*(.78+.22*stripe);
          diffuseColor.a*=cover;
          float pale=${kind==='wolf'?'smoothstep(.22,.6,coatColour.g)':'0.'};
          diffuseColor.rgb*=mix(.92,1.53-.48*pale,hairTip)*(.96+.15*stripe);
        `:''}
      `)
      .replace('#include <roughnessmap_fragment>',`
        // Wet blood glosses the fur until it dries.
        float roughnessFactor=roughness*(1.-.47*stain*(1.-.4*gore.y));`)
      .replace('#include <normal_fragment_begin>',`
        #include <normal_fragment_begin>
        ${tufts?'normal*=faceDirection;':''}
        // Uncorrelated strand highlights follow the fur without adding
        // noise to the stationary face or to the distant silhouette.
        float sheen=clamp((hair-.173)*detailMix,-.26,.26);
        vec3 slope=vec3(sheen*.56,sheen*.07,-sheen*.3);
        normal=normalize(normal+slope*wrap);
      `)
      .replace('#include <opaque_fragment>',`
        vec3 viewDir=isOrthographic?vec3(0.,0.,1.):normalize(vViewPosition);
        vec3 toSun=normalize((viewMatrix*vec4(${morning},0.)).xyz);
        float grazing=pow(1.-clamp(abs(dot(normal,viewDir)),0.,1.),2.55);
        float scatter=smoothstep(-.6,.72,dot(-viewDir,toSun));
        float strike=1.;
        #if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
          strike=getSunShadow(sunShadowMap[0],sunLightShadows[0],0);
        #endif
        float faceLight=smoothstep(-.48,.44,dot(normal,toSun));
        vec3 warmth=mix(vec3(.6,.81,1.),vec3(1.,.75,.46),scatter);
        float depthFade=1.-smoothstep(8.,22.,length(vViewPosition));
        outgoingLight+=warmth*grazing*(.018+.21*scatter*faceLight*strike)*depthFade
          *${tufts?'(.59+hairTip*.87)':'1.'}*mix(.72,1.18,clamp(strand*.49,0.,1.));
        ${tufts?`
          // A single invalid half-float would spread to neighbouring
          // samples during the antialiasing resolve. Keep the undercoat
          // visible underneath an invalid or degenerate hair.
          if(any(isnan(outgoingLight))||any(isinf(outgoingLight)))discard;
          gl_FragColor=vec4(clamp(outgoingLight,.005,3.8),diffuseColor.a);
        `:'#include <opaque_fragment>'}
      `)
  }
  return material
}
