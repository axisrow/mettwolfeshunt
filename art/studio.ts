import * as T from 'three'
import {Creature} from '../src/animal.ts'
import {wolfActions,hareActions,sampleAction} from './clips.ts'
import {parent} from '../src/motion.ts'
import {Hunt} from '../src/hunt.ts'
import {Forest} from '../src/terrain.ts'
import {binary,prepareMaps} from '../src/assets.ts'
const byId=(id:string)=>document.getElementById(id)!
const toggle=byId('play')
const rate=byId('rate') as HTMLSelectElement
const compare=byId('action') as HTMLSelectElement
const pairMap=[[0,0,0],[0,1,1],[0,3,2],[0,4,4],[1,0,0]]
let paired=false,progression=0
const rigView={yaw:0,pitch:.076}
let dirty=true
const texture=new T.TextureLoader().load('data:image/png;base64,'+window.data.tex,()=>dirty=true)
texture.colorSpace=T.SRGBColorSpace
let active=true,showRig=false
const forest=new Forest()
const pending=prepareMaps()
function skeleton(actor:Creature){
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
function playing(value:boolean){
  active=value
  dirty=true
  toggle.textContent=active?'Пауза':'Смотреть'
}
function shadows(scene:T.Scene,actor:Creature,wolf:boolean){
  const bitmap=document.createElement('canvas')
  bitmap.width=bitmap.height=128
  const g=bitmap.getContext('2d')!
  const shade=g.createRadialGradient(64,64,0,64,64,63)
  shade.addColorStop(0,'rgba(28,52,68,.62)')
  shade.addColorStop(.4,'rgba(46,70,88,.31)')
  shade.addColorStop(1,'rgba(62,85,110,0)')
  g.fillStyle=shade
  g.fillRect(0,0,128,128)
  const tex=new T.CanvasTexture(bitmap)
  const all=[0,15,20,24,28].map(j=>{
    const obj=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}))
    const size=wolf?1:.42
    obj.rotation.x=-Math.PI*.5
    obj.scale.set((j?.21:.87)*size,(j?.37:1.75)*size,1)
    scene.add(obj)
    return (showGame:boolean)=>{
      obj.visible=showGame
      if(!showGame)return
      const p=actor.bones[j].position
      const h=(p.y+actor.group.position.y-actor.rest[j].y)/size
      obj.position.set(j?p.x:0,-.001,j?p.z:0)
      obj.material.opacity=j?Math.max(0,1-7.5*h):.62
    }
  })
  return (showGame:boolean)=>all.forEach(fn=>fn(showGame))
}
function stage(wolf:boolean){
  let showGame=false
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
  const frames:Array<{n:number,data:Int16Array}>=[]
  let cursor=at+nt*(wolf?12:24)
  while(cursor<raw.byteLength){
    const n=new DataView(raw,cursor,4).getUint32(0,true)
    cursor+=4
    const data=new Int16Array(raw,cursor,(n+1)*nv*3)
    frames.push({n,data})
    cursor+=data.byteLength
  }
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
  const shadow=shadows(scene,actor,wolf)
  const other=wolf?new Creature(true):null
  hunt.wolf.x=hunt.wolf.z=hunt.wolf.yaw=0
  hunt.hare.x=hunt.hare.z=hunt.hare.yaw=0
  scene.add(actor.group)
  if(other)scene.add(other.group)
  const actions=wolf?wolfActions:hareActions
  const get=(id:number)=>showGame?{n:128,data:null}:frames[id]
  function mode(game:boolean){
    showGame=game
    ground.position.y=showGame?-.003:wolf?-.08:-.71
    line.position.y=ground.position.y+(showGame?.001:.01)
    line.scale.setScalar(showGame?(wolf?.37:.031):1)
    actor.group.visible=showGame
    obj.visible=!showGame
  }
  const target=new T.Vector3()
  function draw(view:T.WebGLRenderer,action:number,phase:number,yaw:number,pitch:number){
    const canvas=view.domElement
    const {n,data}=get(action)
    const t=phase*n
    if(other)other.group.visible=showGame&&action===4
    if(!data){
      sampleAction(hunt,actor,phase,action,other)
      rig()
    }else{
      const ta=Math.min(n-1,Math.floor(t)),f=t-ta
      const fac=1/(wolf?7000:1800)
      for(let i=0;i<indices.length;i++)for(let j=0;j<3;j++){
        const l=(ta*nv+indices[i])*3+j
        positions[i*3+j]=((1-f)*data[l]+f*data[l+nv*3])*fac
      }
      visible.needsUpdate=true
      geo.computeVertexNormals()
    }
    shadow(showGame)
    const w=canvas.clientWidth,h=canvas.clientHeight,pr=Math.min(devicePixelRatio,1.5)
    if(w>0 && (canvas.width!==Math.round(w*pr)||canvas.height!==Math.round(h*pr)))view.setSize(Math.round(w*pr),Math.round(h*pr),false)
    const jumping=action===(wolf?2:1)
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

  }
  return {draw,mode,counts:(id:number)=>get(id).n/2,actions}
}

const originals=[
  {name:'Волк',author:'Quaternius',source:'https://quaternius.com/packs/ultimateanimatedanimals.html'},
  {name:'Кролик',author:'Čestmír Dammer',source:'https://opengameart.org/content/rabbit-0'}
]
function player(panel:HTMLElement,index:number){
  const canvas=panel.querySelector('canvas')!
  const progress=panel.querySelector('input')!
  const choice=panel.querySelector('select')!
  const out=panel.querySelector('output')!
  const origin=panel.querySelector('header span')!
  const author=panel.querySelector('a')!
  const label=document.createElement('span')
  label.className='pairTitle'
  choice.after(label)
  const options=choice.innerHTML
  const view=new T.WebGLRenderer({canvas,antialias:true,alpha:false})
  const stages:ReturnType<typeof stage>[]=[]
  const camera={yaw:0,pitch:.076}
  let id=index,phase=0,drag=false,showGame=false
  const current=()=>stages[id]
  const action=()=>paired?pairMap[compare.selectedIndex][index+1]:choice.selectedIndex
  const count=()=>current().counts(action())
  function mode(game:boolean){
    id=paired?pairMap[compare.selectedIndex][0]:index
    stages[id]??=stage(!id)
    const animal=current()
    showGame=paired?index===1:game
    animal.mode(showGame)
    phase=0
    choice.hidden=paired
    choice.innerHTML=showGame?animal.actions.map(a=>'<option>'+a.name+'</option>').join(''):options
    label.hidden=!paired
    label.textContent=showGame?'В игре':'Исходник'
    origin.textContent=id&&showGame?'Заяц-беляк':originals[id].name
    canvas.setAttribute('aria-label',origin.textContent+' · '+label.textContent)
    progress.setAttribute('aria-label','Кадр · '+origin.textContent+' · '+label.textContent)
    choice.setAttribute('aria-label','Движение · '+origin.textContent)
    author.hidden=showGame
    author.textContent=originals[id].author
    author.href=originals[id].source
  }
  canvas.onpointerdown=e=>{drag=true;canvas.setPointerCapture(e.pointerId)}
  canvas.onlostpointercapture=()=>drag=false
  canvas.onpointermove=e=>{
    if(!drag)return
    const v=paired?rigView:camera
    v.yaw+=e.movementX*.012
    v.pitch=T.MathUtils.clamp(v.pitch+e.movementY*.009,.0,1.45)
    dirty=true
  }
  progress.oninput=()=>{
    playing(false)
    if(paired)progression=Number(progress.value)
    else phase=Number(progress.value)
  }
  choice.onchange=()=>{phase=0;playing(true);choice.blur()}
  function render(dt:number){
    const n=count(),key=action()
    const {yaw,pitch}=paired?rigView:camera
    if(paired)phase=progression
    else if(active)phase=(phase+dt*Number(rate.value)*(showGame?1/current().actions[key].seconds:24/n))%1
    current().draw(view,key,phase,yaw,pitch)
    progress.value=String(phase)
    out.textContent=paired?Math.round(100*phase)+' %':Math.floor(.001+phase*n)+' / '+n
  }
  return {render,mode,reset(){camera.yaw=0;camera.pitch=.076},
    step(d:number){
      const n=count()
      phase=((Math.round(phase*n)+d+n)%n)/n
    }}
}

async function main(){
  await pending
  const players=Array.from(document.querySelectorAll('section'),player)
  function mode(which:string){
    paired=which==='pair'
    progression=0
    for(const id of ['game','original','pair'])byId(id).setAttribute('aria-pressed',String(which===id))
    byId('rig').hidden=which==='original'
    byId('notes').hidden=which!=='original'
    byId('help').hidden=which!=='game'
    byId('hint').hidden=byId('paired').hidden=!paired
    players.forEach(p=>p.mode(which==='game'))
    playing(true)
  }
  mode(location.hash==='#game'?'game':location.hash==='#pair'?'pair':'original')
  for(const id of ['game','original','pair'])byId(id).onclick=()=>mode(id)
  compare.onchange=()=>{mode('pair');compare.blur()}
  byId('rig').onclick=()=>{
    showRig=!showRig
    dirty=true
    byId('rig').setAttribute('aria-pressed',String(showRig))
  }
  const step=(d:number)=>{
    playing(false)
    if(paired)progression=((Math.round(progression*64)+d+64)%64)/64
    else for(const p of players)p.step(d)
  }
  byId('reset').onclick=()=>{
    players.forEach(p=>p.reset())
    rigView.yaw=0;rigView.pitch=.076
    dirty=true
  }
  rate.onchange=()=>rate.blur()
  window.addEventListener('resize',()=>dirty=true)
  toggle.onclick=()=>playing(!active)
  byId('next').onclick=()=>step(1)
  byId('prev').onclick=()=>step(-1)
  window.addEventListener('keydown',e=>{
    if(e.target instanceof HTMLSelectElement)return
    if(e.code==='Space'){e.preventDefault();playing(!active)}
    if(e.target instanceof HTMLInputElement)return
    if(e.code==='ArrowRight')step(1)
    if(e.code==='ArrowLeft')step(-1)
  })
  let previous=performance.now()
  function loop(now:number){
    const dt=Math.max(0,Math.min(.09,(now-previous)/1000))
    previous=now
    if(active||dirty){
      if(paired&&active){
        const [id,,action]=pairMap[compare.selectedIndex]
        const duration=(id?hareActions:wolfActions)[action].seconds
        progression=(progression+dt*Number(rate.value)/duration)%1
      }
      for(const p of players)p.render(dt)
      dirty=false
    }
    requestAnimationFrame(loop)
  }
  loop(previous)
}
main()
