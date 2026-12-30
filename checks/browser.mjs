/** Exercise the assembled HTML without network access or changes to its code.
 * Drive the browser's animation clock in steps so a software GPU can run a
 * three-minute scenario without losing time to shader compilation or I/O. */
import assert from 'node:assert/strict'
import {readFileSync,existsSync,mkdirSync} from 'node:fs'
import {chromium} from '@playwright/test'
import {Forest} from '../src/terrain.ts'
import {Hunt,neutral} from '../src/hunt.ts'
import {delta,bearing} from '../src/math.ts'

const angle=process.env.EGL?['--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--ozone-platform=headless']:[]
const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),
  args:['--enable-unsafe-swiftshader',...angle]
})
const out='work/browser'
mkdirSync(out,{recursive:true})
const quality=process.env.CHECK_QUALITY||'low'
assert.ok(['low','medium','high','auto'].includes(quality))
const errors=[], network=[]
const p=await browser.newPage({viewport:quality==='high'?{width:896,height:504}:{width:1176,height:690}})
p.setDefaultTimeout(180000)
p.on('pageerror',err=>errors.push(String(err)))
p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-800))})
p.on('request',req=>{if(!req.url().startsWith('data:')&&!req.url().startsWith('blob:'))network.push(req.url())})
await p.context().setOffline(true)
const check=async (q)=>p.locator(q).isVisible()
const content=async q=>(await p.locator(q).textContent())?.trim()
const select=async q=>p.locator(q).first().evaluate(e=>e.click())
const tick=ms=>p.evaluate(ms=>window.frameTest(ms),ms)
// A viewport change and delivery of its resize event are separate in CDP.
// Wait for the game's listener to finish resetting the display and FPS
// sample before advancing a manually stepped clock.
async function resize(size){
  await p.evaluate(()=>{window.resized=new Promise(resolve=>{
    window.addEventListener('resize',()=>resolve(),{once:true})
  })})
  await p.setViewportSize(size)
  await p.evaluate(()=>window.resized)
}
async function snap(key){
  const prefix=quality==='low'?'':quality+'-'
  await p.screenshot({path:out+'/'+prefix+key+'.jpg',quality:94})
}
async function checkCourse(){
  const issues=await p.evaluate(()=>{
    const hud=['#objective','#timer','#strength','#scentBar','#toolbar','#course','#bite','#pin','#slow','#signal']
    const nodes=hud.map(s=>document.querySelector(s)).filter(e=>e.getClientRects().length)
    const result=[]
    for(let i=0;i<nodes.length;i++){
      const el=nodes[i],a=el.getBoundingClientRect()
      if(a.left<0||a.right>innerWidth||a.top<0||a.bottom>innerHeight||el.scrollWidth>el.clientWidth+1)
        result.push(el.id+' clipped')
      for(const other of nodes.slice(0,i)){
        const b=other.getBoundingClientRect()
        if(a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top)
          result.push([el.id,other.id])
      }
    }
    return result
  })
  assert.deepEqual(issues,[],JSON.stringify(p.viewportSize()))
}
async function loadRound(){
  // Texture decoding and painting each preparation stage may take different
  // numbers of frames. Step only requested paints, without advancing gameplay.
  for(let i=0;i<12&&!await check('#hud');i++){
    await p.waitForFunction(()=>window.waitingForDraw()||!document.querySelector('#error').hidden,undefined,{polling:100})
    if(await check('#error'))throw new Error('WebGL initialization failed. '+errors.join('\n'))
    await tick(17)
  }
  assert.ok(await check('#hud'))
  await tick(16)
  assert.equal(await content('#time'),'03:00')
}
// Simulate a player looking at the target periodically. There is no hook into
// the game instance. This separate simulation only determines keyboard input.
function pursuit(seed,period){
  const h=new Hunt(new Forest(),seed,'easy'),events=[]
  const n=Math.ceil(period*.09)
  for(let i=0;i<500&&h.phase==='hunt';i++){
    const a=delta(h.wolf.yaw,bearing(h.wolf,h.quarry))
    const k={...neutral(),up:Math.abs(a)<1,sprint:h.gap<9||h.running,left:a<-.055,right:a>.055}
    const strike=h.canStrike&&h.gap<2.8
    if(strike)h.attack()
    events.push({k,strike,gap:h.gap})
    for(let j=0;j<n;j++)h.step(period/1000/n,k)
  }
  assert.equal(h.phase,'feeding')
  return events
}
const keys={up:'ArrowUp',left:'ArrowLeft',right:'ArrowRight',sprint:'ShiftLeft'}
async function race(events,interval){
  let near=false,bit=false,slow=false
  let down={}
  for(const {k,strike,gap} of events){
    for(const [code,key] of Object.entries(keys)){
      if(k[code]&&!down[code])await p.keyboard.down(key)
      if(!k[code]&&down[code])await p.keyboard.up(key)
    }
    down=k
    if(!near&&gap<8){
      assert.ok(await check('#course'))
      assert.ok(!await check('#bite'))
      assert.match(await content('#command'),/^До прыжка \d+,\d м$/)
      const metres=label=>Number(label.match(/[0-9,]+/)[0].replace(',','.'))
      assert.ok(metres(await content('#distance'))>metres(await content('#command')))
      await checkCourse()
      await snap('chase')
      near=true
    }
    if(strike){
      if(await check('#bite'))bit=true
      if(await check('#slow'))slow=true
      assert.ok(!await check('#course'))
      assert.match(await content('#bite'),/Прыгайте!/)
      await checkCourse()
      await snap('jump')
      await p.keyboard.press('Space')
    }
    await tick(interval)
    if(!await check('#hud'))break
  }
  for(const key of Object.values(keys))await p.keyboard.up(key)
  assert.ok(bit,'Lunge prompt was visible at contact')
  assert.ok(slow,'Time slows down on approach')
  assert.ok(!await check('#hud'),'Player caught the hare')
  assert.ok(!await check('#shade'),'The feeding shot is visible')
}
try {
  await p.evaluate(()=>{
    let now=1000,queue=[]
    performance.now=()=>now
    window.requestAnimationFrame=fn=>queue.push(fn)
    window.frameTest=ms=>{
      now+=ms
      const pending=queue
      queue=[]
      for(const draw of pending)draw(now)
    }
    window.waitingForDraw=()=>queue.length>1
  })
  await p.setContent(readFileSync('dist/index.html','utf8'))
  await p.evaluate(()=>document.fonts.ready)
  await tick(18)
  assert.ok(await check('#start'))
  assert.equal(await p.title(),"Matt Wolfe's AI Animal Channel")
  assert.equal(await content('h1'),"Matt Wolfe's AI Animal Channel")
  for(const a of ['h1 a','#paused a']){
    assert.equal(await p.getAttribute(a,'href'),'https://www.youtube.com/@mreflow')
    assert.equal(await p.getAttribute(a,'target'),'_blank')
  }
  await snap('menu')
  assert.equal(await p.getAttribute('[data-level=easy]','aria-pressed'),'true')
  await select('#cover [data-action=guide]')
  await snap('guide')
  // The four cards of the ordinary valley and the separate opossum card.
  assert.equal(await p.locator('#guide img').count(),5)
  assert.ok(await p.locator('#guide img').evaluateAll(imgs=>imgs.every(x=>x.naturalWidth>200)))
  await select('[data-animal=fox]')
  assert.equal(await content('#targetName'),'Лисица')
  await select('[data-action=settings]')
  assert.ok(await check('#settings'))
  assert.ok(!await check('#frameInfo'))
  await select('#sources summary')
  assert.equal(await p.locator('#sources a:visible').count(),6)
  assert.ok(await p.locator('#sources a').evaluateAll(links=>links.every(a=>a.href.startsWith('https://')&&a.rel.includes('noopener'))))
  await select('#sources summary')
  assert.ok(!await p.locator('#sources').evaluate(e=>e.open))
  assert.equal(await p.locator('#quality').inputValue(),'auto')
  await p.selectOption('#quality',quality)
  await p.locator('#volume').evaluate(input=>{input.value=47;input.dispatchEvent(new Event('input',{bubbles:true}))})
  assert.equal(await content('#level'),'47 %')
  await select('#settings .primary')
  await select('#start')
  await loadRound()
  await snap('start')
  assert.match(await content('#command'),/^До прыжка \d+ м$/)
  assert.match(await content('#action'),/Удерживайте ↑/)
  assert.ok(await check('#compass svg'))
  await checkCourse()
  assert.match(await content('#job'),/лисицу/)
  assert.ok(await check('#pin'))
  await p.keyboard.press('Tab')
  await tick(16)
  assert.match(await content('#job'),/зайца/)
  await p.keyboard.press('Digit2')
  await tick(16)
  assert.match(await content('#job'),/косулю/)
  await select('#objective')
  assert.ok(await check('#guide'))
  await tick(8000)
  await select('[data-animal=boar]')
  assert.match(await content('#job'),/кабана/)
  assert.equal(await content('#time'),'03:00')
  await p.keyboard.press('Digit1')
  // The left key alone takes a short step towards the first mature spruce.
  // Its trunk is reachable in one leap from the initial clearing.
  await p.keyboard.down('ArrowLeft')
  await tick(460)
  await p.keyboard.up('ArrowLeft')
  await snap('stepping')
  await p.keyboard.press('Space')
  await tick(340)
  assert.ok(await check('#course'))
  assert.ok(!await check('#bite'))
  assert.match(await content('#command'),/Обойдите ель/)
  assert.equal(await content('#action'),'Держите ↑')
  await snap('tree')
  await p.keyboard.press('Escape')
  await select('#paused [data-action=restart]')
  await loadRound()
  await p.keyboard.press('Digit1')
  await tick(20)
  if(quality==='low'){
    const original=p.viewportSize()
    for(const [width,height] of [[320,568],[390,844],[568,320],[667,375],[800,600],[1440,900]]){
      await resize({width,height})
      await tick(16)
      await checkCourse()
      if(width===390||width===568)await snap('hud-'+width)
    }
    await resize(original)
    await tick(16)
  }
  await p.keyboard.down('ArrowUp')
  await tick(600)
  await p.keyboard.press('KeyE')
  await tick(550)
  assert.ok(await check('#signal'))
  await snap('scent')
  await p.keyboard.down('ShiftLeft')
  await tick(970)
  await p.keyboard.up('ShiftLeft')
  await p.keyboard.up('ArrowUp')
  assert.notEqual(await p.locator('.bar i').evaluate(el=>el.style.transform),'scaleX(1)')
  await p.keyboard.press('Space')
  await tick(445)
  assert.match(await content('#hint'),/Промах/)
  await p.keyboard.press('Escape')
  const pausedTime=await content('#time')
  assert.ok(await check('#paused'))
  await snap('pause')
  await tick(8850)
  assert.equal(await content('#time'),pausedTime)
  await select('#paused [data-action=settings]')
  assert.ok(await check('#settings'))
  assert.ok(await check('#frameInfo'))
  const dimensions=await p.locator('#world').evaluate(c=>c.width+' × '+c.height)
  assert.ok((await content('#frameInfo')).includes(dimensions))
  assert.match(await content('#frameInfo'),/FPS$/)
  await snap('settings-rate')
  assert.equal(await p.locator('#settings').evaluate(el=>el.scrollTop),0)
  await p.keyboard.press('Escape')
  assert.ok(await check('#paused'))
  await p.keyboard.press('Escape')
  assert.ok(await check('#hud'))
  await tick(1000)
  assert.notEqual(await content('#time'),pausedTime)
  await p.evaluate(()=>window.dispatchEvent(new Event('blur')))
  assert.ok(await check('#paused'))
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await select('#paused [data-action=resume]')
  await tick(174000)
  assert.ok(await check('#hud'))
  assert.ok(await p.locator('#timer').evaluate(q=>q.classList.contains('urgent')))
  await tick(3400)
  assert.equal(await content('#finalTitle'),'Время вышло')
  await snap('timeout')
  console.log('Offline menu, settings, movement, sprint, scent, miss, pause, blur and timeout passed.')
  const seed=7,period=quality==='high'?300:100
  const actions=pursuit(seed,period)
  // The next random draw starts the third round. All following values are
  // restored immediately so this does not change particles or distribution.
  await p.evaluate(seed=>{
    const random=Math.random
    Math.random=()=>{Math.random=random;return (seed-3+.25)/0x3fffffff}
  },seed)
  await select('#result [data-action=restart]')
  await loadRound()
  await p.keyboard.press('Digit1')
  await race(actions,period)
  await tick(800)
  await snap('caught')
  for(let i=0;i<10;i++)await tick(390)
  await snap('feeding')
  await tick(1000)
  assert.equal(await content('#finalTitle'),'Добыча поймана')
  await snap('win')
  await select('#result [data-action=menu]')
  assert.ok(await check('#start'))
  for(const level of ['normal','hard']){
    await select('[data-level='+level+']')
    assert.equal(await p.getAttribute('[data-level='+level+']','aria-pressed'),'true')
    await select('#start')
    await loadRound()
    assert.ok(!await check('#pin'))
    assert.ok(!await check('#course'))
    assert.ok(!await check('#slow'))
    assert.match(await content('#modeLabel'),level==='normal'?/Обычный/:/Сложный/)
    await p.keyboard.press('Escape')
    await select('#paused [data-action=menu]')
  }
  assert.deepEqual(network,[])
  assert.deepEqual(errors,[])
  console.log('Restart, chase, successful strike, feeding shot, win and return to menu passed.')
} catch(error){
  console.error(errors)
  await snap('failure').catch(()=>{})
  throw error
} finally {
  await browser.close()
}
