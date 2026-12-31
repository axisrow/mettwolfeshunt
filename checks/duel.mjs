import {chromium} from '@playwright/test'
import {existsSync} from 'node:fs'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {duelServer} from '../tools/duel.mjs'

const browser=await chromium.launch({
  args:['--enable-unsafe-swiftshader'],
  executablePath:process.env.CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined)
})
let offset=0
const server=duelServer(()=>performance.now()+offset).listen(0,'127.0.0.1')
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
const errors=[]
async function client(url){
  const page=await browser.newPage()
  page.on('pageerror',err=>errors.push(err))
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
  await page.addInitScript(()=>{
    window.draws=0
    const gl=WebGL2RenderingContext.prototype
    const draw=gl.drawElements
    gl.drawElements=function(...args){
      if(this.canvas.id==='world')window.draws++
      return draw.apply(this,args)
    }
  })
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort())
  await page.goto(url)
  await page.waitForSelector('form',{timeout:60000})
  return page
}
try{
  const wolf=await client(origin)
  await wolf.getByText('Создать',{exact:true}).click()
  const hare=await client(await wolf.locator('#room a').evaluate(a=>a.href))
  assert.equal(await hare.locator('select').inputValue(),'hare')
  await hare.getByText('Войти',{exact:true}).click()
  const both=async phase=>Promise.all([wolf,hare].map(page=>
    page.waitForSelector('output[data-phase="'+phase+'"]',{timeout:10000})))
  await both('playing')
  for(const [page,role] of [[wolf,'wolf'],[hare,'hare']]){
    await page.waitForSelector('#world[data-role="'+role+'"]',{timeout:10000})
  }
  const draws=page=>page.evaluate(()=>window.draws)
  const initial=await Promise.all([wolf,hare].map(draws))
  assert.ok(initial.every(n=>n>0))
  const rendered=(phase,round)=>Promise.all([wolf,hare].map(page=>
    page.waitForSelector('#world[data-phase="'+phase+'"][data-round="'+round+'"]')))
  const seen=new Map()
  for(const page of [wolf,hare]){
    page.on('response',async r=>{
      if(r.url()===origin+'/play'&&!page.isClosed()){
        const state=await r.json().catch(()=>null)
        if(state)seen.set(page,state)
      }
    })
  }
  async function synced(condition){
    for(let i=0;i<100;i++){
      if(seen.size===2&&[...seen.values()].every(condition))return
      await new Promise(resolve=>setTimeout(resolve,50))
    }
    assert.fail('Clients did not receive expected state')
  }
  await wolf.keyboard.down('ArrowUp')
  await synced(s=>s.wolf.z-s.hare.z<5.4)
  await wolf.keyboard.press('Space')
  await wolf.keyboard.up('ArrowUp')
  await both('capture')
  await synced(s=>s.winner==='wolf')
  await rendered('capture',1)
  assert.ok(await draws(wolf)>initial[0]&&await draws(hare)>initial[1])
  assert.deepEqual(seen.get(wolf).wolf,seen.get(hare).wolf)
  assert.deepEqual(seen.get(wolf).pose,seen.get(hare).pose)
  assert.equal(seen.get(wolf).pose.contact.quarry.kind,'hare')
  for(const page of [wolf,hare])await page.locator('#again').click()
  await both('playing')
  await hare.keyboard.down('ArrowUp')
  await synced(s=>s.round===2&&s.hare.z<44)
  await rendered('playing',2)
  for(const state of seen.values()){
    assert.equal(state.pose.phase,'hunt')
    assert.equal(state.pose.contact,undefined)
    assert.ok(state.hare.escape>0)
  }
  await hare.keyboard.up('ArrowUp')
  // Advance only after both real clients have polled. Keep every jump below
  // the disconnect threshold and exercise the full three-minute simulation.
  while(seen.get(wolf).phase==='playing'){
    const previous=seen.get(wolf).timeLeft
    offset+=2000
    await synced(s=>s.round===2&&s.timeLeft<=Math.max(0,previous-1.9))
  }
  await both('survival')
  await rendered('survival',2)
  await synced(s=>s.winner==='hare'&&s.timeLeft===0)
  for(const page of [wolf,hare])await page.locator('#again').click()
  await both('playing')
  await rendered('playing',3)
  await hare.close()
  await wolf.waitForSelector('output[data-phase="forfeit"]',{timeout:9000})
  await wolf.waitForSelector('#world[data-phase="forfeit"]')
  assert.match(await wolf.locator('output').innerText(),/Волк победил/)
  assert.deepEqual(errors,[])
  console.log('Two WebGL contexts: invite, capture, rematches, hare movement, survival and forfeit passed')
}finally{
  await browser.close()
  server.close()
}
