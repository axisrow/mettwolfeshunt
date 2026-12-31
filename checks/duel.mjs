import {chromium} from '@playwright/test'
import {existsSync} from 'node:fs'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {duelServer} from '../tools/duel.mjs'

const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined)
})
const server=duelServer().listen(0,'127.0.0.1')
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
const errors=[]
async function client(url){
  const page=await browser.newPage()
  page.on('pageerror',err=>errors.push(err))
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort())
  await page.goto(url)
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
  assert.deepEqual(seen.get(wolf).wolf,seen.get(hare).wolf)
  for(const page of [wolf,hare])await page.locator('#again').click()
  await both('playing')
  await hare.keyboard.down('ArrowUp')
  await synced(s=>s.round===2&&s.hare.z<44)
  await hare.close()
  await wolf.waitForSelector('output[data-phase="forfeit"]',{timeout:9000})
  assert.match(await wolf.locator('output').innerText(),/Волк победил/)
  assert.deepEqual(errors,[])
  console.log('Two isolated contexts: invite, capture, rematch, hare movement and forfeit passed')
}finally{
  await browser.close()
  server.close()
}
