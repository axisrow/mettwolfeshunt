import {type Quality} from './landscape.ts'
import type {Hunt,View,Forest} from './engine.ts'
import {prepareGame,prefetch,streamSurfaces} from './loading.ts'
import {FieldAudio} from './audio.ts'
import {FrameMeter} from './timing.ts'
import {random,clamp,tau,bearing,delta} from './math.ts'
import {levelNames,preyKinds,type Difficulty,type PreyKind} from './fauna.ts'
import {t,readLanguage,setLanguage,translate,prey,preyObject,type Language} from './i18n.ts'

const el=<E extends HTMLElement=HTMLElement>(s:string)=>document.querySelector<E>(s)!
const button=(name:string)=>el<HTMLButtonElement>('[data-action="'+name+'"]')
const all=<E extends HTMLElement=HTMLElement>(s:string)=>Array.from(document.querySelectorAll<E>(s))
const clock=(s:number)=>[Math.floor(s/60),s%60].map(n=>String(n).padStart(2,'0')).join(':')
const cover=el('#cover'),shade=el('#shade'),screen=el<HTMLCanvasElement>('#world')
const hud=el('#hud'),sound=new FieldAudio()
const slider=el<HTMLInputElement>('#volume'),option=el<HTMLSelectElement>('#quality'),picker=el<HTMLSelectElement>('#language')
const meter=new FrameMeter(),frameInfo=el('#frameInfo')
const msg=el('#hint'),stamp=el('#time'),job=el('#job'),refresh=el('#scentBar i'),power=el('.bar i')
const signal=el('#signal'),arrow=el('#signal svg'),prompt=el('#bite')
const pin=el('#pin'),distance=el('#distance'),chevron=el('#pin svg'),slow=el('#slow'),factor=el('#slow b')
const course=el('#course'),compass=el('#compass svg'),command=el('#command'),action=el('#action'),bar=el('#closing i')
const notes={
  easy:'Держите ↑ для погони. Пробел по сигналу.',
  normal:'Обычный темп и сигнал для прыжка',
  hard:'Скорость +24% · без подсказок к прыжку'
}
const modes={easy:'Лёгкий режим',normal:'Обычный режим',hard:'Сложный режим'}
// Touch devices name their on-screen controls instead of keys.
const touchHints:Record<string,string>={
  'Нажмите E, чтобы взять след':'Нажмите «Чутьё», чтобы взять след',
  'Удерживайте Shift, чтобы ускориться':'Нажмите «Спринт», чтобы ускориться',
  'Нажмите E, чтобы снова взять след':'Нажмите «Чутьё», чтобы снова взять след',
  'Промах · Держите ↑':'Промах · Стик вверх'
}
let difficulty:Difficulty='easy'
let lang:Language='ru'
let preference:PreyKind|'auto'='auto'
// The ordinary choice that was shown before the opossum was picked.
let regular:PreyKind|'auto'='auto'
const keys=new Set<string>()
let view:View|null=null,forest:Forest,round:Hunt|null=null
let engine:typeof import('./engine.ts')
const coarse=matchMedia('(pointer:coarse)').matches
let touch=coarse||navigator.maxTouchPoints>0&&!matchMedia('(hover:hover)').matches
let pad:InstanceType<typeof engine.TouchControls>|undefined
const limited=(navigator.hardwareConcurrency||6)<=4||((navigator as Navigator&{deviceMemory?:number}).deviceMemory??8)<=4
const defaultQuality:Quality=touch?limited?'low':'medium':
  (navigator.hardwareConcurrency||8)<=4?'medium':'high'
let quality:Quality=defaultQuality,chosenQuality=false,popup='',previous='',loading=false,clockMs=0
const fingers=new Map<number,{x:number,y:number}>()
let played=0
let contextLost=false
let firstFrame=false
const version='sled.1'
function save(){
  // The opossum is chosen for one hunt only. It is never remembered.
  try{localStorage.setItem(version,JSON.stringify({quality:chosenQuality?quality:undefined,volume:sound.level,muted:sound.muted,difficulty,preference:preference==='opossum'?regular:preference,lang}))}catch{}
}
try{
  const prefs=JSON.parse(localStorage.getItem(version)||'{}')
  if(['high','medium','low'].includes(prefs.quality)){quality=prefs.quality;chosenQuality=true}
  if(Number.isFinite(prefs.volume))sound.level=clamp(prefs.volume)
  if(Object.hasOwn(levelNames,prefs.difficulty))difficulty=prefs.difficulty
  if(preyKinds.includes(prefs.preference))preference=prefs.preference
  regular=preference
  sound.muted=prefs.muted===true
  lang=readLanguage(prefs.lang)
}catch{}
// The build hides the interface until the stored language has been applied, so that
// no text is ever shown in another language first. This runs before any text is changed.
setLanguage(lang)
document.documentElement.classList.remove('pending')
/** Menu text that follows the settings rather than the hunt. */
function coverText(){
  for(const btn of all('[data-level]'))btn.setAttribute('aria-pressed',String(btn.dataset.level===difficulty))
  el('#modeInfo').textContent=t(touch&&difficulty==='easy'?'Стик вверх. Прыжок по сигналу.':notes[difficulty])
  el('#targetName').textContent=preference==='auto'?t('Любая цель'):prey(preference)
  if(touch)screen.setAttribute('aria-label',t('Зимняя тайга. Управляйте волком стиком слева.'))
}
function choose(kind:PreyKind|'auto'){
  if(round){
    if(round.phase!=='hunt'||round.lunge)return
    round.pick(kind==='auto'?round.closest():kind,kind!=='auto')
  }else{
    // The opossum starts a separate hunt. It is picked here, by the card
    // alone, and the ordinary choice underneath is what the menu returns to.
    if(kind!=='opossum')regular=kind
    preference=kind
    coverText()
    save()
  }
  if(popup==='guide')back()
}
function enableTouch(){
  touch=true
  document.documentElement.classList.add('touch')
  if(view&&!pad){
    pad=new engine.TouchControls(()=>hud.hidden||round?.phase!=='hunt'?null:round)
    // The controls arrive with the forest, after the markup was translated.
    for(const node of all('#stick,#sprint,#jump'))translate(node)
  }
  coverText()
}
if(touch)enableTouch()
else{
  coverText()
  // A hybrid laptop may report the mouse as its primary pointer.
  document.addEventListener('pointerdown',e=>{
    if(!touch&&e.pointerType==='touch')enableTouch()
  },true)
}
for(const btn of all('[data-level]'))btn.onclick=()=>{
  if(loading||round)return
  difficulty=btn.dataset.level as Difficulty
  coverText()
  save()
}
for(const btn of all('[data-animal]'))btn.onclick=()=>choose(btn.dataset.animal as typeof preference)
// The ordinary quarry is a tape. Arrows appear once it holds more cards than
// fit, each moves it by one card, and they grey out at either end.
const tape=el('.tape'),arrows=all<HTMLButtonElement>('.ribbon>.round')
function ribbon(){
  const end=tape.scrollWidth-tape.clientWidth
  for(const btn of arrows){
    btn.hidden=end<2
    btn.disabled=+btn.dataset.step!<0?tape.scrollLeft<2:tape.scrollLeft>end-2
  }
}
for(const btn of arrows)btn.onclick=()=>{
  // Neighbouring cards lie one card and one gap apart.
  const [first,second]=tape.children as HTMLCollectionOf<HTMLElement>
  tape.scrollBy({left:+btn.dataset.step!*(second.offsetLeft-first.offsetLeft),behavior:reduced?'auto':'smooth'})
}
tape.onscroll=ribbon
option.value=chosenQuality?quality:'auto'
picker.value=lang
picker.onchange=()=>{
  lang=readLanguage(picker.value)
  save()
  setLanguage(lang)
  coverText()
  volume()
  fullscreenIcon()
}
function icon(name:string,symbol:string,title:string){
  const btn=button(name)
  btn.querySelector('use')!.setAttribute('href','#'+symbol)
  btn.setAttribute('aria-label',title)
  btn.title=title
}
function volume(){
  if(sound.level===0)sound.muted=true
  icon('sound',sound.muted?'muted':'sound',t(sound.muted?'Включить звук':'Отключить звук'))
  slider.value=String(sound.muted?0:Math.round(sound.level*100))
  el('#level').textContent=slider.value+t(' %')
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
function showStats(){
  frameInfo.hidden=!view||!round
  if(frameInfo.hidden)return
  const level=t({high:'Высокая',medium:'Средняя',low:'Низкая'}[quality])
  const rate=meter.fps
  const fps=rate===undefined?'':rate<1?' · <1 FPS':' · '+Math.round(rate)+' FPS'
  frameInfo.textContent=level+' · '+screen.width+' × '+screen.height+fps
}
option.onchange=()=>{
  const last=quality
  chosenQuality=option.value!=='auto'
  quality=chosenQuality?option.value as Quality:view?.cpu?'low':defaultQuality
  if(last!==quality){
    meter.reset()
    view?.adjust(quality)
  }
  showStats()
  if(view&&quality!=='low')streamSurfaces()
  save()
}
function ui(){
  const game=!!round
  const playing=round?.phase==='hunt'
  hud.hidden=!playing||!!popup||loading
  if(hud.hidden){
    pad?.reset()
    fingers.clear()
  }
  cover.hidden=game&&!loading
  el('#edge').hidden=!game||loading
  el('#loading').hidden=!loading
  el('#launch').toggleAttribute('data-loading',loading)
  el('#levels').inert=loading
  button('start').disabled=loading
  el<HTMLButtonElement>('#launch .targetChoice').disabled=loading
  el('#toolbar').hidden=!!popup||loading||round?.phase==='feeding'
  button('pause').hidden=!playing
  button('settings').hidden=!!playing
  // Its native list would leave the hunt running underneath.
  picker.hidden=!!playing
  shade.hidden=!popup
  shade.classList.toggle('result',popup==='result')
  for(const p of all('#shade>section'))p.hidden=p.id!==popup
  if(popup==='settings'){
    showStats()
    el<HTMLDetailsElement>('#sources').open=false
    el('#settings').scrollTop=0
  }
  if(popup==='paused'&&round){
    el('#pauseNote').textContent=t(modes[difficulty])+' · '+prey(round.target)
    el('#paused [data-action=guide]').hidden=!playing||!!round.lunge
  }
  if(popup==='guide'){
    // A separate hunt offers the opossum alone, always as the chosen one.
    const alone=!!round&&round.kinds.length<2
    const which=alone?'opossum':round?round.pinned?round.target:'auto':preference
    el('#guide>p').hidden=alone
    for(const btn of all('[data-animal]')){
      const kind=btn.dataset.animal
      btn.hidden=!!round&&(alone?kind!=='opossum':kind==='opossum')
      btn.setAttribute('aria-pressed',String(kind===which))
      // A chosen card that the tape has scrolled past comes back into view.
      if(kind===which&&btn.parentElement===tape)tape.scrollLeft=btn.offsetLeft-tape.offsetLeft
    }
    ribbon()
  }
  if(popup){
    const first=el('#'+popup).querySelector<HTMLElement>(
      popup==='settings'?'select':popup==='guide'?'[data-animal][aria-pressed=true]':'button:not(.exit,[hidden])')
    first?.focus({preventScroll:true})
  }else if(document.activeElement instanceof HTMLElement)document.activeElement.blur()
  document.body.style.cursor=loading?'progress':''
}
function waiting(){
  return popup==='paused'||popup==='error'||!!round&&(popup==='guide'||popup==='settings')||document.hidden
}
function panel(p:string){
  meter.pause()
  keys.clear()
  popup=p
  clockMs=performance.now()
  sound.paused=waiting()
  sound.adjust()
  ui()
}
function gameOver(){
  if(!round)return
  const won=round.phase==='won'
  el('#finalTitle').textContent=t(won?'Добыча поймана':'Время вышло')
  el('#finalText').textContent=won?prey(round.target)+' · '+clock(Math.ceil(round.elapsed))+' · '+t('Прыжков — {n}',{n:round.rushes}):t('Добыча ушла. Попробуйте срезать путь на повороте.')
  sound.update(null)
  panel('result')
}
function fail(err:unknown,network=false){
  loading=false
  if(network)console.warn(err)
  else console.error(err)
  button('retry').hidden=el('#error [data-action=menu]').hidden=!network
  button('reload').hidden=network
  el('#errorTitle').textContent=t(network?'Загрузка прервалась':'Не удалось запустить игру')
  el('#errorText').textContent=t(network?'Не удалось загрузить часть файлов. Проверьте соединение и повторите попытку.':
    contextLost?'Браузер потерял графический контекст. Перезапустите игру.':'Проверьте поддержку WebGL 2 и аппаратное ускорение в браузере. Попробуйте обновить страницу.')
  panel('error')
}
const decimal=()=>lang==='ru'?',':'.'
const metres=(n:number)=>(n<10?n.toFixed(1).replace('.',decimal()):Math.round(n))+t(' м')
function guidance(h:Hunt,ready:boolean){
  const easy=h.difficulty==='easy'
  pin.hidden=!easy
  course.hidden=!easy||ready||h.lunge>0
  slow.hidden=!easy||h.timeScale>=.98
  if(!easy||!view)return
  if(!slow.hidden)factor.textContent='×'+h.timeScale.toFixed(2).replace('.',decimal())
  const point=view.marker(h)
  const turn=delta(view.angle,bearing(h.wolf,h.quarry))
  const x=(point.x+1)*innerWidth*.5,y=(1-point.y)*innerHeight*.5
  const off=point.z>1||point.z< -1||x<53||x>innerWidth-53||y<0||y>innerHeight
  const right=turn>0
  pin.classList.toggle('ready',ready)
  pin.classList.toggle('out',off)
  pin.classList.toggle('right',off&&right)
  if(touch)pin.classList.toggle('flank',off||Math.abs(x-innerWidth*.5)>innerWidth*.16)
  pin.style.setProperty('--pin-x',(off?(right?innerWidth-72:72):clamp(x,53,innerWidth-53))+'px')
  // CSS reserves the space occupied by the HUD for this orientation.
  // Stay independent of synchronous layout reads in the render loop.
  pin.style.setProperty('--pin-y',(off?innerHeight*.45:Math.min(y,innerHeight*.74))+'px')
  chevron.style.transform=off?'rotate('+(right?-90:90)+'deg)':''
  distance.textContent=metres(h.gap)
  if(course.hidden)return
  const route=h.direction
  const heading=delta(h.wolf.yaw,route.heading)
  const gap=h.toJump
  const detour=route.detour
  const forward=pad?.forward||keys.has('ArrowUp')||keys.has('KeyW')
  const blocked=h.obstruction??(detour&&h.gap<8?detour.kind:null)
  const steering=Math.abs(heading)>.38
  compass.style.transform='rotate('+heading+'rad)'
  const close=gap<.05
  let next=forward?'Держите ↑':'Удерживайте ↑'
  if(steering&&forward)next=heading>0?'Правее →':'← Левее'
  if(forward&&!steering&&gap<1.6)next='Приготовьтесь'
  if(detour&&forward&&!blocked&&Math.abs(heading)>.1)next=heading>0?'Обход справа':'Обход слева'
  if(blocked)next='Держите ↑'
  if(h.cooldown>0&&!blocked)next='Промах · Держите ↑'
  else if(h.exhausted&&!blocked)next='Сбавьте скорость'
  if(touch&&next.includes('↑'))next=!forward?'Стик вверх':h.cooldown>0?'Промах · Стик вверх':'Держите стик вверх'
  let title='До прыжка {n}'
  if(blocked)title=blocked==='rock'?'Обойдите камень':'Обойдите ель'
  else if(h.cooldown>0)title='Передышка'
  else if(close)title=steering?'Поверните к цели':'Ещё ближе'
  title=t(title,{n:metres(Math.max(gap,.1))})
  next=t(next)
  if(command.textContent!==title)command.textContent=title
  if(action.textContent!==next)action.textContent=next
  bar.style.transform='scaleX('+(h.cooldown>0?clamp(1-h.cooldown/.74):blocked?0:clamp(1-gap/16,.04,.97))+')'
}
function refreshHud(){
  if(!round)return
  const h=round
  const text=clock(Math.ceil(h.timeLeft-1e-8))
  if(stamp.textContent!==text)stamp.textContent=text
  el('#timer').classList.toggle('urgent',h.timeLeft<=30)
  const label=t(h.running?'Догоните {prey}':h.gap<21?'Выследите {prey}':'Найдите {prey}',{prey:preyObject(h.target)})
  if(job.textContent!==label){
    job.textContent=label
    el('#objective').setAttribute('aria-label',t('{label}. Сменить цель',{label}))
  }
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
  const ready=h.difficulty!=='hard'&&h.canStrike
  prompt.hidden=!ready
  pad?.update(h,ready)
  guidance(h,ready)
  let hint=h.hintFor>0?h.nextHint:''
  if(Math.max(Math.abs(h.wolf.x),Math.abs(h.wolf.z))>139)hint='Край долины. Поверните назад'
  else if(!hint&&h.exhausted&&h.difficulty!=='easy')hint='Сбавьте скорость, чтобы восстановить силы'
  else if(!hint&&h.difficulty==='normal'){
    if(h.elapsed>4&&h.elapsed<10&&!h.running&&!h.scentDelay&&h.gap>20)hint='Нажмите E, чтобы взять след'
    else if(h.running&&h.escape<2&&!h.rushes&&!h.sprinting&&h.gap>5)hint='Удерживайте Shift, чтобы ускориться'
    else if(h.elapsed>20&&h.sniff===0&&h.gap>42&&h.elapsed%15<3)hint='Нажмите E, чтобы снова взять след'
  }
  // A touch device names its on-screen controls instead of keys.
  hint=hint?t(touch?touchHints[hint]??hint:hint,{prey:h.hintPrey&&prey(h.hintPrey)}):''
  if(msg.textContent!==hint)msg.textContent=hint
  msg.hidden=!hint||ready||h.lunge>0||!course.hidden
}
function redraw(){
  if(round&&view){
    view.draw(round,0)
    refreshHud()
  }
}
const stage=el('#stage'),progress=el<HTMLProgressElement>('#progress'),percent=el('#percent')
function showProgress(value:number){
  if(value===progress.value&&percent.textContent)return
  progress.value=value
  percent.textContent=value<100?value+t(' %'):''
  const label=t(value<100?'Загружаем игру…':'Готовим текстуры…')
  if(stage.textContent!==label)stage.textContent=label
}
const paint=()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))
async function start(){
  if(loading||contextLost)return
  unfocused=false
  loading=true
  keys.clear()
  popup=''
  if(view)stage.textContent=t('Готовим охоту…')
  ui()
  sound.reset()
  try{
    const seed=1+Math.floor(Math.random()*0x3fffffff)+played++
    void sound.activate().catch(()=>{})
    if(!view){
      try{
        engine=await prepareGame(showProgress)
      }catch(err){
        fail(err,!!window.gameFiles)
        return
      }
      stage.textContent=t('Готовим лес и зверей…')
      await paint()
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
      forest=new engine.Forest()
      view=new engine.View(screen,forest,quality,touch)
      if(touch)enableTouch()
      stage.textContent=t('Готовим первый кадр…')
      await paint()
    }else await paint()
    if(contextLost)return
    const h=new engine.Hunt(forest,seed,difficulty,preference==='opossum'?['opossum']:undefined)
    if(preference!=='auto')h.pick(preference,true,false)
    el('#modeLabel').textContent=t(modes[difficulty])
    round=h
    h.landed=p=>{
      const body=p.kind==='wolf'?h.wolf:h.animals[p.kind]
      if(Math.hypot(p.x-h.wolf.x,p.z-h.wolf.z)<22)view!.sky.paw(p,body.speed,body.turn)
      sound.step(h,p)
    }
    h.signal=s=>sound.signal(h,s)
    view.restart()
    meter.reset()
    redraw()
    // Shader compilation and texture upload belong to loading time.
    await new Promise<void>(r=>requestAnimationFrame(()=>r()))
    if(contextLost)return
    loading=false
    clockMs=performance.now()
    firstFrame=true
    ui()
    if(document.hidden||unfocused)pause()
    // Let shader compilation and the first paint finish before starting
    // idle-timeout clocks for the optional detail layers.
    if(quality!=='low')streamSurfaces()
  }catch(e){fail(e)}
}
function menu(){
  // Leaving the separate hunt puts the ordinary choice back, unchanged.
  if(preference==='opossum')preference=regular
  coverText()
  save()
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
  if(popup==='settings'||popup==='guide'){
    if(!previous&&round)resume()
    else panel(previous)
  }
  else if(popup==='paused')resume()
  else if(popup==='result')menu()
  else pause()
}
async function perform(action:string){
  if(loading)return
  switch(action){
    case 'start':case 'retry':case 'restart':await start();break
    case 'pause':pause();break
    case 'resume':resume();break
    case 'menu':menu();break
    case 'reload':location.reload();break
    case 'guide':
      if(round&&(round.phase!=='hunt'||round.lunge))break
      previous=popup
      panel('guide')
      break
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
// The button names the state it leads to. It is set again on every change of
// screen or language: a switch restores the markup's tooltip, which is wrong in full screen.
function fullscreenIcon(){
  icon('fullscreen',document.fullscreenElement?'shrink':'expand',t(document.fullscreenElement?'Выйти из полноэкранного режима':'На весь экран'))
}
document.addEventListener('fullscreenchange',fullscreenIcon)
if(!document.fullscreenEnabled)button('fullscreen').hidden=true
shade.addEventListener('click',e=>{if(e.target===shade&&(popup==='settings'||popup==='guide'))back()})
window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey||loading)return
  if(e.code==='Escape'){
    e.preventDefault()
    if(!e.repeat)back()
    return
  }
  if(popup){
    if(popup==='guide'&&/^Digit[0-4]$/.test(e.code)&&!e.repeat){
      e.preventDefault()
      choose(preyKinds[Number(e.code[5])-1]??'auto')
      return
    }
    if(e.code==='Tab'){
      const items=all('#'+popup+' :is(button,input,select,a,summary):not([hidden],[disabled])')
        .filter(x=>x.getClientRects().length&&(x.tagName==='SUMMARY'||!x.closest('details:not([open])')))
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
  if(code==='Tab'||/^Digit[0-4]$/.test(code)){
    e.preventDefault()
    if(!e.repeat){
      if(code==='Tab')round.cycleTarget()
      else choose(preyKinds[Number(code[5])-1]??'auto')
    }
    return
  }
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
  sound.paused=waiting()
  sound.adjust()
})
window.addEventListener('resize',()=>{
  fingers.clear()
  pad?.reset()
  view?.resize()
  meter.reset()
  if(popup==='settings')showStats()
  if(popup==='guide')ribbon()
  redraw()
  reseed()
})
screen.addEventListener('webglcontextlost',event=>{
  event.preventDefault()
  contextLost=true
  fail('WebGL context lost')
})
screen.addEventListener('pointerdown',e=>{
  if(!view||hud.hidden||fingers.size===2||e.button!==0)return
  screen.setPointerCapture(e.pointerId)
  fingers.set(e.pointerId,{x:e.clientX,y:e.clientY})
})
screen.addEventListener('pointermove',e=>{
  const p=fingers.get(e.pointerId)
  if(!view||!p)return
  if(fingers.size===2){
    const other=Array.from(fingers.values()).find(q=>q!==p)!
    const before=Math.hypot(p.x-other.x,p.y-other.y)
    const after=Math.hypot(e.clientX-other.x,e.clientY-other.y)
    view.zoom=clamp(view.zoom+(before-after)*.009,-.54,2.4)
  }else{
    view.orbit+=(p.x-e.clientX)*.006
    view.pitch=clamp(view.pitch+(e.clientY-p.y)*.005,-.69,1.76)
  }
  view.retain=1.2
  p.x=e.clientX
  p.y=e.clientY
})
for(const name of ['pointerup','pointercancel','lostpointercapture'] as const)
  screen.addEventListener(name,e=>fingers.delete(e.pointerId))
screen.oncontextmenu=e=>{if(touch)e.preventDefault()}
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
  const k=engine.neutral()
  k.up=keys.has('ArrowUp')||keys.has('KeyW')
  k.down=keys.has('ArrowDown')||keys.has('KeyS')
  k.left=keys.has('ArrowLeft')||keys.has('KeyA')
  k.right=keys.has('ArrowRight')||keys.has('KeyD')
  k.sprint=keys.has('ShiftLeft')||keys.has('ShiftRight')
  pad?.apply(k)
  const elapsed=firstFrame?0:Math.min(dt,181)
  firstFrame=false
  if(fingers.size)view.retain=1
  const steps=Math.ceil(elapsed*90*Math.max(1,h.timeScale))
  for(let i=0;i<steps;i++)h.step(elapsed/steps,k)
  if(h.phase==='lost'||h.phase==='won'){gameOver();return}
  if(h.phase==='feeding'&&!hud.hidden)ui()
  sound.update(h)
  view.draw(h,Math.min(dt,.35))
  if(h.phase==='hunt'){
    meter.frame(now)
    if(touch&&!chosenQuality&&quality==='medium'&&h.gap>12&&!h.lunge&&meter.sustainedSlowdown){
      quality='low'
      view.adjust(quality)
      meter.reset()
    }
    refreshHud()
  }
}
ui()
requestAnimationFrame(frame)
prefetch()
