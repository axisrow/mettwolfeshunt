import {type Quality} from './landscape.ts'
import {Hunt, neutral} from './hunt.ts'
import {View} from './view.ts'
import {prepareMaps} from './assets.ts'
import {Forest} from './terrain.ts'
import {FieldAudio} from './audio.ts'
import {random,clamp,tau,bearing,delta} from './math.ts'

const el=<E extends HTMLElement=HTMLElement>(s:string)=>document.querySelector<E>(s)!
const button=(name:string)=>el<HTMLButtonElement>('[data-action="'+name+'"]')
const all=(s:string)=>Array.from(document.querySelectorAll<HTMLElement>(s))
const clock=(s:number)=>[Math.floor(s/60),s%60].map(n=>String(n).padStart(2,'0')).join(':')
const cover=el('#cover'),shade=el('#shade'),screen=el<HTMLCanvasElement>('#world')
const hud=el('#hud'),sound=new FieldAudio()
const slider=el<HTMLInputElement>('#volume'),option=el<HTMLSelectElement>('#quality')
const msg=el('#hint'),stamp=el('#time'),job=el('#job'),refresh=el('#scentBar i'),power=el('.bar i')
const signal=el('#signal'),arrow=el('#signal svg'),prompt=el('#bite')
const keys=new Set<string>()
let view:View|null=null,forest:Forest,round:Hunt|null=null
const defaultQuality:Quality=(navigator.hardwareConcurrency||8)<=4?'medium':'high'
let quality:Quality=defaultQuality,chosenQuality=false,popup='',previous='',loading=false,clockMs=0
let dragging=false,lastX=0,lastY=0
let played=0
let contextLost=false
let firstFrame=false
const version='sled.1'
function save(){
  try{localStorage.setItem(version,JSON.stringify({quality:chosenQuality?quality:undefined,volume:sound.level,muted:sound.muted}))}catch{}
}
try{
  const prefs=JSON.parse(localStorage.getItem(version)||'{}')
  if(['high','medium','low'].includes(prefs.quality)){quality=prefs.quality;chosenQuality=true}
  if(Number.isFinite(prefs.volume))sound.level=clamp(prefs.volume)
  sound.muted=prefs.muted===true
}catch{}
option.value=chosenQuality?quality:'auto'
function icon(name:string,symbol:string,title:string){
  const btn=button(name)
  btn.querySelector('use')!.setAttribute('href','#'+symbol)
  btn.setAttribute('aria-label',title)
  btn.title=title
}
function volume(){
  if(sound.level===0)sound.muted=true
  icon('sound',sound.muted?'muted':'sound',sound.muted?'Включить звук':'Отключить звук')
  slider.value=String(sound.muted?0:Math.round(sound.level*100))
  el('#level').textContent=slider.value+' %'
  sound.adjust()
}
volume()
slider.oninput=()=>{
  sound.level=+slider.value/100
  sound.muted=sound.level===0
  void sound.activate()
  volume()
  save()
}
option.onchange=()=>{
  chosenQuality=option.value!=='auto'
  quality=chosenQuality?option.value as Quality:view?.cpu?'low':defaultQuality
  view?.adjust(quality)
  save()
}
function ui(){
  const game=!!round
  const playing=round?.phase==='hunt'
  hud.hidden=!playing||!!popup||loading
  cover.hidden=game&&!loading
  el('#edge').hidden=!game||loading
  el('#loading').hidden=!loading
  el<HTMLButtonElement>('#start').disabled=loading
  el('#toolbar').hidden=!!popup||loading||round?.phase==='feeding'
  button('pause').hidden=!playing
  button('settings').hidden=!!playing
  shade.hidden=!popup
  shade.classList.toggle('result',popup==='result')
  for(const p of all('#shade>section'))p.hidden=p.id!==popup
  if(popup){
    const first=el('#'+popup).querySelector<HTMLElement>('button:not(.exit),select')
    first?.focus({preventScroll:true})
  }else if(document.activeElement instanceof HTMLElement)document.activeElement.blur()
  document.body.style.cursor=loading?'progress':''
}
function panel(p:string){
  keys.clear()
  dragging=false
  popup=p
  clockMs=performance.now()
  sound.paused=p==='paused'||p==='error'||(p==='settings'&&previous==='paused')||document.hidden
  sound.adjust()
  ui()
}
function gameOver(){
  if(!round)return
  const won=round.phase==='won'
  el('#finalTitle').textContent=won?'Добыча поймана':'Время вышло'
  el('#finalText').textContent=won?'Время охоты — '+clock(Math.ceil(round.elapsed))+' · Бросков — '+round.rushes:'Заяц ушёл. Прислушайтесь к шорохам и срежьте путь на повороте.'
  sound.update(null)
  panel('result')
}
function fail(err:unknown){
  loading=false
  console.error(err)
  el('#errorText').textContent=contextLost?'Браузер потерял графический контекст. Перезапустите игру.':'Проверьте поддержку WebGL 2 и аппаратное ускорение в браузере. Попробуйте обновить страницу.'
  panel('error')
}
function refreshHud(){
  if(!round)return
  const h=round
  const text=clock(Math.ceil(h.timeLeft-1e-8))
  if(stamp.textContent!==text)stamp.textContent=text
  el('#timer').classList.toggle('urgent',h.timeLeft<=30)
  const label=h.running?'Догоните зайца':h.gap<21?'Подберитесь ближе':'Найдите зайца'
  if(job.textContent!==label)job.textContent=label
  power.style.transform='scaleX('+h.stamina+')'
  power.style.backgroundColor=h.exhausted?'#f8885b':''
  el('#scentBar').classList.toggle('busy',h.scentDelay>0)
  refresh.style.transform='scaleX('+(1-h.scentDelay/5)+')'
  signal.hidden=h.sniff<=0
  if(h.sniff>0){
    const turn=delta(view!.angle,bearing(h.wolf,h.sensedAt))
    arrow.style.transform='rotate('+(turn-Math.PI/2)+'rad)'
    signal.style.opacity=String(Math.min(h.sniff*4,1))
  }
  prompt.hidden=!h.canStrike
  let hint=h.hintFor>0?h.nextHint:''
  if(Math.max(Math.abs(h.wolf.x),Math.abs(h.wolf.z))>139)hint='Край долины. Поверните назад'
  else if(!hint&&h.exhausted)hint='Сбавьте скорость, чтобы восстановить силы'
  else if(!hint&&h.elapsed>4&&h.elapsed<10&&!h.running&&!h.scentDelay&&h.gap>20)hint='Нажмите E, чтобы взять след'
  else if(!hint&&h.running&&h.escape<2&&!h.rushes&&!h.sprinting&&h.gap>5)hint='Удерживайте Shift, чтобы ускориться'
  else if(!hint&&h.elapsed>20&&h.sniff===0&&h.gap>42&&h.elapsed%15<3)hint='Нажмите E, чтобы снова взять след'
  if(msg.textContent!==hint)msg.textContent=hint
  msg.hidden=!hint||h.canStrike
}
function redraw(){
  if(round&&view){
    view.draw(round,0)
    refreshHud()
  }
}
async function start(){
  if(loading||contextLost)return
  unfocused=false
  loading=true
  keys.clear()
  popup=''
  ui()
  sound.reset()
  void sound.activate()
  try{
    const seed=1+Math.floor(Math.random()*0x3fffffff)+played++
    await new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))
    if(!view){
      await prepareMaps()
      // A software-only WebGL context is common on VMs without a GPU.
      // Keep high detail on the target gaming PC and respect manual choices.
      if(!chosenQuality){
        const probe=document.createElement('canvas').getContext('webgl2',{powerPreference:'high-performance'})
        const info=probe?.getExtension('WEBGL_debug_renderer_info')
        if(probe&&info&&/swiftshader|llvmpipe|software renderer/i.test(probe.getParameter(info.UNMASKED_RENDERER_WEBGL))){
          quality='low'
        }
        probe?.getExtension('WEBGL_lose_context')?.loseContext()
      }
      forest=new Forest()
      view=new View(screen,forest,quality)
    }
    const h=new Hunt(forest,seed)
    round=h
    h.landed=p=>{
      view!.sky.paw(p,p.kind==='hare'?h.hare.speed:h.wolf.speed)
      sound.step(h,p)
    }
    h.signal=s=>sound.signal(h,s)
    view.restart()
    redraw()
    // Shader compilation and texture upload belong to loading time.
    await new Promise<void>(r=>requestAnimationFrame(()=>r()))
    loading=false
    clockMs=performance.now()
    firstFrame=true
    ui()
    if(document.hidden||unfocused)pause()
  }catch(e){fail(e)}
}
function menu(){
  round=null
  panel('')
  sound.update(null)
}
function pause(){
  if(round&&!popup&&!loading&&(round.phase==='hunt'||round.phase==='feeding')) panel('paused')
}
function resume(){
  panel('')
  redraw()
}
function back(){
  if(popup==='settings')panel(previous)
  else if(popup==='paused')resume()
  else if(popup==='result')menu()
  else pause()
}
async function perform(action:string){
  if(loading)return
  switch(action){
    case 'start':case 'restart':await start();break
    case 'pause':pause();break
    case 'resume':resume();break
    case 'menu':menu();break
    case 'reload':location.reload();break
    case 'settings':
      previous=popup
      panel('settings')
      break
    case 'back':back();break
    case 'sound':
      sound.muted=!sound.muted
      if(!sound.muted){
        if(!sound.level)sound.level=.7
        void sound.activate()
      }
      volume()
      save()
      break
    case 'fullscreen':
      try{
        if(!document.fullscreenElement)await document.documentElement.requestFullscreen()
        else await document.exitFullscreen()
      }catch{button('fullscreen').hidden=true}
      break
  }
}
for(const btn of all('[data-action]'))btn.onclick=()=>void perform(btn.dataset.action!)
document.addEventListener('fullscreenchange',()=>icon('fullscreen',document.fullscreenElement?'shrink':'expand',document.fullscreenElement?'Выйти из полноэкранного режима':'На весь экран'))
if(!document.fullscreenEnabled)button('fullscreen').hidden=true
shade.addEventListener('click',e=>{if(e.target===shade&&popup==='settings')back()})
window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey||loading)return
  if(e.code==='Escape'){
    e.preventDefault()
    if(!e.repeat)back()
    return
  }
  if(popup){
    if(e.code==='Tab'){
      const items=all('#'+popup+' button,#'+popup+' select,#'+popup+' input')
      const id=items.indexOf(document.activeElement as HTMLElement)
      items[(id+(e.shiftKey?-1:1)+items.length)%items.length]?.focus()
      e.preventDefault()
    }
    return
  }
  if(!round){
    if(e.code==='Enter'&&document.activeElement===document.body&&!e.repeat)void start()
    return
  }
  const code=e.code
  if(code==='KeyF'&&!e.repeat){void perform('fullscreen');return}
  if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyW','KeyS','KeyA','KeyD','ShiftLeft','ShiftRight','KeyE','Space'].includes(code))return
  if(document.activeElement instanceof HTMLButtonElement&&code==='Space'&&document.activeElement.matches(':focus-visible'))return
  e.preventDefault()
  if(e.repeat||keys.has(code))return
  keys.add(code)
  if(code==='Space')round.attack()
  if(code==='KeyE')round.smell()
})
window.addEventListener('keyup',e=>keys.delete(e.code))
let unfocused=false
window.addEventListener('blur',()=>{unfocused=true;pause()})
window.addEventListener('focus',()=>{unfocused=false})
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)pause()
  sound.paused=document.hidden||popup==='paused'||popup==='error'||(popup==='settings'&&previous==='paused')
  sound.adjust()
})
window.addEventListener('resize',()=>{view?.resize();redraw();reseed()})
screen.addEventListener('webglcontextlost',event=>{
  event.preventDefault()
  contextLost=true
  fail('WebGL context lost')
})
screen.addEventListener('pointerdown',e=>{
  if(!view||popup)return
  dragging=true
  lastX=e.clientX
  lastY=e.clientY
  screen.setPointerCapture(e.pointerId)
})
screen.addEventListener('pointermove',e=>{
  if(!view||!dragging)return
  view.orbit+=(lastX-e.clientX)*.006
  view.pitch=clamp(view.pitch+(e.clientY-lastY)*.005,-.69,1.76)
  view.retain=1.2
  lastX=e.clientX
  lastY=e.clientY
})
screen.addEventListener('lostpointercapture',()=>{dragging=false})
screen.addEventListener('wheel',e=>{
  if(view)view.zoom=clamp(view.zoom+e.deltaY*.002,-.54,2.4)
},{passive:true})

const snow=el<HTMLCanvasElement>('#flakes')
const ctx=snow.getContext('2d')!
const rnd=random(9856),flakes=Array.from({length:162},()=>[rnd(),rnd(),rnd(),rnd()])
function reseed(){
  snow.width=innerWidth
  snow.height=innerHeight
}
reseed()
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
function drift(seconds:number){
  const w=snow.width,h=snow.height
  ctx.clearRect(0,0,w,h)
  for(const [x,y,a,b] of flakes){
    ctx.beginPath()
    const size=.38+b**3*1.94
    ctx.arc((x*w+Math.sin(seconds*.68+x*20)*12+seconds*(9+6*a))%(w+12)-5,(y*h+seconds*(7+24*b))%(h+5),size,0,tau)
    ctx.fillStyle='rgba(233,246,255,'+(.11+.58*a*a)+')'
    ctx.fill()
  }
}
drift(0)
let lastSnow=0
function frame(now:number){
  requestAnimationFrame(frame)
  if(document.hidden||popup||contextLost||loading)return
  const dt=Math.max(0,(now-clockMs)/1000)
  clockMs=now
  if(!round||!view){
    if(!reduced&&now-lastSnow>32){lastSnow=now;drift(now*.001)}
    return
  }
  const h=round
  const k=neutral()
  k.up=keys.has('ArrowUp')||keys.has('KeyW')
  k.down=keys.has('ArrowDown')||keys.has('KeyS')
  k.left=keys.has('ArrowLeft')||keys.has('KeyA')
  k.right=keys.has('ArrowRight')||keys.has('KeyD')
  k.sprint=keys.has('ShiftLeft')||keys.has('ShiftRight')
  const elapsed=firstFrame?0:Math.min(dt,181)
  firstFrame=false
  if(dragging)view.retain=1
  const steps=Math.ceil(elapsed*90)
  for(let i=0;i<steps;i++)h.step(elapsed/steps,k)
  if(h.phase==='lost'||h.phase==='won'){gameOver();return}
  if(h.phase==='feeding'&&!hud.hidden)ui()
  if(h.phase==='hunt')refreshHud()
  sound.update(h)
  view.draw(h,Math.min(dt,.35))
}
ui()
requestAnimationFrame(frame)
