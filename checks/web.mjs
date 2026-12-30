/** Real HTTP responses with manual gates for the cover, engine, audio and
 * the second half of a model. No reliance on a fast network or CDP timing. */
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,readFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {chromium} from '@playwright/test'
import {serve} from '../tools/preview.mjs'

const html=readFileSync('dist/web/index.html','utf8')
const manifest=JSON.parse(html.match(/window\.gameFiles=(.*?);\n/)[1])
const pathFor=key=>manifest[key].url.slice(1)
const keyFor=new Map(Object.keys(manifest).map(key=>[pathFor(key),key]))
const required=Object.keys(manifest).filter(key=>!key.endsWith('.mp3')&&!key.endsWith('-hd.webp'))
const detailed=Object.keys(manifest).filter(key=>key.endsWith('-hd.webp'))
assert.deepEqual(detailed.toSorted(),['blood-hd.webp','faces-hd.webp','fibre-hd.webp','gneiss-hd.webp','ice-hd.webp','mask-hd.webp'])
const webSize=Buffer.byteLength(html)
const total=required.reduce((sum,key)=>sum+manifest[key].bytes,0)
assert.ok(webSize<80000)
assert.ok(!html.includes('base64,')&&!html.includes('window.data='))
for(const [path,key] of keyFor)assert.equal(readFileSync('dist/web'+path).length,manifest[key].bytes)
const out='work/browser'
mkdirSync(out,{recursive:true})
const gate=()=>Promise.withResolvers()
const cover=gate(),engine=gate(),audio=gate(),model=gate(),second=gate()
const scenario2=gate(),surfaces=gate(),surfaceRequests=gate(),retried=gate()
let mode='cold'
const counts=new Map()
const requests=[]
const count=k=>counts.get(k)??0
const server=createServer(async(req,res)=>{
  const path=req.url.split('?')[0],key=keyFor.get(path)??path
  counts.set(key,count(key)+1)
  requests.push(req.url)
  if(mode==='surfaces'&&detailed.includes(key)){
    if(detailed.every(k=>count(k)>0))surfaceRequests.resolve()
    if(count(detailed[0])===2)retried.resolve()
  }
  if(mode==='surfaces'&&key===detailed[0]&&count(key)===1){
    await surfaces.promise
    return res.writeHead(503).end('offline')
  }
  if(mode==='cold'){
    if(path.startsWith('/assets/cover-')||path.endsWith('.woff2'))await cover.promise
    if(keyFor.has(path)){
      if(key==='engine')await engine.promise
      if(key.endsWith('.mp3'))await audio.promise
      if(key==='wolf.skin'){
        const data=readFileSync('dist/web'+path)
        const split=Math.floor(data.length/2)
        res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':data.length,'Cache-Control':'private, max-age=31536000, immutable'})
        await model.promise
        res.write(data.subarray(0,split))
        await second.promise
        return res.end(data.subarray(split))
      }
    }
  }
  if(mode==='recover'){
    if(key==='engine'&&count(key)===1){
      await scenario2.promise
      return res.writeHead(503).end('offline')
    }
    if(key==='wolf.skin'&&count(key)===1){
      await scenario2.promise
      return res.writeHead(200,{'Content-Type':'application/octet-stream'}).end('truncated')
    }
    if(key==='raven.mp3')return res.writeHead(404).end()
  }
  serve(req,res)
})
server.listen(0,'127.0.0.1')
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),
  args:['--enable-unsafe-swiftshader']
})
const issues=[]
let p
async function page(){
  const q=await browser.newPage({viewport:{width:1176,height:690}})
  q.setDefaultTimeout(120000)
  q.on('pageerror',err=>issues.push(err.message))
  q.on('console',msg=>{if(msg.type()==='error'&&!msg.text().includes('Failed to load resource'))issues.push(msg.text().slice(-600))})
  q.on('request',req=>{if(!req.url().startsWith(origin+'/')&&!/^(data:|blob:)/.test(req.url()))issues.push(req.url())})
  await q.addInitScript(()=>{
    const trace=window.trace={frames:[],stages:[],readyTimes:[],first:[],calls:0}
    document.addEventListener('DOMContentLoaded',()=>{
      const el=id=>document.getElementById(id)
      const stage=el('stage'),progress=el('progress')
      new MutationObserver(()=>trace.stages.push(stage.textContent)).observe(stage,{childList:true})
      new MutationObserver(()=>trace.frames.push(progress.value)).observe(progress,{attributes:true,attributeFilter:['value']})
      new MutationObserver(()=>{
        if(!el('hud').hidden)trace.first.push(el('time').textContent)
      }).observe(el('hud'),{attributes:true,attributeFilter:['hidden']})
      el('start').addEventListener('click',()=>{
        trace.calls++
        trace.readyTimes.push(!el('loading').hidden&&el('start').disabled)
      })
    })
  })
  return q
}
const snap=name=>p.screenshot({path:out+'/web-'+name+'.jpg',quality:94,timeout:60000})
const waitLoad=()=>p.waitForFunction(()=>!document.getElementById('hud').hidden||!document.getElementById('error').hidden,undefined,{timeout:85000})
const text=s=>p.locator(s).textContent()
const vis=s=>p.locator(s).isVisible()
const progress=()=>p.locator('#progress').evaluate(x=>x.value)
const trace=()=>p.evaluate(()=>window.trace)
const waitForPercent=n=>p.waitForFunction(n=>document.getElementById('progress').value===n,n)
const start=async()=>{
  await p.click('#start')
  assert.equal(await vis('#loading'),true)
  assert.equal(await vis('#hud'),false)
  assert.equal(await text('#time'),'03:00')
  assert.equal(await p.locator('#start').isDisabled(),true)
}
const inHunt=async()=>{
  await waitLoad()
  if(await vis('#error'))throw Error((await text('#errorText'))+': '+issues.join(', '))
  assert.ok(await vis('#hud'))
  assert.ok(!await vis('#loading'))
  assert.ok((await trace()).first.every(s=>s==='03:00'))
}
async function startupChecks(){
  p=await page()
  const main=await p.goto(origin+'/',{waitUntil:'domcontentloaded'})
  assert.equal(main.status(),200)
  assert.equal(await vis('#start'),true)
  await p.waitForFunction(()=>performance.getEntriesByType('resource').some(r=>r.name.includes('bark-')))
  assert.equal(await p.evaluate(()=>document.getElementById('photo').complete),false)
  assert.equal(await p.evaluate(()=>document.readyState),'interactive')
  await p.click('[data-level=normal]')
  await p.click('#cover [data-action=guide]')
  await p.click('[data-animal=fox]')
  await start()
  await p.evaluate(()=>document.getElementById('start').click())
  await p.keyboard.press('Enter')
  assert.deepEqual((await trace()).readyTimes,[true])
  assert.equal(await text('#targetName'),'Лисица')
  cover.resolve()
  await p.evaluate(()=>document.fonts.ready)
  await p.locator('#photo').evaluate(e=>e.decode())
  const missing=manifest['wolf.skin'].bytes
  const base=total-missing-manifest.engine.bytes
  await waitForPercent(Math.floor(100*base/total))
  await snap('loading')
  for(const [width,height] of [[320,568],[390,844],[568,320],[768,1024],[1366,768]]){
    await p.setViewportSize({width,height})
    const good=await p.locator('#loading').evaluate(e=>{
      const a=e.getBoundingClientRect(),b=document.getElementById('legend').getBoundingClientRect()
      return e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1&&a.top>0&&a.left>=0&&a.right<=innerWidth+1&&a.bottom<=b.top
    })
    assert.ok(good,'Progress fits '+width+'x'+height)
    if(width===320||width===1366)await snap('loading-'+width)
  }
  await p.setViewportSize({width:980,height:600})
  model.resolve()
  await waitForPercent(Math.floor(100*(base+Math.floor(missing/2))/total))
  engine.resolve()
  await waitForPercent(Math.floor(100*(total-Math.ceil(missing/2))/total))
  assert.equal(await text('#time'),'03:00')
  assert.ok(!await vis('#hud'))
  second.resolve()
  await inHunt()
  assert.match(await text('#modeLabel'),/Обычный/)
  assert.match(await text('#job'),/лисицу/)
  const marks=await trace()
  assert.deepEqual(marks.first,['03:00'])
  assert.ok(marks.stages.includes('Готовим лес и зверей…')&&marks.stages.includes('Готовим первый кадр…'))
  assert.equal(await progress(),100)
  assert.ok(marks.frames.every((n,i,a)=>i===0||n>=a[i-1]))
  assert.ok(required.every(k=>count(k)===1))
  assert.equal(marks.calls,1)
  audio.resolve()
  await snap('started')
  console.log('Cold menu',webSize,'bytes, required files',total,'bytes. Early click, streamed progress, delays, settings, silent startup and first frame OK.')
  for(const level of ['easy','hard']){
    await p.keyboard.press('Escape')
    await p.click('#paused [data-action=menu]')
    await p.click('[data-level='+level+']')
    await p.click('#start')
    await inHunt()
    assert.match(await text('#modeLabel'),level==='easy'?/Лёгкий/:/Сложный/)
    assert.equal(await vis('#pin'),level==='easy')
  }
  assert.ok(required.every(k=>count(k)===1))
  const earlier=requests.length
  mode='warm'
  await p.reload({waitUntil:'domcontentloaded'})
  await p.waitForFunction(()=>performance.getEntriesByType('resource').some(r=>r.name.includes('wolf.skin-')))
  assert.equal(await text('#targetName'),'Лисица')
  assert.equal(await p.locator('[data-level=hard]').getAttribute('aria-pressed'),'true')
  await p.keyboard.press('Enter')
  await inHunt()
  assert.deepEqual(requests.slice(earlier).filter(x=>keyFor.has(x.split('?')[0])&&!x.endsWith('.mp3')),[])
  console.log('All difficulty modes, in-session reuse, browser cache and persistent choices OK.')
  await p.close()
  counts.clear()
  mode='recover'
  p=await page()
  await p.goto(origin+'/',{waitUntil:'domcontentloaded'})
  await start()
  await p.waitForFunction(()=>document.getElementById('progress').value>50)
  scenario2.resolve()
  await p.waitForSelector('#error [data-action=retry]')
  assert.equal(await vis('#hud'),false)
  assert.equal(await vis('[data-action=reload]'),false)
  assert.equal(await text('#time'),'03:00')
  assert.match(await text('#errorText'),/соединение/)
  await snap('retry')
  await p.click('[data-action=retry]')
  await inHunt()
  assert.equal(count('engine'),2)
  assert.equal(count('wolf.skin'),2)
  for(const k of required)if(k!=='engine'&&k!=='wolf.skin')assert.equal(count(k),1,k)
  console.log('Retry after HTTP 503 and truncated response, optional audio failure, reuse of successful files OK.')
  await p.close()
  counts.clear()
  mode='immediate'
  p=await page()
  await p.addInitScript(()=>{
    // Click at the earliest observable moment, before the prefetch paint.
    new MutationObserver((records,self)=>{
      const start=document.getElementById('start')
      if(!start||start.closest('[hidden]'))return
      self.disconnect()
      start.click()
      window.immediate=!document.getElementById('loading').hidden&&start.disabled
      window.dispatchEvent(new Event('blur'))
    }).observe(document,{subtree:true,attributes:true,attributeFilter:['hidden']})
  })
  await p.goto(origin+'/',{waitUntil:'domcontentloaded'})
  assert.ok(await p.evaluate(()=>window.immediate))
  await p.waitForSelector('#paused',{timeout:85000})
  assert.equal(await text('#time'),'03:00')
  assert.equal(await vis('#hud'),false)
  for(const k of required)assert.equal(count(k),1,k)
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await p.click('#paused [data-action=resume]')
  await inHunt()
  assert.deepEqual(issues,[])
  console.log('Earliest possible click, focus lost during startup, pause and resume at 03:00 OK.')
  assert.ok(detailed.every(k=>!count(k)),'No HD files on low quality')
  await p.close()
}
try{
  if(!process.env.HD_ONLY)await startupChecks()
  counts.clear()
  mode='surfaces'
  p=await page()
  await p.setViewportSize({width:672,height:378})
  await p.addInitScript(()=>localStorage.setItem('sled.1',JSON.stringify({quality:'medium',muted:true})))
  // Software renderers may take longer than the download inactivity limit
  // to compile their first shaders. Both a timeout and a 503 must recover.
  const failedSurface=gate()
  const hdKey=pathFor(detailed[0])
  p.on('response',resp=>{
    if(resp.url().endsWith(hdKey)&&resp.status()===503)failedSurface.resolve('503')
  })
  p.on('requestfailed',req=>{
    if(req.url().endsWith(hdKey))failedSurface.resolve('timeout')
  })
  await p.goto(origin+'/',{waitUntil:'domcontentloaded'})
  await start()
  await inHunt()
  await p.keyboard.press('Escape')
  assert.equal(await progress(),100)
  // The playing state is independent of queued optional HTTP requests.
  // Wait on actual server receipts, not on the time needed to compile GL.
  const received=async (promise,reason)=>Promise.race([promise,new Promise((_,reject)=>{
    AbortSignal.timeout(30000).addEventListener('abort',()=>reject(Error(reason)))
  })])
  await received(surfaceRequests.promise,'Missing optional request')
  for(const k of detailed)assert.equal(count(k),1,k)
  surfaces.resolve()
  await p.waitForLoadState('networkidle')
  await p.waitForFunction(n=>performance.getEntriesByType('resource').filter(r=>r.name.includes('-hd-')).length>=n,detailed.length)
  const timeout=AbortSignal.timeout(10000)
  const error=await Promise.race([failedSurface.promise,
    new Promise((_,reject)=>timeout.addEventListener('abort',()=>reject(Error('Expected failed HD request'))))])
  console.log('Optional layer response',error)
  assert.equal(await vis('#error'),false)
  await p.locator('#paused [data-action=restart]').evaluate(e=>e.click())
  await inHunt()
  await p.keyboard.press('Escape')
  await received(retried.promise,'No retry for the missing material')
  assert.equal(count(detailed[0]),2)
  for(const k of [...required,...detailed.slice(1)])assert.equal(count(k),1,k)
  assert.deepEqual(issues,[])
  console.log('Delayed and failed HD maps leave the hunt playable. Only the missing layer is retried.')
} catch(error){
  if(p&&!p.isClosed()){
    console.error(await trace().catch(()=>null),counts,issues)
    await snap('failure').catch(()=>{})
  }
  throw error
} finally{
  for(const g of [cover,engine,audio,model,second,scenario2,surfaces])g.resolve()
  await browser.close()
  server.closeAllConnections()
  server.close()
}
