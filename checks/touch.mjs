/** Play via real touch contacts in Chromium. The page has no keyboard or
 * mouse input. Only the animation clock and the initial random seed are
 * controlled, so the software renderer can exercise real WebGL draws. */
import assert from 'node:assert/strict'
import {existsSync,readFileSync,mkdirSync} from 'node:fs'
import {createServer} from 'node:http'
import {chromium} from '@playwright/test'
import {serve} from '../tools/preview.mjs'

const web=process.env.WEB!=='0',width=Number(process.env.WIDTH||844),height=Number(process.env.HEIGHT||390)
const tag=process.env.TAG||'touch-'+(web?'web-':'file-')+width
const out='work/phone'
mkdirSync(out,{recursive:true})
const angle=process.env.EGL?['--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--ozone-platform=headless']:[]
const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),
  args:['--enable-unsafe-swiftshader',...angle]
})
const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:Number(process.env.DPR||1)})
const session=await page.context().newCDPSession(page)
const server=web?createServer(serve):null
let origin=''
const errors=[]
page.on('pageerror',err=>errors.push(err.message))
page.on('console',m=>{if(m.type()==='error'||/INVALID_(VALUE|OPERATION|FRAMEBUFFER)/.test(m.text()))errors.push(m.text().slice(-800))})
page.on('request',req=>{if(/^https?:/.test(req.url())&&!(origin&&req.url().startsWith(origin+'/')))errors.push(req.url())})
page.on('response',resp=>{if(!resp.ok())errors.push(resp.url()+' '+resp.status())})
page.setDefaultTimeout(90000)
const snap=async label=>page.screenshot({path:out+'/'+tag+'-'+label+'.jpg',quality:94})
const tick=ms=>page.evaluate(ms=>window.stepClock(ms),ms)
const hit=async (q,id=1,dx=0,dy=0)=>{
  const box=await page.locator(q).boundingBox()
  assert.ok(box,q+' should be visible')
  return {x:Math.round(box.x+box.width*(.5+dx)),y:Math.round(box.y+box.height*(.5+dy)),id}
}
const shown=q=>page.locator(q).isVisible()
const label=q=>page.locator(q).textContent()
async function tap(q){
  await page.locator(q).scrollIntoViewIfNeeded()
  const pt=await hit(q)
  assert.ok(await page.evaluate(({q,pt})=>!!document.elementFromPoint(pt.x,pt.y)?.closest(q),{q,pt}),'tap target '+q)
  await page.touchscreen.tap(pt.x,pt.y)
}
const send=(kind,...pts)=>session.send('Input.dispatchTouchEvent',{type:'touch'+kind,touchPoints:pts})
const waitForGame=async()=>{
  for(let i=0;i<18&&!await shown('#hud');i++){
    await page.waitForFunction(()=>window.waitingForDraw()||!document.querySelector('#error').hidden,undefined,{polling:100})
    assert.equal(await shown('#error'),false,errors.join('; '))
    await tick(17)
  }
  assert.ok(await shown('#hud'))
  await tick(17)
  assert.equal(await label('#time'),'03:00')
  assert.ok(await shown('#stick'))
  for(const id of ['#jump','#scentBar','#sprint'])assert.ok(await shown(id))
}
const seed=index=>page.evaluate(index=>{
  const original=Math.random
  Math.random=()=>{Math.random=original;return (8.25-index)/0x3fffffff}
},index)
const hold=()=>page.locator('#stick').evaluate(el=>el.classList.contains('held'))
const state=q=>page.locator(q).getAttribute('aria-pressed')
const resetCheck=async()=>{
  assert.equal(await hold(),false)
  assert.equal(await state('#sprint'),'false')
  assert.equal(await page.locator('#thumb').evaluate(el=>el.style.transform),'')
}
async function runEasy(useCue=false){
  const centre=await hit('#stick')
  const up=await hit('#stick',1,.04,-.35)
  await send('Start',centre)
  await send('Move',up)
  assert.ok(await hold())
  const initial=await label('#distance')
  let near=false
  for(let i=0;i<110&&!await shown('#bite');i++){
    await tick(i<15?430:180)
    if(i===4){
      assert.notEqual(await label('#distance'),initial)
      await snap('run')
    }
    if(!near&&await shown('#slow')){
      near=true
      await snap('near')
    }
  }
  assert.ok(near)
  assert.ok(await shown('#bite'),'touch stick should lead to the jump signal')
  assert.ok(await page.locator('#jump').evaluate(el=>el.classList.contains('ready')))
  assert.ok(!await shown('#course'))
  await snap('ready')
  const jump=await hit(useCue?'#bite':'#jump',2)
  await send('Start',up,jump)
  assert.ok(await hold(),'a second contact must not release the movement stick')
  await tick(220)
  assert.ok(!await shown('#bite'))
  await snap('leap')
  await send('End')
  assert.ok(!await hold())
  await tick(1250)
  assert.ok(!await shown('#hud'),'successful jump transitions to the feeding shot')
  await tick(2200)
  await snap('feeding')
  await tick(4200)
  assert.equal(await label('#finalTitle'),'Добыча поймана')
  assert.match(await label('#finalText'),/Прыжков — 1/)
  await snap('win')
  console.log('Touch only: running, slowdown, two simultaneous contacts, one strike and a win',await label('#finalText'))
}
async function runManual(){
  const pause='#toolbar [data-action=pause]'
  await tap('[data-level=normal]')
  await seed(1)
  await tap('#start')
  await waitForGame()
  assert.ok(!await shown('#pin')&&!await shown('#course'))
  await tap('#sprint')
  assert.equal(await state('#sprint'),'true')
  const up=await hit('#stick',1,0,-.36),turn=await hit('#stick',1,.26,-.26)
  await send('Start',up)
  await tick(630)
  assert.ok(await page.locator('#sprint.fast').count())
  assert.notEqual(await page.locator('#strength i').evaluate(el=>el.style.transform),'scaleX(1)')
  await send('Move',turn)
  await tick(270)
  const sniff=await hit('#scentBar',2)
  await send('Start',turn,sniff)
  await tick(200)
  assert.ok(await shown('#signal')&&await hold())
  await snap('sprint')
  await send('End',sniff)
  assert.ok(await hold(),'a gesture ending on another button must leave the stick engaged')
  await send('Start',turn,await hit(pause,3))
  assert.ok(await shown('#paused'))
  await send('End')
  await resetCheck()
  const pausedTime=await label('#time')
  await tick(5100)
  assert.equal(await label('#time'),pausedTime)
  await snap('pause')
  await tap('#paused [data-action=resume]')
  await tick(75)
  assert.ok(await shown('#hud'))
  const middle=await hit('#world',1,0,-.08)
  const heading=()=>page.locator('#signal svg').evaluate(el=>parseFloat(el.style.transform.slice(7)))
  const initial=await heading()
  await send('Start',middle)
  await send('Move',{...middle,x:middle.x+112})
  await tick(300)
  await send('End')
  assert.ok(Math.abs((await heading())-initial)>.15,'swipe rotates camera relative to scent')
  const a={...middle,x:middle.x-30},b={...middle,x:middle.x+30,id:2}
  await send('Start',a,b)
  await send('Move',{...a,x:a.x-50},{...b,x:b.x+50})
  await tick(300)
  await send('End')
  assert.equal(await page.evaluate(()=>visualViewport.scale),1)
  await snap('camera')
  await send('Start',up)
  await send('Start',up,await hit('#objective',2))
  assert.ok(await shown('#guide'))
  await send('End')
  await resetCheck()
  await tap('[data-animal=fox]')
  await tick(17)
  assert.match(await label('#job'),/лисицу/)
  await send('Start',up)
  await send('Cancel')
  await resetCheck()
  await tap('#sprint')
  await send('Start',up)
  await tick(250)
  await page.setViewportSize({width:height,height:width})
  await page.waitForFunction(()=>!document.querySelector('#stick').classList.contains('held'),undefined,{polling:100})
  await resetCheck()
  await send('End')
  await tick(250)
  await snap('rotated')
  await tap(pause)
  await tap('#paused [data-action=menu]')
  await tap('[data-level=hard]')
  await seed(2)
  await tap('#start')
  await waitForGame()
  assert.ok(!await shown('#pin')&&!await shown('#course'))
  await tap('#sprint')
  await tap('#sprint')
  await resetCheck()
  await tap('#jump')
  await tick(130)
  assert.ok(await page.locator('#jump.spent').count())
  await send('Start',await hit('#stick',1,0,-.3))
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
  await send('End')
  await resetCheck()
  assert.ok(await shown('#paused'))
  await tap('#paused [data-action=menu]')
  console.log('Steering, sprint toggle, scent, second-finger pause, target switch, swipe, pinch, cancellation, rotation and blur passed.')
}
// Where the tape holds more cards than fit, a finger moves it by its arrows,
// and it opens on the card that was chosen.
async function tape(){
  const next='.ribbon [data-step="1"]',back='.ribbon [data-step="-1"]'
  if(!await shown(next))return
  const state=()=>page.locator('.ribbon>.round').evaluateAll(b=>b.map(x=>[x.hidden,x.disabled]))
  const seen=()=>page.locator('.tape [data-animal]').evaluateAll(b=>b.map(e=>{
    const card=e.getBoundingClientRect(),tape=e.parentElement.getBoundingClientRect()
    return card.left>=tape.left-1&&card.right<=tape.right+1
  }))
  const still=()=>page.evaluate(()=>new Promise(done=>{
    const tape=document.querySelector('.tape')
    let last=tape.scrollLeft,quiet=0
    const clock=setInterval(()=>{
      quiet=tape.scrollLeft===last?quiet+1:(last=tape.scrollLeft,0)
      if(quiet>4){clearInterval(clock);done()}
    },40)
  }))
  assert.deepEqual(await state(),[[false,true],[false,false]],'at the start only the way forward is open')
  await tap(next)
  await still()
  assert.deepEqual(await seen(),[false,true,true,false],'one tap moves the tape by one card')
  await tap(next)
  await still()
  assert.deepEqual(await state(),[[false,false],[false,true]],'at the end only the way back is open')
  assert.deepEqual(await seen(),[false,false,true,true])
  await snap('tape-end')
  // A card that the tape has reached is chosen like any other.
  await tap('[data-animal=fox]')
  assert.equal(await label('#targetName'),'Лисица')
  await tap('.targetChoice')
  assert.deepEqual(await seen(),[false,false,true,true],'the tape opens on the chosen card')
  await tap(back)
  await tap(back)
  await still()
  assert.deepEqual(await seen(),[true,true,false,false])
  console.log('The tape of targets moves by its arrows to its end and back, and opens on the chosen card.')
}
try{
  const time=()=>{
    let now=1000,queue=[]
    performance.now=()=>now
    window.requestAnimationFrame=fn=>queue.push(fn)
    window.stepClock=ms=>{now+=ms;const q=queue;queue=[];for(const f of q)f(now)}
    window.waitingForDraw=()=>queue.length>1
  }
  if(web){
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    origin='http://127.0.0.1:'+server.address().port
    await page.addInitScript(time)
    await page.goto(origin+'/')
  }else{
    await page.context().setOffline(true)
    await page.goto('about:blank')
    await page.evaluate(time)
    await page.setContent(readFileSync('dist/index.html','utf8'))
  }
  await page.evaluate(()=>document.fonts.ready)
  await tick(16)
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('touch')),true)
  assert.equal(await page.locator('#legend kbd:visible').count(),0)
  await snap('menu')
  await tap('#toolbar [data-action=settings]')
  assert.ok(await shown('#settings p.mobile'))
  assert.ok(!await shown('#settings>dl:not(.mobile)'))
  if(process.env.CHECK_QUALITY)await page.selectOption('#quality',process.env.CHECK_QUALITY)
  await snap('settings')
  await tap('#settings .exit')
  await tap('.targetChoice')
  await snap('targets')
  await tape()
  await tap('[data-animal=hare]')
  await seed(0)
  await tap('#start')
  await waitForGame()
  await snap('start')
  console.log('In the forest',await label('#action'),await label('#job'),await label('#distance'))
  await runEasy(process.env.CUE==='1')
  await tap('#result [data-action=menu]')
  assert.ok(await shown('#start'))
  if(!process.env.QUICK)await runManual()
  assert.deepEqual(errors,[])
}catch(e){
  console.error(errors)
  console.log(await page.evaluate(()=>[innerWidth,innerHeight,document.body.innerText.slice(-650)]))
  await snap('failure').catch(()=>{})
  throw e
}finally{
  await browser.close()
  server?.closeAllConnections()
  server?.close()
}
