import * as T from 'three'
import {binary} from '../src/assets.ts'
const byId=id=>document.getElementById(id)
const toggle=byId('play')
const rate=byId('rate')
const texture=new T.TextureLoader().load('data:image/png;base64,'+window.data.tex)
texture.colorSpace=T.SRGBColorSpace
let active=true
function playing(value){
  active=value
  toggle.textContent=active?'Пауза':'Смотреть'
}
function player(panel,index){
  const wolf=!index
  const raw=binary(wolf?'wolf':'hare')
  const [nv,nt]=new Uint32Array(raw,0,2)
  const indices=new Uint16Array(raw,8,nt*3)
  const at=8+nt*6
  const geo=new T.BufferGeometry()
  const positions=new Float32Array(nt*9)
  const visible=new T.BufferAttribute(positions,3)
  geo.setAttribute('position',visible)
  if(wolf){
    const src=new Float32Array(raw,at,nt*3),color=new Float32Array(nt*9)
    for(let i=0;i<nt*9;i++)color[i]=src[Math.floor(i/9)*3+i%3]
    geo.setAttribute('color',new T.BufferAttribute(color,3))
  }else geo.setAttribute('uv',new T.BufferAttribute(new Float32Array(raw,at,nt*6),2))
  const frames=[]
  let cursor=at+nt*(wolf?12:24)
  while(cursor<raw.byteLength){
    const n=new DataView(raw,cursor,4).getUint32(0,true)
    cursor+=4
    const data=new Int16Array(raw,cursor,(n+1)*nv*3)
    frames.push({n,data})
    cursor+=data.byteLength
  }
  const canvas=panel.querySelector('canvas'),progress=panel.querySelector('input'),choice=panel.querySelector('select'),out=panel.querySelector('output')
  const view=new T.WebGLRenderer({canvas,antialias:true,alpha:false})
  const scene=new T.Scene()
  const cam=new T.OrthographicCamera(-1,1,1,-1,.1,120)
  const obj=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:wolf,map:wolf?null:texture,roughness:.92}))
  obj.frustumCulled=false
  scene.add(obj)
  const light=new T.DirectionalLight(0xffefd4,2.38)
  light.position.set(6,7,-4)
  const back=new T.DirectionalLight(0xffdfae,2.33)
  back.position.set(-5,3,2)
  scene.add(light,back,new T.HemisphereLight(0xf6faff,0xd3e0ff,1.66))
  const extent=wolf?6.85:29
  scene.background=new T.Color(0x9fb8c8)
  const ground=new T.Mesh(new T.PlaneGeometry(200,200),new T.MeshBasicMaterial({color:0xc9dce6}))
  ground.rotation.x=-Math.PI*.5
  ground.position.y=wolf?-.08:-.71
  scene.add(ground)
  const line=new T.GridHelper(extent*4,40,0xb4c9d6,0xb4c9d6)
  line.position.y=ground.position.y+.01
  scene.add(line)
  let t=0,yaw=0,pitch=.076,drag=false
  canvas.onpointerdown=e=>{drag=true;canvas.setPointerCapture(e.pointerId)}
  canvas.onlostpointercapture=()=>drag=false
  canvas.onpointermove=e=>{
    if(drag){
      yaw+=e.movementX*.012
      pitch=T.MathUtils.clamp(pitch+e.movementY*.009,.0,1.45)
    }
  }
  progress.oninput=()=>{playing(false);t=Number(progress.value)*frames[choice.selectedIndex].n}
  choice.onchange=()=>{t=0;playing(true)}
  const get=()=>frames[choice.selectedIndex]
  const target=new T.Vector3()
  function render(dt){
    const {n,data}=get()
    if(active)t=(t+dt*Number(rate.value)*48)%n
    const ta=Math.min(n-1,Math.floor(t)),f=t-ta
    const fac=1/(wolf?7000:1800)
    for(let i=0;i<indices.length;i++)for(let j=0;j<3;j++){
      const l=(ta*nv+indices[i])*3+j
      positions[i*3+j]=((1-f)*data[l]+f*data[l+nv*3])*fac
    }
    visible.needsUpdate=true
    geo.computeVertexNormals()
    const w=canvas.clientWidth,h=canvas.clientHeight,pr=Math.min(devicePixelRatio,1.5)
    if(w>0 && (canvas.width!==Math.round(w*pr)||canvas.height!==Math.round(h*pr)))view.setSize(Math.round(w*pr),Math.round(h*pr),false)
    const jumping=choice.selectedIndex===(wolf?2:1)
    target.y=wolf?(jumping?1.95:1.38):(jumping?7:5.8)
    const size=Math.max(extent,(jumping?.71:.56)*extent*w/h)
    cam.left=-(cam.right=size*.5)
    cam.bottom=-(cam.top=size*h/w*.5)
    cam.position.set(Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch),Math.sin(yaw)*Math.cos(pitch)).multiplyScalar(extent*2).add(target)
    cam.lookAt(target)
    cam.updateProjectionMatrix()
    view.render(scene,cam)
    progress.value=String(t/n)
    out.textContent=Math.floor(.001+t*.5)+' / '+n*.5
  }
  return {render,reset(){yaw=0;pitch=.076},step(d){t=(Math.round(t*.5)*2+2*d+get().n)%get().n}}
}
const players=Array.from(document.querySelectorAll('section'),player)
const step=d=>{playing(false);for(const p of players)p.step(d)}
byId('reset').onclick=()=>players.forEach(p=>p.reset())
toggle.onclick=()=>playing(!active)
byId('next').onclick=()=>step(1)
byId('prev').onclick=()=>step(-1)
window.addEventListener('keydown',e=>{
  if(e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement)return
  if(e.code==='Space'){e.preventDefault();playing(!active)}
  if(e.code==='ArrowRight')step(1)
  if(e.code==='ArrowLeft')step(-1)
})
let previous=performance.now()
function loop(now){
  const dt=Math.min(.09,(now-previous)/1000)
  previous=now
  for(const p of players)p.render(dt)
  requestAnimationFrame(loop)
}
loop(previous)

