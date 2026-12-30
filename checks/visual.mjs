/** Capture the same camera and pursuit in each graphics revision. No external
 * requests, engine hooks or non-game graphics. Advance every simulation
 * frame, skipping only GPU draws between the requested reference frames.
 * WIDTH=1280 TAG=sample npm run check:visual -- entry forest leap
 * WEB=1 WIDTH=1920 TAG=web npm run check:visual -- forest signal leap contact
 * FILM=1 WIDTH=1920 TAG=pursuit npm run check:visual
 * ANIMAL=roe TAG=roe npm run check:visual -- signal leap contact */
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {chromium} from '@playwright/test'
import {PNG} from 'playwright-core/lib/utilsBundle'
import {serve} from '../tools/preview.mjs'

const width=Number(process.env.WIDTH??1920),quality=process.env.CHECK_QUALITY??'high'
const animal=process.env.ANIMAL??'hare'
// For each quarry, keep the same initial input, seed and 23-frame
// reaction time. These are replay keyframes, not game or physics settings.
const replays={hare:[374,416],roe:[610,652],boar:[283,325],fox:[444,488]}
assert.ok(Object.hasOwn(replays,animal))
const [signal,caught]=replays[animal],launch=signal+23
const web=process.env.WEB==='1'
const tag=process.env.TAG??animal+(web?'-web':'-capture'),out='work/visual/'+tag
assert.match(tag,/^[a-zA-Z0-9._-]+$/)
assert.ok(width>=640&&Number.isInteger(width/16))
const film=process.env.FILM==='1'
const full=process.argv.slice(2)
const standard=['entry','profile','quarter','face','forest','signal','leap','contact']
const requested=name=>!film&&(!full.length?standard:full).includes(name)
mkdirSync(film?out:'work/visual',{recursive:true})
const start=Date.now()
const angle=process.env.EGL?['--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--ozone-platform=headless']:[]
const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),
  args:['--enable-unsafe-swiftshader',...angle]
})
const page=await browser.newPage({viewport:{width,height:width*9/16},deviceScaleFactor:1})
const server=web?createServer(serve):null
let origin=''
const errors=[]
page.on('pageerror',err=>errors.push(err.message))
page.on('console',m=>{
  if(m.type()==='error')errors.push(m.text().slice(-2700))
  else if(m.type()==='info'&&m.text().includes('ANGLE'))console.log(m.text())
})
page.on('request',req=>{
  if(/^https?:/.test(req.url())&&!(origin&&req.url().startsWith(origin+'/')))errors.push(req.url())
})
page.on('response',resp=>{if(!resp.ok())errors.push(resp.url()+' '+resp.status())})
const info={}
// Blood is recognised by its colour alone: clearly red, with as little green
// as blue. The wolf's tawny coat and the straw keep more green than blue, and
// snow and its prints lean on blue. A pool lies in the shade of the animals
// and is dark; spray and fresh drops catch the sun and are bright.
const blood={}
const BLOOD=['bite','spray','land','rest','contact','crust','leave','away']
const POOL=['crust','away']
const capture=async (label,frame)=>{
  const stat=await page.evaluate(i=>window.advance(i),frame)
  if(errors.length)throw Error(errors.join('\n'))
  const video=typeof label==='number'
  if(!video||frame%20===0)console.log(label,Math.round((Date.now()-start)/1000)+'s',stat)
  const path=video?out+'/'+String(label).padStart(4,'0')+'.jpg':out+'-'+label+'.png'
  if(video)await page.screenshot({path,quality:96,timeout:180000})
  else await page.screenshot({path,timeout:180000})
  if(BLOOD.includes(label)){
    const {width,height,data}=PNG.sync.read(readFileSync(path))
    let spray=0,top=0
    // Where the prey lies in the last shots of the 1280-wide replay. At any
    // other width the pool is not measured, and the log says so.
    const box=width===1280&&POOL.includes(label)?{x0:900,y0:520,x1:1110,y1:562}:undefined
    let pool=box?0:undefined
    if(POOL.includes(label)&&!box)console.log('The pool under the prey is read only in a 1280-wide frame: not measured at',width)
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const i=(y*width+x)*4,r=data[i],g=data[i+1],b=data[i+2]
      if(g<r*.5&&b<r*.62&&r>30){
        spray++
        const light=.2126*r+.7152*g+.0722*b
        if(light>top)top=light
      }
      // A dried pool lies in the shade under the prey: dark, and only plainly red.
      if(pool!==undefined&&x>=box.x0&&x<box.x1&&y>=box.y0&&y<box.y1&&r-g>=14&&r-b>=8&&g-b<=6)pool++
    }
    blood[label]={spray,pool,top:Math.round(top)}
    console.log('Blood',label,blood[label])
  }
  if((label==='entry'||label==='profile')&&quality==='high'){
    const {width:w,height:h,data}=PNG.sync.read(readFileSync(path))
    // The grey mantle and snow in this rectangle should never be black.
    // Unbounded MSAA strand gradients once contaminated thousands of pixels.
    const [left,right,top,bottom]=label==='entry'?[.429,.568,.38,.8]:[.388,.60,.424,.567]
    let black=0
    for(let y=Math.floor(h*top);y<h*bottom;y++)for(let x=Math.floor(w*left);x<w*right;x++){
      const i=(y*w+x)*4
      if(Math.max(data[i],data[i+1],data[i+2])<=5)black++
    }
    console.log('Black pixels on the coat',label,black)
    assert.ok(black<.000045*w*h,'black spots on the coat')
  }
  info[label]=stat
  if(label==='signal')assert.match(stat.jump,/Прыгайте/)
  if(label==='contact'){
    assert.ok(stat.hidden)
    if(animal==='hare'&&quality==='high'&&width>=1280){
      // Top of the white hare's head in the deterministic closing shot.
      // A missing mip chain made the whole area as dark as the ear tips.
      const {width:w,height:h,data}=PNG.sync.read(readFileSync(path))
      const patch=[]
      for(let y=Math.round(h*.677);y<h*.694;y++){
        for(let x=Math.round(w*.653);x<w*.663;x++){
          const i=(y*w+x)*4
          patch.push((data[i]+data[i+1]+data[i+2])/3)
        }
      }
      const median=patch.sort((a,b)=>a-b)[patch.length>>1]
      console.log('White hare forehead, median RGB',Math.round(median))
      assert.ok(median>105,'Missing white fur texture on the hare')
    }
  }
}
try{
  const controlTime=()=>{
    let now=1000,queue=[]
    performance.now=()=>now
    window.requestAnimationFrame=fn=>queue.push(fn)
    window.tick=ms=>{now+=ms;const q=queue;queue=[];for(const f of q)f(now)}
    window.painting=()=>queue.length>1
  }
  if(server){
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    origin='http://127.0.0.1:'+server.address().port
    await page.addInitScript(controlTime)
    await page.goto(origin+'/')
  }else{
    await page.context().setOffline(true)
    await page.goto('about:blank')
    await page.evaluate(controlTime)
    await page.setContent(readFileSync('dist/index.html','utf8'),{timeout:120000})
  }
  await page.evaluate(()=>document.fonts.ready)
  await page.evaluate(({q,animal,launch,caught})=>{
    const el=s=>document.querySelector(s)
    window.tick(17)
    el('[data-level=easy]').click()
    el('#cover [data-action=guide]').click()
    el('[data-animal='+animal+']').click()
    el('#toolbar [data-action=settings]').click()
    el('#quality').value=q
    el('#quality').dispatchEvent(new Event('change'))
    el('#settings .primary').click()
    let state=3481
    Math.random=()=>{const v=Math.sin(++state*3.8567)*20323.34;return v-Math.floor(v)}
    const rng=Math.random
    Math.random=()=>{Math.random=rng;return 8.25/0x3fffffff}
    el('#start').click()
    const c=el('#world'),gl=c.getContext('webgl2')
    if(!gl)throw Error('WebGL 2 unavailable')
    const stats={calls:0,triangles:0}
    const samples=gl.getParameter(gl.SAMPLES)
    const id=gl.getExtension('WEBGL_debug_renderer_info')
    if(id)console.info(gl.getParameter(id.UNMASKED_RENDERER_WEBGL))
    let pos=0,draw=false
    for(const [name,index,num] of [['drawElements',1,-1],['drawArrays',2,-1],['drawElementsInstanced',1,4],['drawArraysInstanced',2,3],
      ['clear',0,-1],['blitFramebuffer',0,-1]]){
      const fn=gl[name].bind(gl)
      gl[name]=(...a)=>{
        if(!draw)return
        if(a[0]===gl.TRIANGLES){stats.calls++;stats.triangles+=a[index]/3*(num<0?1:a[num])}
        return fn(...a)
      }
    }
    // The full-resolution prey skin is first seen partway through the
    // approach. Never skip its texture upload or mip generation during a
    // skipped draw. Only the mirror target is regenerated every frame.
    const targets=new WeakSet()
    const attach=gl.framebufferTexture2D.bind(gl)
    gl.framebufferTexture2D=(...a)=>{
      if(a[3])targets.add(a[3])
      return attach(...a)
    }
    // Track bindings here to avoid a synchronous read back from WebGL
    // on every skipped reflection.
    const units=new Map()
    let active=gl.getParameter(gl.ACTIVE_TEXTURE)
    const activate=gl.activeTexture.bind(gl),bind=gl.bindTexture.bind(gl)
    gl.activeTexture=unit=>{active=unit;activate(unit)}
    gl.bindTexture=(target,texture)=>{
      if(target===gl.TEXTURE_2D)units.set(active,texture)
      bind(target,texture)
    }
    const mipmaps=gl.generateMipmap.bind(gl)
    gl.generateMipmap=target=>{
      if(draw||pos===0||target!==gl.TEXTURE_2D||!targets.has(units.get(active)))mipmaps(target)
    }
    const key=(code,on)=>window.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code,bubbles:true,cancelable:true}))
    // Both turns on foot, pursuit, jump on cue and release upon contact.
    const input={7:['ArrowLeft',true],17:['ArrowLeft',false],23:['ArrowRight',true],
      34:['ArrowRight',false],49:['ArrowUp',true],[launch]:['Space',true],[caught]:['ArrowUp',false]}
    window.advance=frame=>{
      stats.calls=stats.triangles=0
      if(frame<=0){draw=true;window.tick(-frame)}
      for(;pos<frame;pos++){
        draw=pos+1===frame
        if(input[pos])key(...input[pos])
        if(pos===launch)key('Space',false)
        window.tick(1000/30-.000001)
      }
      draw=false
      return {frame,pos,width:c.width,height:c.height,samples,
        time:el('#time').innerText,hidden:el('#hud').hidden,gap:el('#distance').textContent,
        jump:el('#bite').hidden?'':el('#bite').innerText,...stats}
    }
  },{q:quality,animal,launch,caught})
  for(let i=0;i<16&&!await page.locator('#hud').isVisible();i++){
    await page.waitForFunction(()=>window.painting()||!document.querySelector('#error').hidden,undefined,{polling:100,timeout:150000})
    if(await page.locator('#error').isVisible())throw Error('Loading failed. '+errors.join('\n'))
    await page.evaluate(()=>window.tick(17))
  }
  assert.ok(await page.locator('#hud').isVisible())
  if(server){
    const count=await page.evaluate(()=>Object.keys(window.gameFiles).filter(n=>n.endsWith('-hd.webp')).length)
    assert.ok(count>=5)
    if(quality!=='low')await page.waitForFunction(n=>performance.getEntriesByType('resource')
      .filter(r=>r.name.includes('-hd-')&&r.decodedBodySize>0).length>=n,count,{polling:100,timeout:120000})
    await page.waitForLoadState('networkidle',{timeout:120000})
    // The local HTTP build must pull these on its own. Leave interpolation
    // on the game's normal clock, including across a same-page restart.
    const streamed=await page.evaluate(()=>performance.getEntriesByType('resource')
      .filter(r=>r.name.includes('-hd-')&&r.decodedBodySize>0).map(r=>new URL(r.name).pathname))
    console.log('Streamed surface maps',streamed)
    assert.equal(streamed.length,quality==='low'?0:count)
  }
  if(requested('entry'))await capture('entry',-16)
  const views=['profile','quarter','face','other']
  if(views.some(requested)){
    await page.mouse.move(width*.5,300)
    await page.mouse.down()
    await page.mouse.move(width*.5-194,281)
    await page.mouse.wheel(0,-260)
    await page.mouse.up()
    if(requested('profile'))await capture('profile',-340)
    else await page.evaluate(()=>window.advance(-340))
    for(const [name,dx,dy] of [['quarter',-154,-47],['face',-125,0],['other',-89,0]]){
      if(!['quarter','face','other'].some(requested))break
      await page.mouse.move(width*.5,300)
      await page.mouse.down()
      await page.mouse.move(width*.5+dx,300+dy)
      await page.mouse.up()
      await page.evaluate(()=>window.advance(-340))
      if(requested(name))await capture(name,-310)
      else await page.evaluate(()=>window.advance(-310))
      if(requested(name)&&!views.slice(views.indexOf(name)+1).some(requested))break
    }
    if(!full.length||full.some(name=>name!=='entry'&&!views.includes(name))){
      await page.evaluate(()=>{
        document.querySelector('[data-action=pause]').click()
        const r=Math.random
        Math.random=()=>{Math.random=r;return 7.25/0x3fffffff}
        document.querySelector('#paused [data-action=restart]').click()
      })
      for(let i=0;i<12&&!await page.locator('#hud').isVisible();i++){
        await page.evaluate(()=>window.tick(17))
      }
      assert.ok(await page.locator('#hud').isVisible())
    }
  }
  await page.evaluate(()=>window.tick(0))
  if(film){
    const from=Number(process.env.START??0),end=Number(process.env.END??caught+144)
    for(let i=from;i<end;i++)await capture(i,i)
  }else{
    for(const [key,i] of Object.entries({turn:14,push:74,sprint:91,forest:207,bank:240,creek:signal-78,near:signal-2,
        signal:signal+9,leap:launch+10,catch:caught,touch:caught+6,fold:caught+14,
        land:caught+33,rest:caught+54,contact:caught+102,
        // Blood at a kill: the strike, its spray, the pool, the wolf drawing back.
        bite:caught+3,spray:caught+7,lift:caught+118,leave:caught+136,crust:caught+148,away:caught+152}).sort((a,b)=>a[1]-b[1])){
      if(requested(key))await capture(key,i)
    }
    // The kill, measured on the frames rather than judged by eye: the spray is
    // in the picture at the bite, the pool lies under the prey while it feeds,
    // and it is still there once the wolf has drawn back. The camera travels
    // through the whole shot, so blood cannot be followed in place from frame
    // to frame: that the pool spreads and dries is checked in checks/blood.test.mjs
    // and on the muzzle in checks/studio.mjs, where the camera holds still.
    // The thresholds were read off a 1280 × 720 frame; scale them to the frame.
    const scale=(width/1280)**2
    if(blood.bite&&blood.spray&&blood.away){
      assert.ok(blood.bite.spray>=300*scale&&blood.spray.spray>=500*scale,'no spray in the frame of the bite')
      assert.ok(blood.land.spray>=200*scale&&blood.rest.spray>=80*scale,'no pool under the prey while it feeds')
      // Undefined only where the pool was not measured. A pool that has
      // vanished reads zero, and fails.
      if(blood.away.pool!==undefined)assert.ok(blood.crust.pool>=60&&blood.away.pool>=60,'the pool did not stay after the wolf drew back')
      for(const [label,b] of Object.entries(blood))assert.ok(b.top<150,'blood glows in '+label)
      console.log('Blood at the kill passed.')
    }
  }
  writeFileSync(out+'.json',JSON.stringify(info,null,2))
  assert.deepEqual(errors,[])
}finally{
  await browser.close()
  server?.closeAllConnections()
  server?.close()
}
