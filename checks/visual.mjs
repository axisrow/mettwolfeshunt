/** Capture the same camera and pursuit in each graphics revision. No network,
 * test hooks into the engine or non-game graphics. Advance every simulation
 * frame, skipping only GPU draws between the requested reference frames.
 * WIDTH=1280 TAG=sample npm run check:visual -- entry forest leap
 * FILM=1 WIDTH=1920 TAG=pursuit npm run check:visual
 * ANIMAL=roe TAG=roe npm run check:visual -- signal leap contact */
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {chromium} from '@playwright/test'
import {PNG} from 'playwright-core/lib/utilsBundle'

const width=Number(process.env.WIDTH??1920),quality=process.env.CHECK_QUALITY??'high'
const animal=process.env.ANIMAL??'hare'
// For each quarry, keep the same initial input, seed and 23-frame
// reaction time. These are replay keyframes, not game or physics settings.
const replays={hare:[374,416],roe:[610,652],boar:[283,325],fox:[444,488]}
assert.ok(Object.hasOwn(replays,animal))
const [signal,caught]=replays[animal],launch=signal+23
const tag=process.env.TAG??animal+'-capture',out='work/visual/'+tag
assert.match(tag,/^[a-zA-Z0-9._-]+$/)
assert.ok(width>=640&&Number.isInteger(width/16))
const film=process.env.FILM==='1'
const full=process.argv.slice(2)
const standard=['entry','profile','forest','signal','leap','contact']
const requested=name=>!film&&(!full.length?standard:full).includes(name)
mkdirSync(film?out:'work/visual',{recursive:true})
const start=Date.now()
const angle=process.env.EGL?['--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--ozone-platform=headless']:[]
const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),
  args:['--enable-unsafe-swiftshader',...angle]
})
const page=await browser.newPage({viewport:{width,height:width*9/16},deviceScaleFactor:1})
const errors=[]
page.on('pageerror',err=>errors.push(err.message))
page.on('console',m=>{
  if(m.type()==='error')errors.push(m.text().slice(-2700))
  else if(m.type()==='info'&&m.text().includes('ANGLE'))console.log(m.text())
})
page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push(req.url())})
const info={}
const capture=async (label,frame)=>{
  const stat=await page.evaluate(i=>window.advance(i),frame)
  if(errors.length)throw Error(errors.join('\n'))
  const video=typeof label==='number'
  if(!video||frame%20===0)console.log(label,Math.round((Date.now()-start)/1000)+'s',stat)
  const path=video?out+'/'+String(label).padStart(4,'0')+'.jpg':out+'-'+label+'.png'
  if(video)await page.screenshot({path,quality:96,timeout:180000})
  else await page.screenshot({path,timeout:180000})
  if(label==='entry'&&quality==='high'){
    const {width:w,height:h,data}=PNG.sync.read(readFileSync(path))
    // The grey mantle and snow in this rectangle should never be black.
    // Unbounded MSAA strand gradients once contaminated thousands of pixels.
    let black=0
    for(let y=Math.floor(h*.38);y<h*.8;y++)for(let x=Math.floor(w*.429);x<w*.568;x++){
      const i=(y*w+x)*4
      if(Math.max(data[i],data[i+1],data[i+2])<=5)black++
    }
    console.log('Black pixels on the coat',black)
    assert.ok(black<.000045*w*h,'black spots on the coat')
  }
  info[label]=stat
  if(label==='signal')assert.match(stat.jump,/Прыгайте/)
  if(label==='contact')assert.ok(stat.hidden)
}
try{
  await page.context().setOffline(true)
  await page.goto('about:blank')
  await page.evaluate(()=>{
    let now=1000,queue=[]
    performance.now=()=>now
    window.requestAnimationFrame=fn=>queue.push(fn)
    window.tick=ms=>{now+=ms;const q=queue;queue=[];for(const f of q)f(now)}
    window.painting=()=>queue.length>1
  })
  await page.setContent(readFileSync('dist/index.html','utf8'),{timeout:120000})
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
    const mipmaps=gl.generateMipmap.bind(gl)
    gl.generateMipmap=(...a)=>{if(draw||pos===0)mipmaps(...a)}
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
  if(requested('entry'))await capture('entry',-16)
  if(requested('profile')){
    await page.mouse.move(width*.5,300)
    await page.mouse.down()
    await page.mouse.move(width*.5-194,281)
    await page.mouse.wheel(0,-260)
    await page.mouse.up()
    await capture('profile',-340)
    if(!full.length||full.some(name=>!['entry','profile'].includes(name))){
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
        land:caught+33,rest:caught+54,contact:caught+102}).sort((a,b)=>a[1]-b[1])){
      if(requested(key))await capture(key,i)
    }
  }
  writeFileSync(out+'.json',JSON.stringify(info,null,2))
  assert.deepEqual(errors,[])
}finally{
  await browser.close()
}
