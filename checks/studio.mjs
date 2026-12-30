/** Exercise both sides of the comparison offline, including seeking and stepping. */
import assert from 'node:assert/strict'
import {readFileSync,existsSync,mkdirSync} from 'node:fs'
import {chromium} from '@playwright/test'
import {PNG} from 'playwright-core/lib/utilsBundle'
const angle=process.env.EGL?['--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--ozone-platform=headless']:[]
const b=await chromium.launch({
  executablePath:process.env.CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),
  args:['--enable-unsafe-swiftshader',...angle]
})
const out='work/browser'
mkdirSync(out,{recursive:true})
const p=await b.newPage({viewport:{width:1296,height:810}})
// Both panels have their own WebGL context. On a shared software GPU
// compiling a new animal for each can span several slow frames.
p.setDefaultTimeout(120000)
const issues=[]
p.on('pageerror',err=>issues.push(String(err)))
p.on('console',m=>{if(m.type()==='error')issues.push(m.text().slice(-800))})
p.on('request',req=>{if(!req.url().startsWith('data:')&&!req.url().startsWith('blob:'))issues.push(req.url())})
await p.context().setOffline(true)
const click=selector=>p.locator(selector).evaluate(el=>el.click())
const frame=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))))
const numbers=()=>p.locator('output').allTextContents()
const screenshot=async name=>{
  await frame()
  await p.screenshot({path:out+'/motion-'+name+'.jpg',quality:94,timeout:60000})
}
async function seek(value){
  await p.locator('input').evaluateAll((both,f)=>both.forEach(el=>{
    el.value=f
    el.dispatchEvent(new Event('input',{bubbles:true}))
  }),value)
  await frame()
}
try{
  await p.evaluate(()=>{location.hash='turn'})
  await p.setContent(readFileSync('preview/Motion.html','utf8'))
  await p.waitForFunction(()=>document.querySelector('output').textContent.length>0,undefined,{timeout:60000})
  assert.equal(await p.locator('header select').first().inputValue(),'Разворот')
  assert.equal(await p.locator('#rate').inputValue(),'.5')
  assert.equal(await p.locator('#game').getAttribute('aria-pressed'),'true')
  assert.equal(await p.locator('#quarry').isVisible(),true)
  assert.equal(await p.getAttribute('#detail','aria-pressed'),'false')
  assert.equal(await p.getAttribute('#changes','href'),'../comparison/#face')
  await seek(.36)
  await click('#detail')
  assert.equal(await p.getAttribute('#detail','aria-pressed'),'true')
  await screenshot('close-turn')
  await click('#prev')
  await click('#reset')
  assert.equal(await p.getAttribute('#detail','aria-pressed'),'false')
  await click('#original')
  assert.equal(await p.locator('#original').getAttribute('aria-pressed'),'true')
  assert.equal(await p.locator('#rig').isVisible(),false)
  assert.equal(await p.locator('#detail').isVisible(),false)
  assert.deepEqual(await p.locator('header span:first-child').allTextContents(),['Волк','Кролик'])
  await seek(.25)
  await screenshot('original')
  const srcNumbers=await numbers()
  assert.deepEqual(srcNumbers,['3 / 13','4 / 16'])
  await p.keyboard.press('ArrowRight')
  await frame()
  assert.deepEqual(await numbers(),['4 / 13','5 / 16'])
  await click('#game')
  assert.equal(await p.locator('#rig').isVisible(),true)
  assert.deepEqual(await p.locator('header span:first-child').allTextContents(),['Волк','Заяц-беляк'])
  await seek(.5)
  assert.deepEqual(await numbers(),['32 / 64','32 / 64'])
  await p.keyboard.press('ArrowLeft')
  await frame()
  assert.deepEqual(await numbers(),['31 / 64','31 / 64'])
  await click('#rig')
  assert.equal(await p.locator('#rig').getAttribute('aria-pressed'),'true')
  await screenshot('rig')
  await click('#support')
  await seek(.8)
  assert.equal(await p.locator('.contact:visible').count(),2)
  assert.equal(await p.locator('.contact').last().locator('.on').count(),2)
  await screenshot('support')
  await seek(.22)
  assert.equal(await p.locator('.contact').last().locator('.on').count(),0)
  await p.locator('header select').first().selectOption({index:1})
  await seek(.02)
  assert.deepEqual(await p.locator('.contact').first().locator('.on span').allTextContents(),['Левая перед.','Правая задняя'])
  await seek(.52)
  assert.deepEqual(await p.locator('.contact').first().locator('.on span').allTextContents(),['Правая перед.','Левая задняя'])
  await click('#support')
  await click('#rig')
  await p.selectOption('#rate','1')
  for(let id=0;id<7;id++){
    await p.locator('header select').first().selectOption({index:id})
    await p.locator('header select').last().selectOption({index:id%3})
    await seek(id===4?.36:id===6?.49:.87)
    if(id===6)assert.equal(await p.locator('header select').first().inputValue(),'Разворот')
    await screenshot('pose'+id)
  }
  await p.keyboard.press('Space')
  assert.equal(await p.locator('#play').textContent(),'Пауза')
  await p.keyboard.press('Space')
  assert.equal(await p.locator('#play').textContent(),'Смотреть')
  await click('#original')
  await p.locator('header select').first().selectOption({index:2})
  await p.locator('header select').last().selectOption({index:1})
  await seek(.52)
  await screenshot('jump')
  await click('#pair')
  await seek(.64)
  assert.deepEqual(await numbers(),['64 %','64 %'])
  assert.deepEqual(await p.locator('header span:first-child').allTextContents(),['Волк','Волк'])
  await screenshot('pair-wolf')
  await p.selectOption('#action',{index:4})
  await seek(.5)
  assert.deepEqual(await p.locator('header span:first-child').allTextContents(),['Кролик','Заяц-беляк'])
  await click('#next')
  await frame()
  assert.deepEqual(await numbers(),['52 %','52 %'])
  await click('#rig')
  await screenshot('pair-hare')
  await p.locator('input').first().evaluate(el=>{el.value=.21;el.dispatchEvent(new Event('input'))})
  await frame()
  assert.deepEqual(await numbers(),['21 %','21 %'])
  await click('#support')
  for(const [id,names] of [[5,['Олень','Косуля']],[6,['Лисица','Лисица']]]){
    await p.selectOption('#action',{index:id})
    await seek(.27)
    assert.deepEqual(await p.locator('header span:first-child').allTextContents(),names)
    assert.equal(await p.locator('.contact:visible').count(),1)
    await screenshot('pair-'+id)
  }
  await p.selectOption('#action',{index:4})
  await p.setViewportSize({width:390,height:845})
  await frame()
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
  await click('#game')
  await seek(.44)
  assert.deepEqual(await p.locator('header span:first-child').allTextContents(),['Волк','Заяц-беляк'])
  await screenshot('small')
  await click('#support')
  await p.setViewportSize({width:1320,height:840})
  if(await p.getAttribute('#rig','aria-pressed')==='true')await click('#rig')
  await p.locator('header select').first().selectOption({index:4})
  for(const [kind,name] of [['boar','Кабан'],['roe','Косуля'],['fox','Лисица'],['hare','Заяц-беляк'],['opossum','Опоссум']]){
    await p.selectOption('#animal',kind)
    assert.deepEqual(await p.locator('header span:first-child').allTextContents(),['Волк',name])
    assert.equal(await p.locator('header select').first().inputValue(),'Кормление')
    await seek(.85)
    await screenshot(kind)
    for(let i=1;i<=2;i++){
      await p.locator('header select').last().selectOption({index:i})
      await seek(.35)
    }
    await p.locator('header select').last().selectOption({index:0})
  }
  // The kill in the head-tracking close-up: the muzzle wears the feed. Count
  // the blood by its colour, early in the feed and again once it has dried.
  // Unlike the game camera, this one holds still, so the colour compares.
  await p.selectOption('#animal','hare')
  await click('#detail')
  assert.equal(await p.getAttribute('#detail','aria-pressed'),'true')
  await seek(.62)
  await screenshot('close-blood')
  const muzzle=async value=>{
    await seek(value)
    await frame()
    await p.screenshot({path:out+'/motion-close-blood.png',timeout:60000})
    const {width,height,data}=PNG.sync.read(readFileSync(out+'/motion-close-blood.png'))
    let blood=0,sum=0
    for(let i=0;i<data.length;i+=4){
      const r=data[i],g=data[i+1],b=data[i+2]
      if(r-g<30||r-b<25||g-b>12)continue
      blood++
      sum+=.2126*r+.7152*g+.0722*b
    }
    return {blood,light:Math.round(blood?sum/blood:0),of:width*height}
  }
  const fresh=await muzzle(.3),dried=await muzzle(.97)
  console.log('Blood on the muzzle early in the feed',fresh,'and once dried',dried)
  // As it dries, scarlet turns to a dark crimson: fewer pixels stay plainly
  // red, and those that do are no brighter than before.
  assert.ok(fresh.blood>1000,'no blood on the muzzle in the close-up')
  assert.ok(dried.blood>500&&dried.blood<fresh.blood*.85&&dried.light<=fresh.light,'blood on the muzzle did not dry')
  await click('#detail')
  await click('#original')
  assert.equal(await p.locator('#quarry').isVisible(),false)
  // Reload the self-contained page with the direct portrait link.
  await p.goto('about:blank#portrait')
  await p.setContent(readFileSync('preview/Motion.html','utf8'))
  await p.waitForSelector('#detail[aria-pressed=true]')
  assert.deepEqual(await p.locator('header select').evaluateAll(s=>s.map(c=>c.value)),['Покой','Покой'])
  assert.equal(await p.locator('#play').textContent(),'Смотреть')
  const pose=await numbers()
  assert.deepEqual(pose,['16 / 64','16 / 64'])
  for(const kind of ['hare','roe','boar','fox','opossum']){
    await p.selectOption('#animal',kind)
    await screenshot('close-'+kind)
    assert.deepEqual(await numbers(),pose)
  }
  const box=await p.locator('canvas').first().boundingBox()
  const x=box.x+box.width*.5,y=box.y+box.height*.5
  await p.mouse.move(x,y)
  await p.mouse.down()
  await p.mouse.move(x-45,y)
  await p.mouse.up()
  await p.mouse.wheel(0,-195)
  await screenshot('close-front')
  await click('#reset')
  assert.equal(await p.getAttribute('#detail','aria-pressed'),'false')
  await click('#detail')
  await click('#pair')
  assert.equal(await p.getAttribute('#detail','aria-pressed'),'false')
  assert.equal(await p.locator('#detail').isVisible(),false)
  await seek(.25)
  assert.deepEqual(issues,[])
  console.log('Offline sources, game actions, linked comparisons, head tracking, rig overlay, paw contact, stepping, playback, seeking and small viewport passed.')
} catch(error){
  console.error(issues)
  await screenshot('failure').catch(()=>{})
  throw error
} finally{
  await b.close()
}
