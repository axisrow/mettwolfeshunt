/** Validate the same evidence shown in the private preview and in the
 * standalone project, including controls that do not need a mouse. */
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from '@playwright/test'
import {serve} from '../tools/preview.mjs'

const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined)
})
// Mirror the repository layout over loopback as well as the deployed paths.
// The same whitelist applies to both. Chromium on managed hosts may block
// navigation to file URLs.
const server=createServer((req,res)=>{
  const file=req.url
  if(file==='/preview/Comparison.html')req.url='/comparison/'
  if(file==='/preview/Pursuit.html')req.url='/pursuit/'
  if(file.startsWith('/preview/comparison/'))req.url=file.slice('/preview'.length)
  if(/^\/preview\/Pursuit\.(mp4|webp)$/.test(file))req.url='/pursuit/'+file.split('/').pop()
  serve(req,res)
})
const root='work/visual/layout'
mkdirSync(root,{recursive:true})
const errors=[]
const dims=[[2048,1152],[1920,1080],[1536,864],[1366,768],[1280,720],[1024,768],
  [896,414],[850,590],[800,600],[750,540],[710,520],[667,375],[568,320],[390,844],[360,800],[320,568]]
const names=['entry','profile','quarter','face','forest','signal','leap','contact']
const pg=await browser.newPage({viewport:{width:1920,height:1080}})
pg.on('pageerror',e=>errors.push(e.message))
const visible=async shot=>{
  await pg.waitForFunction(name=>document.querySelector('.status').hidden
    &&document.querySelector('#new').src.endsWith('/'+name+'-after.webp')
    &&document.querySelector('#past').src.endsWith('/'+name+'-before.webp'),shot)
  assert.equal(await pg.locator('nav [aria-pressed=true]').getAttribute('data-shot'),shot)
  const hash=['profile','quarter','face'].includes(shot)?'#portrait':'#turn'
  assert.equal(await pg.locator('#motion').evaluate(a=>a.hash),hash)
  const videoHash=hash==='#turn'&&shot!=='entry'?'#'+shot:''
  assert.equal(await pg.locator('#film').evaluate(a=>a.hash),videoHash)
  assert.ok(await pg.locator('img').evaluateAll(imgs=>imgs.length===2&&imgs.every(
    i=>i.complete&&i.naturalWidth===1920&&i.naturalHeight===1080)))
}
const layout=async name=>{
  for(const [width,height] of dims){
    await pg.setViewportSize({width,height})
    const sizes=await pg.evaluate(()=>{
      const body=document.documentElement
      const nodes=Array.from(document.querySelectorAll('header a,header h1,nav button,footer a,footer button,footer p,.tools button,video'))
        .filter(el=>el.getClientRects().length)
      const bad=[]
      for(const [i,el] of nodes.entries()){
        const a=el.getBoundingClientRect()
        if(a.left<-.5||a.right>innerWidth+.5)bad.push(el.textContent+' clipped')
        for(const other of nodes.slice(0,i)){
          const b=other.getBoundingClientRect()
          if(a.left+.5<b.right&&a.right-.5>b.left&&a.top+.5<b.bottom&&a.bottom-.5>b.top)
            bad.push([el.textContent.trim(),other.textContent.trim()])
        }
      }
      return {page:[body.scrollWidth,body.scrollHeight],bad}
    })
    await pg.screenshot({path:root+'/'+name+'-'+width+'.jpg',quality:90,fullPage:true})
    console.log(name,width,height,sizes)
    assert.ok(sizes.page[0]<=width+1&&sizes.page[1]<=height+1,'page exceeds '+width+'×'+height)
    assert.deepEqual(sizes.bad,[])
  }
}
try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const url='http://127.0.0.1:'+server.address().port
  const story=url+'/comparison/'
  const film=url+'/pursuit/'
  assert.equal((await fetch(url+'/comparison',{redirect:'manual'})).status,308)
  assert.equal((await fetch(story+'unknown.webp')).status,404)
  const clip=await fetch(film+'Pursuit.mp4',{headers:{Range:'bytes=2048-2123'}})
  assert.equal(clip.status,206)
  assert.equal((await clip.arrayBuffer()).byteLength,76)
  await pg.goto(story+'#profile')
  await visible('profile')
  const input=pg.locator('input')
  assert.equal(await input.inputValue(),'24')
  assert.equal(await pg.locator('.brand').getAttribute('href'),'https://www.youtube.com/@mreflow')
  await layout('compare')
  await pg.setViewportSize({width:1366,height:768})
  const zoom=pg.locator('#zoom')
  await zoom.focus()
  await pg.keyboard.press('Space')
  assert.equal(await zoom.getAttribute('aria-pressed'),'true')
  for(const shot of names){
    await pg.locator('[data-shot='+shot+']').click()
    await visible(shot)
    assert.equal(await input.inputValue(),await pg.locator('[data-shot='+shot+']').getAttribute('data-split'))
    const [before,after,frame]=await Promise.all(['#past','#new','figure'].map(s=>pg.locator(s).boundingBox()))
    assert.deepEqual(before,after)
    assert.ok(Math.abs(after.width/frame.width-2)<.0001)
    assert.ok(after.x<frame.x && after.y<frame.y)
    assert.ok(after.x+after.width>frame.x+frame.width && after.y+after.height>frame.y+frame.height)
    await pg.screenshot({path:root+'/compare-zoom-'+shot+'.jpg',quality:92})
  }
  await zoom.click()
  assert.equal(await zoom.getAttribute('aria-pressed'),'false')
  assert.deepEqual(await pg.locator('#past').boundingBox(),await pg.locator('figure').boundingBox())
  for(const [mode,value] of [['0',0],['100',100],['auto',24]]){
    await pg.locator('[data-value="'+mode+'"]').click()
    assert.equal(await pg.locator('input').inputValue(),String(value))
    assert.equal(await pg.locator('figure').evaluate(el=>el.style.getPropertyValue('--split')),value+'%')
    assert.equal(await pg.locator('.options [data-value][aria-pressed=true]').getAttribute('data-value'),mode)
  }
  await input.focus()
  await pg.keyboard.press('ArrowRight')
  assert.equal(await input.inputValue(),'25')
  await pg.locator('[data-shot=forest]').click()
  await visible('forest')
  assert.equal(await input.inputValue(),'25')
  await pg.locator('[data-value=auto]').click()
  assert.equal(await input.inputValue(),'26')
  await input.focus()
  await pg.keyboard.press('Home')
  assert.equal(await pg.locator('figure').getAttribute('data-edge'),'left')
  await pg.keyboard.press('End')
  assert.equal(await pg.locator('figure').getAttribute('data-edge'),'right')
  const box=await input.boundingBox()
  await pg.mouse.click(box.x+box.width*.64,box.y+box.height*.52)
  assert.ok(Math.abs((await input.inputValue())-64)<=1)
  const manual=await input.inputValue()
  await pg.evaluate(()=>{for(const el of document.querySelectorAll('[data-shot]'))el.click()})
  await visible('contact')
  assert.equal(await input.inputValue(),manual)
  await pg.locator('#film').click()
  await pg.waitForURL(film+'#contact')
  await pg.waitForFunction(()=>document.querySelector('video').readyState>=1)
  const meta=await pg.locator('video').evaluate(v=>[v.videoWidth,v.videoHeight,v.duration])
  console.log('Recording',meta)
  assert.ok(Math.abs(meta[2]-560/30)<.08)
  assert.deepEqual(meta.slice(0,2),[1920,1080])
  const atFrame=async n=>{
    const start=performance.now()
    await pg.waitForFunction(n=>{
      const v=document.querySelector('video')
      return v.paused&&!v.seeking&&!v.controls&&v.readyState>=2&&Math.floor(v.currentTime*30)===n
        &&document.querySelector('#frame').textContent===String(n+1)
    },n,{timeout:15000}).catch(async e=>{
      console.error('Requested frame',n,await pg.evaluate(()=>{
        const v=document.querySelector('video')
        return {hash:location.hash,at:v.currentTime,ready:v.readyState,network:v.networkState,paused:v.paused,
          seeking:v.seeking,error:v.error?.message,display:document.querySelector('#frame').textContent}
      }))
      throw e
    })
    console.log('Frame',n+1,'ready in',Math.round(performance.now()-start),'ms')
  }
  await atFrame(518)
  assert.equal(await pg.locator('.compare').evaluate(a=>a.hash),'#contact')
  await layout('pursuit')
  await pg.setViewportSize({width:1366,height:768})
  await pg.locator('[data-step="-1"]').click()
  await atFrame(517)
  await pg.keyboard.press('Period')
  await atFrame(518)
  await pg.goto(film+'#leap')
  await atFrame(407)
  assert.equal(await pg.locator('.compare').evaluate(a=>a.hash),'#leap')
  await pg.screenshot({path:root+'/pursuit-leap.jpg',quality:94})
  await pg.keyboard.press('Comma')
  await atFrame(406)
  await pg.locator('[data-step="1"]').click()
  await atFrame(407)
  await pg.evaluate(()=>{for(let i=0;i<9;i++)document.querySelector('[data-step="1"]').click()})
  await atFrame(416)
  await pg.goto(film+'#signal')
  await atFrame(383)
  await pg.screenshot({path:root+'/pursuit-signal.jpg',quality:94})
  for(const speed of [0.5,1,0.25]){
    await pg.locator('[data-rate="'+speed+'"]').click()
    await pg.waitForFunction(speed=>document.querySelector('video').playbackRate===speed&&
      Number(document.querySelector('[data-rate][aria-pressed=true]').dataset.rate)===speed,speed)
  }
  await pg.locator('#toggle').click()
  await pg.waitForFunction(()=>document.querySelector('#toggle').getAttribute('aria-pressed')==='true'&&
    document.querySelector('video').controls)
  await pg.locator('#toggle').click()
  await pg.waitForFunction(()=>document.querySelector('#toggle').getAttribute('aria-pressed')==='false')
  await pg.locator('[data-start="12"]').click()
  await pg.waitForFunction(()=>{
    const v=document.querySelector('video')
    return v.currentTime>=12&&v.readyState>=2&&!v.paused&&v.controls
  })
  await pg.locator('.compare').click()
  await visible('signal')
  await pg.goto(url+'/preview/Comparison.html#forest')
  await visible('forest')
  assert.equal(await pg.locator('.play').getAttribute('href'),'../dist/index.html')
  assert.equal(await pg.locator('#motion').getAttribute('href'),'Motion.html#turn')
  await pg.locator('#film').click()
  assert.match(pg.url(),/\/preview\/Pursuit\.html#forest$/)
  await atFrame(207)
  await pg.screenshot({path:root+'/pursuit-forest.jpg',quality:94})
  await pg.locator('video').click()
  await pg.waitForFunction(()=>!document.querySelector('video').paused&&document.querySelector('video').controls,
    null,{timeout:5000})
  await pg.locator('#toggle').click()
  await pg.locator('.compare').click()
  await visible('forest')
  assert.deepEqual(errors,[])
  console.log('Comparison, seeking and both sets of relative links passed')
}finally{
  await browser.close()
  server.close()
}
