/** Serve the downloadable HTML from memory to a browser with networking off. */
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {chromium} from '@playwright/test'

const b=await chromium.launch({
  executablePath:process.env.CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),
  args:['--enable-unsafe-swiftshader']
})
const out='work/browser'
mkdirSync(out,{recursive:true})
const p=await b.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'})
p.setDefaultTimeout(75000)
const html=readFileSync(resolve(process.argv[2]||'dist/index.html'))
const url='http://localhost:3000/'
const target='https://www.youtube.com/@mreflow'
const requests=[],issues=[]
p.on('pageerror',err=>issues.push(String(err)))
p.on('console',m=>{if(m.type()==='error')issues.push(m.text().slice(-800))})
await p.route(url,route=>route.fulfill({status:200,body:html,contentType:'text/html; charset=utf-8'}))
// Verify the actual hit target while keeping the channel offline.
p.context().on('request',req=>{
  if(req.url()!==url&&!/^(data:|blob:)/.test(req.url()))requests.push(req.url())
})
await p.context().setOffline(true)
const snap=async name=>p.screenshot({path:out+'/file-'+name+'.jpg',quality:94})
const press=key=>p.keyboard.press(key)
const focus=()=>p.evaluate(()=>document.activeElement?.id||document.activeElement?.tagName)
async function layout(name){
  const diagnostics=await p.evaluate(()=>{
    const rect=s=>document.querySelector(s).getBoundingClientRect()
    const hit=(a,b)=>a.top<=b.bottom&&a.bottom>=b.top&&a.left<=b.right&&a.right>=b.left
    const problems=[]
    if(document.querySelector('#legend .mobile').getClientRects().length)problems.push('touch legend on desktop')
    for(const s of ['#place','h1 a','#levels','#modeInfo','#launch','#legend','#toolbar','#start','#targetName']){
      const box=rect(s)
      if(box.left<-1||box.right>innerWidth+1||box.top<-1||box.bottom>innerHeight+1||box.width<2)problems.push([s,box.toJSON()])
    }
    for(const [a,b] of [['#legend','#launch'],['#toolbar','#place'],['#toolbar','h1'],['#place','h1'],['#place','#kicker']]){
      if(rect(b).width>0&&hit(rect(a),rect(b)))problems.push([a,b])
    }
    return problems
  })
  if(diagnostics.length)await snap('layout-'+name)
  assert.deepEqual(diagnostics,[],name)
}

try{
  await p.goto(url)
  await p.evaluate(()=>document.fonts.ready)
  await layout('initial')
  await snap('title')
  assert.equal(await p.locator('h1 a').getAttribute('href'),target)
  assert.deepEqual(requests,[])
  await p.evaluate(()=>document.addEventListener('click',e=>{
    const a=e.target.closest('a')
    e.preventDefault()
    window.clickResult=[a?.href,a?.target,a?.relList.contains('noopener')]
  },{once:true}))
  await p.click('h1 a')
  assert.deepEqual(await p.evaluate(()=>window.clickResult),[target,'_blank',true])
  assert.equal(p.url(),url)
  assert.deepEqual(requests,[])
  await p.click('[data-level=hard]')
  await p.click('#cover [data-action=guide]')
  await press('Digit2')
  await p.click('#toolbar [data-action=settings]')
  assert.equal(await focus(),'quality')
  assert.ok(await p.locator('#frameInfo').isHidden())
  await p.selectOption('#quality','medium')
  await p.locator('#quality').focus()
  await press('Tab')
  assert.equal(await focus(),'volume')
  await press('ArrowLeft')
  const volume=await p.locator('#volume').inputValue()
  await press('Tab')
  assert.equal(await focus(),'SUMMARY')
  await press('Enter')
  await press('Tab')
  assert.equal(await focus(),'A')
  await p.locator('#sources a').last().scrollIntoViewIfNeeded()
  await snap('sources')
  await press('Escape')
  await p.reload()
  await p.evaluate(()=>document.fonts.ready)
  assert.equal(await p.locator('[data-level=hard]').getAttribute('aria-pressed'),'true')
  assert.equal(await p.locator('#targetName').innerText(),'Косуля')
  await p.click('#toolbar [data-action=settings]')
  assert.equal(await p.locator('#quality').inputValue(),'medium')
  assert.equal(await p.locator('#volume').inputValue(),volume)
  assert.ok(!await p.locator('#sources').evaluate(e=>e.open))
  await snap('settings')
  await press('Tab')
  await press('Tab')
  await press('Tab')
  assert.equal(await p.evaluate(()=>document.activeElement.matches('#settings .primary')),true)
  await press('Space')
  assert.ok(!await p.isVisible('#settings'))
  // The same twelve sizes with the text lengths of each language.
  for(const lang of ['ru','en','zh-Hans']){
    await p.setViewportSize({width:1366,height:768})
    await p.locator('#language').selectOption(lang)
    const shot=name=>snap((lang==='ru'?'':lang+'-')+name)
    for(const [width,height] of [[320,568],[360,740],[390,844],[768,1024],[568,320],[667,375],[800,600],[1024,768],[1280,720],[1440,900],[1920,1080],[2560,1080]]){
      const name=width+'x'+height
      await p.setViewportSize({width,height})
      await layout(lang+' '+name)
      if([320,390,568,1280].includes(width))await shot(name)
      await p.click('#cover [data-action=guide]')
      assert.ok(await p.isVisible('#guide'))
      assert.ok(await p.locator('#guide').evaluate(el=>el.scrollWidth<=el.clientWidth+1),lang+' '+name)
      if([320,390,1280].includes(width))await shot('guide-'+name)
      await press('Escape')
    }
  }
  assert.deepEqual(issues,[])
  assert.deepEqual(requests,[])
  console.log('Offline file, channel link, persistent settings, keyboard navigation and 12 viewport sizes in three languages passed.')
}catch(e){
  await snap('failure').catch(()=>{})
  throw e
}finally{await b.close()}
