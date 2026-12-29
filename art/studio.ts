import * as T from 'three'
import {Creature} from '../src/animal.ts'
import {parent} from '../src/motion.ts'
import {Hunt} from '../src/hunt.ts'
import {Forest} from '../src/terrain.ts'
import {binary,prepareMaps} from '../src/assets.ts'
const byId=id=>document.getElementById(id)
const toggle=byId('play')
const rate=byId('rate')
const texture=new T.TextureLoader().load('data:image/png;base64,'+window.data.tex)
texture.colorSpace=T.SRGBColorSpace
let active=true,showGame=false,showRig=false
const forest=new Forest()
const pending=prepareMaps()
function skeleton(actor){
  const viz=new T.Group()
  const geo=new T.BufferGeometry()
  const pos=new T.BufferAttribute(new Float32Array(2*3*28),3)
  const rgb=[]
  for(let i=1;i<29;i++){
    const c=new T.Color([6,11,12,13,14,15,21,22,23,24].includes(i)?0xffc258:
                       [7,16,17,18,19,20,25,26,27,28].includes(i)?0x63e9ff:0xffffff)
    rgb.push(c.r,c.g,c.b,c.r,c.g,c.b)
  }
  geo.setAttribute('position',pos)
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  const line=new T.LineSegments(geo,new T.LineBasicMaterial({depthTest:false,vertexColors:true,transparent:true}))
  const dots=new T.Points(geo,new T.PointsMaterial({depthTest:false,vertexColors:true,sizeAttenuation:false,size:5,transparent:true}))
  line.renderOrder=10;dots.renderOrder=11
  line.frustumCulled=dots.frustumCulled=false
  viz.add(line,dots)
  actor.group.add(viz)
  return ()=>{
    viz.visible=showRig
    if(showRig){
      for(let j=1;j<29;j++){
        actor.bones[parent[j]].position.toArray(pos.array,(j-1)*6)
        actor.bones[j].position.toArray(pos.array,(j-1)*6+3)
      }
      pos.needsUpdate=true
    }
  }
}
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
  const hunt=new Hunt(forest,5)
  const actor=new Creature(!wolf)
  const rig=skeleton(actor)
  const other=wolf?new Creature(true):null
  hunt.wolf.x=hunt.wolf.z=hunt.wolf.yaw=0
  hunt.hare.x=hunt.hare.z=hunt.hare.yaw=0
  scene.add(actor.group)
  if(other)scene.add(other.group)
  function gamePose(phase:number,action:number){
    const t=phase*durations[action]
    const a=wolf?hunt.wolf:hunt.hare
    a.cycle=phase
    a.speed=wolf?[11.8,4.25,8,0,0,0,0][action]:action===0?8.7:0
    hunt.gallop=a.speed>6?1:0
    hunt.lunge=wolf&&action===2?.39*(1-phase):0
    hunt.sniff=wolf&&action===3?3.8-t:0
    hunt.phase=wolf&&action===4?'feeding':'hunt'
    hunt.finishTime=hunt.phase==='feeding'?.55+t:0
    hunt.alert=!wolf&&action===1?.5-.5*Math.cos(Math.PI*2*phase):0
    actor.animate(hunt,t)
    actor.group.position.set(0,0,0)
    actor.group.rotation.set(0,0,0)
    if(other&&action===4){
      other.animate(hunt,t)
      other.group.position.y=.075
    }
    rig()
  }
  const original=choice.innerHTML
  const alt=wolf?['Галоп','Рысь','Бросок','Чутьё','Кормление','Покой']:['Бег','Настороженность','Покой']
  const durations=wolf?[3.96/11.8,1.88/4.25,.39,3.8,4.6,3.33]:[1.89/8.7,4.3,5.4]
  const origin=panel.querySelector('header span')
  const author=panel.querySelector('a')
  let t=0,yaw=0,pitch=.076,drag=false
  function mode(){
    t=0
    choice.innerHTML=showGame?alt.map(name=>'<option>'+name+'</option>').join(''):original
    origin.textContent=wolf?'Волк':showGame?'Заяц-беляк':'Кролик'
    canvas.setAttribute('aria-label',origin.textContent)
    author.hidden=showGame
    ground.position.y=showGame?-.003:wolf?-.08:-.71
    line.position.y=ground.position.y+(showGame?.001:.01)
    line.scale.setScalar(showGame?(wolf?.37:.031):1)
    actor.group.visible=showGame
    obj.visible=!showGame
  }
  mode()
  canvas.onpointerdown=e=>{drag=true;canvas.setPointerCapture(e.pointerId)}
  canvas.onlostpointercapture=()=>drag=false
  canvas.onpointermove=e=>{
    if(drag){
      yaw+=e.movementX*.012
      pitch=T.MathUtils.clamp(pitch+e.movementY*.009,.0,1.45)
    }
  }
  progress.oninput=()=>{playing(false);t=Number(progress.value)*get().n}
  choice.onchange=()=>{t=0;playing(true)}
  const get=()=>showGame?{n:128,data:null}:frames[choice.selectedIndex]
  const target=new T.Vector3()
  function render(dt){
    const {n,data}=get()
    if(active)t=(t+dt*Number(rate.value)*(showGame?n/durations[choice.selectedIndex]:48))%n
    if(other)other.group.visible=showGame&&choice.selectedIndex===4
    if(showGame)gamePose(t/n,choice.selectedIndex)
    else {
    const ta=Math.min(n-1,Math.floor(t)),f=t-ta
    const fac=1/(wolf?7000:1800)
    for(let i=0;i<indices.length;i++)for(let j=0;j<3;j++){
      const l=(ta*nv+indices[i])*3+j
      positions[i*3+j]=((1-f)*data[l]+f*data[l+nv*3])*fac
    }
    visible.needsUpdate=true
    geo.computeVertexNormals()
    }
    const w=canvas.clientWidth,h=canvas.clientHeight,pr=Math.min(devicePixelRatio,1.5)
    if(w>0 && (canvas.width!==Math.round(w*pr)||canvas.height!==Math.round(h*pr)))view.setSize(Math.round(w*pr),Math.round(h*pr),false)
    const jumping=choice.selectedIndex===(wolf?2:1)
    target.y=wolf?(jumping?1.95:1.38):(jumping?7:5.8)
    const scale=showGame?(wolf?2.36:.992):extent
    if(showGame)target.y=wolf?.523:.218
    const size=Math.max(scale,(!showGame&&jumping?.71:.54)*scale*w/h)
    cam.left=-(cam.right=size*.5)
    cam.bottom=-(cam.top=size*h/w*.5)
    cam.position.set(Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch),Math.sin(yaw)*Math.cos(pitch)).multiplyScalar(extent*2).add(target)
    cam.lookAt(target)
    cam.updateProjectionMatrix()
    view.render(scene,cam)
    progress.value=String(t/n)
    out.textContent=Math.floor(.001+t*.5)+' / '+n*.5
  }
  return {render,mode,reset(){yaw=0;pitch=.076},step(d){t=(Math.round(t*.5)*2+2*d+get().n)%get().n}}
}
async function main(){
await pending
const players=Array.from(document.querySelectorAll('section'),player)
function mode(game){
  showGame=game
  byId('game').setAttribute('aria-pressed',String(game))
  byId('original').setAttribute('aria-pressed',String(!game))
  byId('rig').hidden=!game
  byId('notes').hidden=game
  byId('help').hidden=!game
  players.forEach(p=>p.mode())
  playing(true)
}
mode(location.hash==='#game')
byId('game').onclick=()=>mode(true)
byId('original').onclick=()=>mode(false)
byId('rig').onclick=()=>{
  showRig=!showRig
  byId('rig').setAttribute('aria-pressed',String(showRig))
}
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
}
main()

