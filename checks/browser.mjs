/** Exercise the assembled HTML without network access or changes to its code.
 * Drive the browser's animation clock in steps so a software GPU can run a
 * three-minute scenario without losing time to shader compilation or I/O. */
import assert from 'node:assert/strict'
import {readFileSync,existsSync,mkdirSync} from 'node:fs'
import {chromium} from '@playwright/test'
import {Forest} from '../src/terrain.ts'
import {Hunt,neutral} from '../src/hunt.ts'
import {delta,bearing} from '../src/math.ts'

const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),
  args:['--enable-unsafe-swiftshader']
})
const out='work/browser'
mkdirSync(out,{recursive:true})
const quality=process.env.CHECK_QUALITY||'low'
assert.ok(['low','medium','high','auto'].includes(quality))
const errors=[], network=[]
const p=await browser.newPage({viewport:quality==='high'?{width:896,height:504}:{width:1176,height:690}})
p.on('pageerror',err=>errors.push(String(err)))
p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-800))})
p.on('request',req=>{if(!req.url().startsWith('data:')&&!req.url().startsWith('blob:'))network.push(req.url())})
await p.context().setOffline(true)
const check=async (q)=>p.locator(q).isVisible()
const content=async q=>(await p.locator(q).textContent())?.trim()
const select=async q=>p.locator(q).first().evaluate(e=>e.click())
const tick=ms=>p.evaluate(ms=>window.frameTest(ms),ms)
async function snap(key){
  const prefix=quality==='low'?'':quality+'-'
  await p.screenshot({path:out+'/'+prefix+key+'.jpg',quality:94,timeout:60000})
}
async function loadRound(){
  for(let i=0;i<2;i++)await tick(17)
  await p.waitForFunction(()=>window.waitingForDraw()||!document.querySelector('#error').hidden,undefined,{polling:100,timeout:60000})
  if(await check('#error'))throw new Error('WebGL initialization failed. '+errors.join('\n'))
  await tick(16)
  await tick(16)
  assert.ok(await check('#hud'))
  assert.equal(await content('#time'),'03:00')
}
// Simulate a player looking at the target periodically. There is no hook into
// the game instance. This separate simulation only determines keyboard input.
function pursuit(seed,period){
  const h=new Hunt(new Forest(),seed),events=[]
  const n=Math.ceil(period*.09)
  for(let i=0;i<500&&h.phase==='hunt';i++){
    const a=delta(h.wolf.yaw,bearing(h.wolf,h.hare))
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
  let near=false,bit=false
  let down={}
  for(const {k,strike,gap} of events){
    for(const [code,key] of Object.entries(keys)){
      if(k[code]&&!down[code])await p.keyboard.down(key)
      if(!k[code]&&down[code])await p.keyboard.up(key)
    }
    down=k
    if(!near&&gap<8){await snap('chase');near=true}
    if(strike){
      if(await check('#bite'))bit=true
      await p.keyboard.press('Space')
    }
    await tick(interval)
    if(!await check('#hud'))break
  }
  for(const key of Object.values(keys))await p.keyboard.up(key)
  assert.ok(bit,'Lunge prompt was visible at contact')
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
  await snap('menu')
  await select('[data-action=settings]')
  assert.ok(await check('#settings'))
  assert.equal(await p.locator('#quality').inputValue(),'auto')
  await p.selectOption('#quality',quality)
  await p.locator('#volume').evaluate(input=>{input.value=47;input.dispatchEvent(new Event('input',{bubbles:true}))})
  assert.equal(await content('#level'),'47 %')
  await select('#settings .primary')
  await select('#start')
  await loadRound()
  await snap('start')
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
  await tick(8850)
  assert.equal(await content('#time'),pausedTime)
  await select('#paused [data-action=settings]')
  assert.ok(await check('#settings'))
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
  // The next random draw starts the second round. All following values are
  // restored immediately so this does not change particles or distribution.
  await p.evaluate(seed=>{
    const random=Math.random
    Math.random=()=>{Math.random=random;return (seed-2+.25)/0x3fffffff}
  },seed)
  await select('#result [data-action=restart]')
  await loadRound()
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
