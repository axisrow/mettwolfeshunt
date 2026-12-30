/** The opossum is a separate hunt. It is chosen from the menu by its own card,
 * never joins the ordinary valley, and the ordinary choice is intact after it.
 * Drives the assembled HTML offline with a stepped clock, as checks/browser.mjs.
 */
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
const errors=[],network=[]
const p=await browser.newPage({viewport:quality==='high'?{width:1600,height:900}:{width:1176,height:690}})
p.setDefaultTimeout(180000)
p.on('pageerror',err=>errors.push(String(err)))
p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-800))})
p.on('request',req=>{if(req.url()!==url&&!/^(data:|blob:)/.test(req.url()))network.push(req.url())})
// Serve the standalone file from memory under a real origin, with networking
// off, so that the remembered preference can be read back.
const url='http://localhost:3000/'
const html=readFileSync('dist/index.html','utf8')
await p.route(url,route=>route.fulfill({status:200,body:html,contentType:'text/html; charset=utf-8'}))
await p.context().setOffline(true)
await p.addInitScript(()=>{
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
const check=async q=>p.locator(q).isVisible()
const content=async q=>(await p.locator(q).textContent())?.trim()
const select=async q=>p.locator(q).first().evaluate(e=>e.click())
const press=key=>p.keyboard.press(key)
const tick=ms=>p.evaluate(ms=>window.frameTest(ms),ms)
const snap=key=>p.screenshot({path:out+'/opossum-'+(quality==='low'?'':quality+'-')+key+'.jpg',quality:94})
const shown=()=>p.locator('#guide [data-animal]:visible').evaluateAll(b=>b.map(x=>x.dataset.animal))
const stored=async()=>JSON.parse(await p.evaluate(()=>localStorage.getItem('sled.1')||'{}')).preference
async function loadRound(){
  for(let i=0;i<12&&!await check('#hud');i++){
    await p.waitForFunction(()=>window.waitingForDraw()||!document.querySelector('#error').hidden,undefined,{polling:100})
    if(await check('#error'))throw new Error('WebGL initialization failed. '+errors.join('\n'))
    await tick(17)
  }
  assert.ok(await check('#hud'))
  await tick(16)
  assert.equal(await content('#time'),'03:00')
}
// No hook into the game instance: a parallel simulation only chooses the keys.
function pursuit(seed,period){
  const h=new Hunt(new Forest(),seed,'easy',['opossum']),events=[]
  const n=Math.ceil(period*.09)
  for(let i=0;i<800&&h.phase==='hunt';i++){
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
async function chase(events,interval){
  let down={},near=false,prompt=false,side=false,orbit=false
  // Bring the camera closer and, on the last metres, swing it round with the
  // mouse, as a player does, to see the quarry from the side.
  const box=await p.locator('#world').boundingBox()
  const x=box.x+box.width*.5,y=box.y+box.height*.6
  await p.mouse.move(x,y)
  await p.mouse.wheel(0,-1400)
  for(const [i,{k,strike,gap}] of events.entries()){
    for(const [code,key] of Object.entries(keys)){
      if(k[code]&&!down[code])await p.keyboard.down(key)
      if(!k[code]&&down[code])await p.keyboard.up(key)
    }
    down=k
    if(!near&&gap<12){
      assert.match(await content('#job'),/опоссума$/)
      assert.ok(await check('#pin'))
      near=true
    }
    if(near&&!side&&gap<9)await snap('closing')
    if(near&&!side&&gap<5.2){
      await p.mouse.move(x,y)
      await p.mouse.down()
      await p.mouse.move(x-150,y,{steps:4})
      await p.mouse.up()
      side=true
    }
    if(i===Math.floor(events.length*.45))await snap('approach')
    if(strike){
      assert.ok(await check('#bite'),'Lunge prompt was visible at contact')
      prompt=true
      await snap('jump')
      await p.keyboard.press('Space')
    }
    await tick(interval)
    if(side&&!orbit){await tick(interval);await snap('side');orbit=true}
    if(!await check('#hud'))break
  }
  for(const key of Object.values(keys))await p.keyboard.up(key)
  assert.ok(near&&prompt&&side,'the chase reached the opossum')
  // The feeding shot: the scene stays, the interface leaves.
  assert.ok(!await check('#hud')&&!await check('#shade'))
}
try {
  await p.goto(url)
  await p.evaluate(()=>document.fonts.ready)
  await tick(18)
  // The menu offers the four ordinary cards in their tape, then the random choice,
  // and below both the opossum in a full card of its own.
  await select('#cover [data-action=guide]')
  assert.deepEqual(await shown(),['hare','roe','boar','fox','auto','opossum'])
  assert.equal(await p.locator('#guide .animals [data-animal]').count(),4)
  assert.equal(await p.locator('#guide .animals [data-animal=opossum]').count(),0)
  assert.equal(await p.locator('#guide [data-animal=opossum] kbd').count(),0,'the opossum has no hotkey')
  assert.equal(await p.locator('#guide [data-animal=opossum] .text').textContent(),'Опоссумотдельная охота')
  assert.equal(await p.locator('#guide .ribbon>.round:visible').count(),0,'the four cards fit, so the tape has no arrows')
  // A whole animal, not an icon: the picture of the opossum is the size of the
  // others, is drawn at their scale and keeps a clear margin on every side.
  const pictures=await p.locator('#guide [data-animal] img').evaluateAll(imgs=>imgs.map(i=>{
    const box=i.getBoundingClientRect()
    // The transparent frame of each picture read back from the assembled page.
    const canvas=document.createElement('canvas')
    canvas.width=i.naturalWidth
    canvas.height=i.naturalHeight
    const g=canvas.getContext('2d')
    g.drawImage(i,0,0)
    const {data}=g.getImageData(0,0,canvas.width,canvas.height)
    let left=canvas.width,top=canvas.height,right=0,bottom=0
    for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++)
      if(data[4*(y*canvas.width+x)+3]>127){
        left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y)
      }
    return {kind:i.closest('[data-animal]').dataset.animal,natural:[canvas.width,canvas.height],
      scale:box.width/canvas.width,margin:[left,top,canvas.width-1-right,canvas.height-1-bottom]}
  }))
  assert.deepEqual(pictures.map(x=>x.kind),['hare','roe','boar','fox','opossum'])
  const opossum=pictures.at(-1)
  assert.deepEqual(opossum.natural,[608,380])
  for(const {kind,scale} of pictures)
    assert.ok(Math.abs(scale-opossum.scale)<.02,kind+' is drawn at another scale than the opossum')
  assert.ok(opossum.margin.every(side=>side>=10),'a side of the opossum is cut off: '+opossum.margin)
  // The card is as wide as the random choice and comes after it.
  const boxes=await p.evaluate(()=>['auto','opossum'].map(kind=>{
    const {x,y,width,height}=document.querySelector('[data-animal='+kind+']').getBoundingClientRect()
    return [x,y,width,height]
  }))
  assert.equal(boxes[0][2],boxes[1][2])
  assert.ok(boxes[1][1]>boxes[0][1]+boxes[0][3],'the opossum follows the random choice')
  // Everything to choose from is on screen at once, without scrolling.
  const fits=await p.locator('#guide').evaluate(el=>{
    const box=el.getBoundingClientRect()
    return el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1&&
      [...el.querySelectorAll('[data-animal]')].every(b=>{
        const r=b.getBoundingClientRect()
        return r.height>20&&r.top>=box.top&&r.bottom<=box.bottom
      })
  })
  assert.ok(fits,'the guide fits the viewport')
  await snap('guide')
  // A regular choice made first is what the menu must return to afterwards.
  await select('[data-animal=fox]')
  assert.equal(await content('#targetName'),'Лисица')
  // Narrow the window until the tape holds more cards than fit. Its arrows appear,
  // move it one card at a time for the keyboard and the mouse, and the chosen card
  // is brought back into view when the window opens again.
  await p.setViewportSize({width:700,height:900})
  await select('#cover [data-action=guide]')
  // A card parked at the start of the tape, where a snap leaves it.
  const parked=kind=>p.waitForFunction(kind=>{
    const tape=document.querySelector('.tape'),card=document.querySelector('[data-animal='+kind+']')
    return Math.abs(tape.scrollLeft-(card.offsetLeft-tape.offsetLeft-8))<1.5
  },kind,{polling:50})
  const arrows=()=>p.locator('#guide .ribbon>.round').evaluateAll(b=>b.map(x=>[x.hidden,x.disabled]))
  const seen=()=>p.locator('.tape [data-animal]').evaluateAll(b=>b.map(e=>{
    const card=e.getBoundingClientRect(),tape=e.parentElement.getBoundingClientRect()
    return card.left>=tape.left-1&&card.right<=tape.right+1
  }))
  // The fox is the last card: the tape rests at its end, with the fox beside the boar.
  await p.waitForFunction(()=>document.querySelector('#guide [data-step="1"]').disabled,undefined,{polling:50})
  assert.deepEqual(await arrows(),[[false,false],[false,true]],'at the end only the way back is open')
  assert.deepEqual(await seen(),[false,false,true,true],'the chosen fox is in view')
  await p.locator('#guide [data-step="-1"]').focus()
  await press('Enter')
  await parked('roe')
  assert.deepEqual(await arrows(),[[false,false],[false,false]])
  assert.deepEqual(await seen(),[false,true,true,false],'Enter on the arrow moves the tape by one card')
  await p.locator('[data-animal=fox]').focus()
  await press('Tab')
  assert.equal(await p.evaluate(()=>document.activeElement.dataset.step),'1','the arrow after the tape follows its last card')
  await press('Enter')
  await p.waitForFunction(()=>document.querySelector('#guide [data-step="1"]').disabled,undefined,{polling:50})
  assert.deepEqual(await seen(),[false,false,true,true])
  for(const kind of ['boar','roe','hare']){
    await select('#guide [data-step="-1"]')
    await parked(kind)
  }
  assert.deepEqual(await arrows(),[[false,true],[false,false]],'at the start only the way forward is open')
  assert.deepEqual(await seen(),[true,true,false,false])
  for(const kind of ['roe','boar']){
    await select('#guide [data-step="1"]')
    await parked(kind)
  }
  await select('#guide [data-step="1"]')
  // The last card ends the tape: it rests beside the one before it.
  await p.waitForFunction(()=>document.querySelector('#guide [data-step="1"]').disabled,undefined,{polling:50})
  assert.deepEqual(await seen(),[false,false,true,true])
  await snap('tape-end')
  // Wide again: every card fits, the arrows leave and nothing has scrolled.
  await p.setViewportSize({width:1176,height:690})
  await p.waitForFunction(()=>document.querySelector('#guide [data-step="1"]').hidden,undefined,{polling:50})
  assert.deepEqual(await seen(),[true,true,true,true])
  await press('Escape')
  await select('#cover [data-action=guide]')
  await select('[data-animal=opossum]')
  assert.equal(await content('#targetName'),'Опоссум')
  assert.equal(await stored(),'fox','the opossum is not remembered')
  await select('#start')
  await loadRound()
  assert.match(await content('#job'),/^Найдите опоссума$/)
  await snap('start')
  // Take the scent, then press every target key. The scent, the trail and the
  // target must come through exactly as they were: the window has one animal.
  await p.keyboard.press('KeyE')
  await tick(1200)
  assert.ok(await check('#signal'))
  const state=()=>p.evaluate(()=>({
    job:document.querySelector('#job').textContent,
    hint:document.querySelector('#hint').textContent,
    signal:document.querySelector('#signal').hidden,
    arrow:document.querySelector('#signal svg').style.transform,
    scent:document.querySelector('#scentBar').classList.contains('busy')
  }))
  const before=await state()
  assert.equal(before.signal,false)
  await snap('scent-before')
  await p.keyboard.press('Digit0')
  await tick(16)
  const after=await state()
  await snap('scent-after')
  assert.deepEqual(after,before,'0 leaves the separate hunt as it was')
  for(const key of ['Tab','Digit1','Digit2','Digit3','Digit4','Digit0']){
    await p.keyboard.press(key)
    await tick(16)
    assert.match(await content('#job'),/опоссума$/,'after '+key)
  }
  assert.ok(await check('#signal'),'the scent survives the target keys')
  await select('#objective')
  assert.deepEqual(await shown(),['opossum'])
  assert.equal(await p.getAttribute('[data-animal=opossum]','aria-pressed'),'true')
  assert.ok(!await p.locator('#guide>p').isVisible())
  const frozen=await content('#time')
  await tick(8000)
  assert.equal(await content('#time'),frozen)
  await snap('hunt-guide')
  await p.keyboard.press('Escape')
  await tick(600)
  await p.keyboard.press('Escape')
  assert.match(await content('#pauseNote'),/Опоссум$/)
  await snap('pause')
  // The next start is the second one, so this draw yields the simulated seed.
  const seed=9,period=quality==='high'?300:100
  const events=pursuit(seed,period)
  await p.evaluate(seed=>{
    const random=Math.random
    Math.random=()=>{Math.random=random;return (seed-2+.25)/0x3fffffff}
  },seed)
  await select('#paused [data-action=restart]')
  await loadRound()
  await chase(events,period)
  await tick(800)
  await snap('caught')
  for(let i=0;i<10;i++)await tick(390)
  await snap('feeding')
  await tick(1000)
  assert.equal(await content('#finalTitle'),'Добыча поймана')
  assert.match(await content('#finalText'),/^Опоссум · \d\d:\d\d · Прыжков — \d+$/)
  await snap('win')
  // Leaving the separate hunt restores the ordinary choice exactly.
  await select('#result [data-action=menu]')
  assert.ok(await check('#start'))
  assert.equal(await content('#targetName'),'Лисица')
  assert.equal(await stored(),'fox')
  await select('#start')
  await loadRound()
  assert.match(await content('#job'),/лисицу$/)
  await p.keyboard.press('Tab')
  await tick(16)
  assert.match(await content('#job'),/зайца$/)
  await p.keyboard.press('Digit0')
  await tick(600)
  await snap('normal')
  assert.doesNotMatch(await content('#job'),/опоссум/)
  await select('#objective')
  assert.deepEqual(await shown(),['hare','roe','boar','fox','auto'],'the ordinary hunt does not offer the opossum')
  await p.keyboard.press('Escape')
  await p.keyboard.press('Escape')
  await select('#paused [data-action=menu]')
  // A new page load keeps the ordinary preference and never the opossum.
  await p.goto(url)
  await p.evaluate(()=>document.fonts.ready)
  await tick(18)
  assert.equal(await content('#targetName'),'Лисица')
  // The separate hunt keeps the ordinary outcome of running out of time.
  await select('#cover [data-action=guide]')
  await select('[data-animal=opossum]')
  await select('#start')
  await loadRound()
  await tick(174000)
  assert.ok(await check('#hud'))
  assert.ok(await p.locator('#timer').evaluate(q=>q.classList.contains('urgent')))
  await tick(6400)
  assert.equal(await content('#finalTitle'),'Время вышло')
  await snap('timeout')
  await select('#result [data-action=menu]')
  assert.equal(await content('#targetName'),'Лисица')
  assert.deepEqual(network,[])
  assert.deepEqual(errors,[])
  console.log('Opossum card apart from the four, separate hunt, locked target, chase, lunge, feeding shot, win, timeout, restored ordinary choice and unstored preference passed.')
} catch(error){
  console.error(errors)
  await snap('failure').catch(()=>{})
  throw error
} finally {
  await browser.close()
}
