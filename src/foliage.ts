import {morning} from './daylight.ts'
import * as T from 'three'

export class Foliage {
  clock={value:0}
  detail={value:31}
  subject=new T.Vector3()
  prey=new T.Vector4(0,0,0,0)

  // Keep solid sapling trunks and stems. Short flexible plants lean away
  // from the wolf, and brush crossed by the sightline settles into the snow.
  uniforms(){
    return {
      treeRange:this.detail, windTime:this.clock,
      subject:{value:this.subject},prey:{value:this.prey}
    }
  }
  brush(){
    const m=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
    m.onBeforeCompile=s=>{
      Object.assign(s.uniforms,this.uniforms())
      s.vertexShader=plantWind+s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        transformed=flex(transformed);
      `)
    }
    return m
  }

  layer(map:T.Texture,cutout:number,shadow:T.Texture,role:'crown'|'near'|'far'|'transition'|'grass'|'spruce'){
    const distant=role==='far'||role==='transition'
    const params={map,vertexColors:true,side:T.DoubleSide,alphaTest:cutout,alphaToCoverage:true}
    const m=distant?new T.MeshBasicMaterial(params):new T.MeshLambertMaterial(params)
    if(role==='transition'){
      // Only a narrow annulus is blended. A uniform half-transparent
      // silhouette fed to MSAA coverage produces a repeating grid.
      m.transparent=true
      m.depthWrite=false
      m.alphaToCoverage=false
      m.forceSinglePass=true
    }
    m.customProgramCacheKey=()=>'winter-'+role
    m.onBeforeCompile=s=>{
      Object.assign(s.uniforms,this.uniforms(),{treeShade:{value:shadow}})
      const decl='centroid varying float vRange; centroid varying vec3 vWorld; centroid varying vec3 vRel; centroid varying float vFade;\n'
      s.vertexShader=decl+plantWind+(role==='crown'?branchFlex:'')+s.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vec3 root=instanceMatrix[3].xyz;
        vec2 plane=root.xz-cameraPosition.xz;
        float range=length(plane);
        float gust=sin(.91*windTime+root.x*.27+root.z*.22+position.y*1.6)+.42*sin(1.86*windTime+root.z*.74);
        vFade=1.;
        ${role==='grass'?'transformed=flex(transformed);':''}
        ${role==='spruce'? 'transformed.x+=.018*gust*position.y*position.y;':''}
        ${distant?`
          ${role==='transition'?'vFade=smoothstep(treeRange-4.,treeRange+2.,range);':''}
          // Keep the lower trunk below the branches. Give a stable width
          // to the trees while their three-dimensional crown takes over.
          transformed.y+=.007*gust*position.y;
        `:''}
        ${role==='crown'||role==='near'?`
          float tip=smoothstep(.018,.19,length(position.xz));
          float lateral=.0019*gust*(tip+.61*position.y*position.y);
          transformed.x+=lateral;
          transformed.z+=.39*lateral;
          transformed.y+=.003*tip*sin(windTime*1.57+root.x*.45+position.y*18.+position.z*7.);
          ${role==='crown'?`
            // Withdraw whole boughs behind the incoming distant crown,
            // retaining their sharp tips instead of screening the needles.
            if(range>treeRange-2.){
              float phase=fract(dot(bough.xzw,vec3(59.3,61.7,23.1)));
              float blend=smoothstep(treeRange-2.+phase*2.,treeRange+2.+phase*2.,range);
              vec3 joint=vec3(-.011*bough.w*bough.w,bough.w,0.);
              if(bough.w<=0.)joint=vec3(-.011,.928,0.);
              transformed=mix(transformed,joint,blend);
            }
            if(range<7. && bough.w>0.)transformed=partBranch(transformed,root);
          `:''}
        `:''}
      `).replace('#include <project_vertex>',`
        #include <project_vertex>
        vRange=length(mvPosition.xyz);
        vWorld=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
        vRel=position;
      `)
      s.fragmentShader=decl+'uniform sampler2D treeShade; uniform vec3 subject; uniform vec4 prey;\n'+s.fragmentShader
        .replace('#include <color_fragment>',`
          #include <color_fragment>
          // A needle viewed edge-on may cover an MSAA subsample but not
          // the centre. Bound interpolated tint before lighting.
          diffuseColor.rgb=clamp(diffuseColor.rgb,vec3(0.),vec3(1.48));
        `)
        .replace('#include <alphatest_fragment>',`
          #include <alphatest_fragment>
          float coverage=clamp(vFade,0.,1.);
          ${!distant?`
            if(vRange<6.9 || (prey.w>0. && vRange<17.)){
              vec3 ray=subject-cameraPosition;
              vec3 here=vWorld-cameraPosition;
              float p=clamp(dot(here,ray)/max(.01,dot(ray,ray)),0.,1.);
              float radial=length(here-p*ray);
              // A long, snow-loaded bough can cross the lens before its
              // root is even in frame. Clear the tips before they fill a
              // corner of the picture. Keep the low understory closer.
              float cover=smoothstep(.40+.34*p,.84+.57*p,radial)
                *smoothstep(${role==='crown'?'.64,1.02':'.42,1.26'},vRange);
              if(prey.w>0.){
                vec3 sight=prey.xyz-cameraPosition;
                float t=clamp(dot(here,sight)/max(.01,dot(sight,sight)),0.,1.);
                float radius=prey.w*(.53+.47*t);
                float edge=length(here-t*sight);
                cover=min(cover,smoothstep(radius*.67,radius*1.44,edge));
              }
              ${role==='spruce'||role==='near'?'cover=max(cover,smoothstep(1.15,1.7,vRange)*.86);':''}
              ${role==='crown'?'cover=smoothstep(.12,.38,cover);':''}
              coverage*=cover;
            }
          `:''}
          diffuseColor.a*=coverage;
          if(diffuseColor.a<${role==='transition'?'.003':'.1'})discard;
          vec3 dir=normalize(vWorld-cameraPosition);
          float back=max(0.,dot(dir, normalize(${morning})));
          float sun=pow(back,29.);
          float shade=texture2D(treeShade,vWorld.xz/368.+.5).r;
          float lift=smoothstep(0.,.61,vRel.y);
          float warm=.131*lift+sun*(.08+.31*shade);
          vec3 lighting=mix(vec3(.51,.68,.89),vec3(1.,.98,.97),lift*.79+.21*shade);
          diffuseColor.rgb*=lighting;
          diffuseColor.rgb+=warm*vec3(.76,.39,.09)*smoothstep(.25,.78,diffuseColor.b);
          diffuseColor.rgb+=vec3(.14,.071,.036)*sun*smoothstep(3.,43.,vRange);
        `)
      if(!distant){
        s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_begin>',`
          #include <normal_fragment_begin>
          // A needle cluster has a rounded upper surface. Blend a skyward
          // normal with the local branch tangent instead of lighting cards.
          float snow=smoothstep(.058,.37,diffuseColor.b);
          vec3 from=normalize(vec3(vRel.x*.68,.25,vRel.z*.68));
          vec3 up=vec3(.0,1.,.0);
          vec3 spray=mix(from,up,.55+.39*snow);
          normal=normalize(normal*.16+mat3(viewMatrix)*spray);
        `).replace('#include <opaque_fragment>',`
          outgoingLight+=diffuseColor.rgb*(vec3(.108,.131,.15)+vec3(.284,.18,.081)*sun);
          outgoingLight=clamp(outgoingLight,vec3(.002),vec3(1.42));
          #include <opaque_fragment>
        `)
      }
    }
    return m
  }
}
// Fold an entire spray back to its joint before it reaches the lens.
// Cutting individual needles with transparency leaves a stippled edge
// and can expose a section of a hanging spray without its parent bough.
const branchFlex=`
  attribute vec4 bough;
  float clearance(vec3 p,vec3 ray,float invLength){
    float along=clamp(dot(p,ray)*invLength,0.,1.);
    float room=length(p-ray*along);
    float opening=.54+.29*along;
    return min(smoothstep(opening,opening+.78,room),smoothstep(.76,2.48,length(p)));
  }
  vec3 partBranch(vec3 v,vec3 root){
    vec3 start=vec3(-bough.w*bough.w*.011,bough.w,0.);
    vec3 base=root-cameraPosition+mat3(instanceMatrix)*start;
    vec3 arm=mat3(instanceMatrix)*(bough.xyz-start);
    if(base.y>4.5||base.y< -2.6)return v;
    vec3 ray=subject-cameraPosition;
    float invLength=1./max(.01,dot(ray,ray));
    float r=clearance(base+arm,ray,invLength);
    r=min(r,clearance(base+arm*.52,ray,invLength));
    float radial=1.-smoothstep(5.8,7.,length(root.xz-cameraPosition.xz));
    float weight=(1.-r)*radial;
    vec3 folded=v-start;
    folded.y+=length(folded.xz)*weight*.46;
    return start+folded*(1.-.94*weight);
  }
`
const plantWind=`
  uniform float treeRange;
  uniform float windTime;
  uniform vec3 subject;
  uniform vec4 prey;
  vec3 flex(vec3 v){
    vec3 base=instanceMatrix[3].xyz;
    vec3 p=(instanceMatrix*vec4(v,1.)).xyz;
    float wind=sin(1.77*windTime+base.x*1.7+base.z*2.2);
    v.x+=v.y*v.y*wind*.052;
    float b=1.-smoothstep(.12,.76,length(base.xz-subject.xz));
    float lean=b;
    if(prey.w>0.){
      vec3 sight=prey.xyz-cameraPosition;
      vec3 centre=base+instanceMatrix[1].xyz*.52;
      float t=clamp(dot(centre-cameraPosition,sight)/max(.01,dot(sight,sight)),0.,1.);
      lean=max(lean,(1.-smoothstep(prey.w*.74,prey.w*1.66,length(centre-cameraPosition-t*sight)))*.99);
    }
    // Bend from the base, even at full load. Do not spread an entire
    // rosette of disconnected tips over the snow when the animal stops.
    float h=max(.0,v.y);
    v.y-=lean*h*(.41+.34*h);
    v.z+=lean*.33*h*h;
    return v;
  }
`
