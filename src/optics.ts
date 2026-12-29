import * as T from 'three'
import {type Daylight,sunDir} from './daylight.ts'

// Each pass uses a single triangle. No copies of the back buffer, CPU
// readback or frame history. Pause, orbit, camera cuts and slow motion
// therefore have the same appearance as a steady chase.
const vertex=`
  varying vec2 uv0;
  void main(){
    uv0=position.xy*.5+.5;
    gl_Position=vec4(position.xy,0.,1.);
  }
`
const common=`
  varying vec2 uv0;
  uniform sampler2D beauty;
  uniform sampler2D zBuffer;
  uniform vec2 inverseSize;
  uniform vec2 clipRange;
  uniform vec2 fov;
  float metres(vec2 u){
    float z=texture2D(zBuffer,u).x;
    return clipRange.x*clipRange.y/mix(clipRange.y,clipRange.x,z);
  }
  vec3 surface(vec2 u){
    return vec3((u-.5)*2.*fov,-1.)*metres(u);
  }
  vec3 under(vec2 u){
    // A subpixel twig viewed exactly edge-on should never spread a
    // hot half-float to the surrounding pixels in the final focus pass.
    return clamp(texture2D(beauty,u).rgb,vec3(.0),vec3(3.9));
  }
  float noise(vec2 p){
    return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));
  }
`
const atmosphere=common+`
  uniform mat4 viewToWorld;
  uniform mat4 distantShadow;
  uniform highp sampler2DShadow trees;
  uniform vec3 eye;
  vec3 shorter(vec3 a,vec3 b){return dot(a,a)<dot(b,b)?a:b;}
  float ambient(vec3 centre,float seed){
    if(centre.z< -26.)return 1.;
    vec2 ux=vec2(inverseSize.x*1.6,0.);
    vec2 uy=vec2(0.,inverseSize.y*1.6);
    vec3 vx=shorter(surface(uv0+ux)-centre,centre-surface(uv0-ux));
    vec3 vy=shorter(surface(uv0+uy)-centre,centre-surface(uv0-uy));
    vec3 n=normalize(cross(vx,vy));
    float angle=seed*6.283;
    vec2 ray=vec2(cos(angle),sin(angle));
    const mat2 golden=mat2(-.73737,.67549,-.67549,-.73737);
    float occlusion=0.;
    float radius=clamp(.243-centre.z*.033,.216,.78);
    for(int i=0;i<12;i++){
      float r=(float(i)+.9)/12.;
      vec2 uv=uv0+ray*(radius*r*r*.5)/(-centre.z*fov);
      vec3 delta=surface(uv)-centre;
      float d2=dot(delta,delta)+.000038;
      float weight=1.-smoothstep(.0,radius*radius,d2);
      float hemi=dot(delta,n)*inversesqrt(d2);
      occlusion+=max(hemi-.124,0.)*weight;
      ray=golden*ray;
    }
    return 1.-min(.47,occlusion*.148)*(1.-smoothstep(15.,26.,-centre.z));
  }
  void main(){
    vec3 at=surface(uv0);
    float range=length(at);
    float jitter=noise(gl_FragCoord.xy);
    vec3 ray=mat3(viewToWorld)*normalize(at);
    float endpoint=min(36.,range);
    vec3 start=(distantShadow*vec4(eye,1.)).xyz;
    vec3 end=(distantShadow*vec4(eye+ray*endpoint,1.)).xyz;
    float density=0.,light=0.;
    // A real shadow comparison at each point along the view ray separates
    // shafts between branches. The cold layer follows the valley floor.
    for(int i=0;i<14;i++){
      float t=(float(i)+jitter)/14.;
      float z=endpoint*t;
      float height=eye.y+ray.y*z;
      float air=exp(-max(.0,height-.014*(eye.z+ray.z*z))*.213);
      float w=air*(1.-smoothstep(24.,36.,z));
      vec3 proj=mix(start,end,t);
      float hit=texture(trees,proj);
      density+=w;
      light+=w*hit;
    }
    density*=endpoint/385.;
    light*=endpoint/385.;
    float occlusion=ambient(at,jitter);
    float depth=clamp(log2(1.-at.z)/8.,0.,1.);
    gl_FragColor=vec4(occlusion,density,light,depth);
  }
`
const grade=common+`
  uniform sampler2D lighting;
  uniform vec3 sunScreen;
  uniform vec3 solar;
  uniform vec3 optics;
  uniform float engagement;
  vec3 localLight(float depth){
    float z=clamp(log2(1.+depth)/8.,0.,1.);
    vec4 sum=vec4(0.);
    // A bilateral resolve protects ear tips, blades of grass and the
    // narrow shadow directly under a foot from a dark screen-space halo.
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
      vec2 offset=vec2(float(i),float(j));
      vec4 s=texture2D(lighting,uv0+offset*inverseSize*2.);
      float spatial=1./(1.+dot(offset,offset));
      float w=spatial*(.012+1.-smoothstep(.003,.017,abs(s.a-z)));
      sum+=vec4(s.rgb,1.)*w;
    }
    return sum.rgb/sum.a;
  }
  vec3 expose(vec3 rgb){
    // Gently roll highlights into white while retaining the warm/cold
    // difference between sunlight and skylight on a snow-covered slope.
    vec3 c=max(vec3(.0),rgb*.99-.005);
    float luma=dot(c,vec3(.2126,.7152,.0722));
    c=mix(vec3(luma),c,.964);
    float peak=max(max(c.x,c.y),c.z);
    const float start=.639;
    if(peak>start){
      float over=peak-start;
      float y=start+over/(1.+over/(1.-start));
      c*=y/peak;
      c=mix(c,vec3(y),smoothstep(.62,2.54,peak)*.29);
    }
    return max(vec3(.0),c);
  }
  void main(){
    vec3 point=surface(uv0);
    float depth=-point.z;
    vec3 ray=normalize(point);
    float face=max(0.,dot(ray,solar));
    vec3 light=localLight(depth);
    vec3 film=under(uv0);
    vec3 soft=vec3(0.);
    float edge=1.-smoothstep(.0,.35,abs(depth-optics.x)/max(.1,depth));
    float amount=engagement*smoothstep(optics.x+1.6,optics.x+8.,depth);
    // Focus is held on the chase. Permit just a few pixels of falloff
    // behind the subjects in the final, longer-lens shot.
    vec2 blur=inverseSize*(1.+.42*amount);
    soft+=under(uv0+blur*vec2(.924,.382));
    soft+=under(uv0+blur*vec2(.382,-.924));
    soft+=under(uv0+blur*vec2(-.924,-.382));
    soft+=under(uv0+blur*vec2(-.382,.924));
    soft*=.25;
    vec3 sharpen=clamp(film-soft,vec3(-.052),vec3(.052));
    film+=sharpen*(.067+.142*edge)*(1.-amount);
    if(amount>.001){
      // A soft second ring at a different angle avoids the four ghost
      // images of a thin branch produced by widely spaced diagonal taps.
      vec2 span=inverseSize*amount*2.35;
      vec3 farRing=under(uv0+span*vec2(1.,0.))+under(uv0-span*vec2(1.,0.));
      farRing+=under(uv0+span*vec2(.5,.866))+under(uv0-span*vec2(.5,.866));
      farRing+=under(uv0+span*vec2(.5,-.866))+under(uv0-span*vec2(.5,-.866));
      film=mix(film,soft*.66+farRing*(.34/6.),amount*.89);
    }
    film*=mix(vec3(.934,1.,1.076),vec3(1.),light.x)*light.x;
    vec3 skylight=vec3(.48,.609,.751);
    float mist=light.y*(.053+.042*face);
    float inscatter=light.z*(.013+.052*pow(face,6.)+.155*pow(face,44.));
    film=mix(film,skylight,mist);
    film+=inscatter*vec3(1.,.766,.489);
    vec2 delta=(uv0-sunScreen.xy)*vec2(fov.x/fov.y,1.);
    float disc=exp(-dot(delta,delta)*67.)*sunScreen.z;
    film+=vec3(.062,.042,.024)*disc*light.z;
    gl_FragColor=vec4(expose(film),1.);
    #include <colorspace_fragment>
    gl_FragColor.rgb+=(noise(gl_FragCoord.xy)-.5)/255.;
  }
`
export class Optics {
  private scene=new T.Scene()
  private quad:T.Mesh<T.BufferGeometry,T.ShaderMaterial>
  private flat=new T.OrthographicCamera(-1,1,1,-1,0,1)
  private hdr:T.WebGLRenderTarget
  private atmosphere:T.WebGLRenderTarget
  private fog:T.ShaderMaterial
  private grade:T.ShaderMaterial
  private uniforms={
    zBuffer:{value:null as T.DepthTexture|null},beauty:{value:null as T.Texture|null},
    lighting:{value:null as T.Texture|null},inverseSize:{value:new T.Vector2()},
    viewToWorld:{value:new T.Matrix4()},eye:{value:new T.Vector3()},
    clipRange:{value:new T.Vector2()},fov:{value:new T.Vector2()},
    distantShadow:{value:new T.Matrix4()},trees:{value:null as T.DepthTexture|null},
    sunScreen:{value:new T.Vector3()},solar:{value:new T.Vector3()},
    optics:{value:new T.Vector3()},engagement:{value:0}
  }
  constructor(renderer:T.WebGLRenderer){
    const gl=renderer.getContext() as WebGL2RenderingContext
    const hdr=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float')
    const samples=gl.getInternalformatParameter(gl.RENDERBUFFER,hdr?gl.RGBA16F:gl.RGBA8,gl.SAMPLES) as Int32Array
    const aa=samples?.includes(4)?4:samples?.includes(2)?2:0
    this.hdr=new T.WebGLRenderTarget(1,1,{type:hdr?T.HalfFloatType:T.UnsignedByteType,
      samples:aa,depthTexture:new T.DepthTexture(1,1),resolveDepthBuffer:true})
    this.atmosphere=new T.WebGLRenderTarget(1,1,{depthBuffer:false})
    this.uniforms.lighting.value=this.atmosphere.texture
    this.uniforms.beauty.value=this.hdr.texture
    this.uniforms.zBuffer.value=this.hdr.depthTexture
    const params={uniforms:this.uniforms,vertexShader:vertex,depthTest:false,depthWrite:false,blending:T.NoBlending}
    this.fog=new T.ShaderMaterial({...params,fragmentShader:atmosphere})
    this.grade=new T.ShaderMaterial({...params,fragmentShader:grade})
    const t=new T.BufferGeometry()
    t.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
    this.quad=new T.Mesh(t,this.grade)
    this.quad.frustumCulled=false
    this.scene.add(this.quad)
  }
  dispose(){
    this.atmosphere.dispose()
    this.hdr.dispose()
    this.fog.dispose()
    this.grade.dispose()
    this.quad.geometry.dispose()
  }
  render(renderer:T.WebGLRenderer,scene:T.Scene,cam:T.PerspectiveCamera,sun:Daylight,focus:number,finish:number){
    const width=renderer.domElement.width,height=renderer.domElement.height
    this.hdr.setSize(width,height)
    this.atmosphere.setSize(Math.ceil(width*.5),Math.ceil(height*.5))
    const u=this.uniforms
    u.viewToWorld.value.copy(cam.matrixWorld)
    u.eye.value.copy(cam.position)
    u.clipRange.value.set(cam.near,cam.far)
    u.fov.value.set(1/cam.projectionMatrix.elements[0],1/cam.projectionMatrix.elements[5])
    u.inverseSize.value.set(1/width,1/height)
    u.solar.value.copy(sunDir).transformDirection(cam.matrixWorldInverse)
    const xy=u.sunScreen.value.copy(sunDir).multiplyScalar(118).add(cam.position).project(cam)
    xy.set(xy.x*.5+.5,xy.y*.5+.5,xy.z<=1?1:0)
    u.optics.value.set(focus,0,0)
    u.engagement.value=finish
    renderer.setRenderTarget(this.hdr)
    renderer.render(scene,cam)
    u.distantShadow.value.copy(sun.sun.shadow.getMatrix(1))
    u.trees.value=sun.sun.shadow.map!.depthTexture
    this.quad.material=this.fog
    renderer.setRenderTarget(this.atmosphere)
    renderer.render(this.scene,this.flat)
    this.quad.material=this.grade
    renderer.setRenderTarget(null)
    renderer.render(this.scene,this.flat)
  }
}
