/** Exercise both sides of the comparison offline, including seeking and stepping. */
import assert from 'node:assert/strict'
import {readFileSync,existsSync,mkdirSync} from 'node:fs'
import {chromium} from '@playwright/test'
const b=await chromium.launch({
  executablePath:process.env.CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),
  args:['--enable-unsafe-swiftshader']
})
const out='work/browser'
mkdirSync(out,{recursive:true})
const p=await b.newPage({viewport:{width:1296,height:810}})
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
  await p.setContent(readFileSync('preview/Motion.html','utf8'))
  await p.waitForFunction(()=>document.querySelector('output').textContent.length>0,undefined,{timeout:60000})
  assert.equal(await p.locator('#original').getAttribute('aria-pressed'),'true')
  assert.equal(await p.locator('#rig').isVisible(),false)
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
  await click('#rig')
  await p.selectOption('#rate','1')
  for(let id=0;id<6;id++){
    await p.locator('header select').first().selectOption({index:id})
    await p.locator('header select').last().selectOption({index:id%3})
    await seek(id===4?.36:.87)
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
  await p.setViewportSize({width:390,height:845})
  await frame()
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
  await click('#game')
  await seek(.44)
  assert.deepEqual(await p.locator('header span:first-child').allTextContents(),['Волк','Заяц-беляк'])
  await screenshot('small')
  assert.deepEqual(issues,[])
  console.log('Offline sources, game actions, linked comparison, rig overlay, stepping, playback, seeking and small viewport passed.')
} catch(error){
  console.error(issues)
  await screenshot('failure').catch(()=>{})
  throw error
} finally{
  await b.close()
}
