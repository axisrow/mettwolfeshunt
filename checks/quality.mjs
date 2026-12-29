/** Validate switching detail levels mid-hunt. Count real WebGL draw calls
 * without exposing simulation internals or using a second game renderer. */
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,readFileSync} from 'node:fs'
import {chromium} from '@playwright/test'
import {PNG} from 'playwright-core/lib/utilsBundle'

const out='work/visual/switch'
mkdirSync(out,{recursive:true})
const angle=process.env.EGL?['--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--ozone-platform=headless']:[]
const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),
  args:['--enable-unsafe-swiftshader',...angle]
})
const p=await browser.newPage({viewport:{width:832,height:468},reducedMotion:'reduce'})
p.setDefaultTimeout(180000)
const errors=[]
p.on('pageerror',err=>errors.push(err.message))
p.on('console',msg=>{
  if(msg.type()==='error'||/INVALID_(VALUE|OPERATION|FRAMEBUFFER)/.test(msg.text()))errors.push(msg.text().slice(-1350))
})
p.on('request',req=>{if(/^https?:/.test(req.url()))errors.push(req.url())})
const setQuality=async level=>p.evaluate(level=>{
  const el=s=>document.querySelector(s)
  el('[data-action=pause]').click()
  el('#paused [data-action=settings]').click()
  if(el('#settings').hidden)throw Error('Settings did not open')
  el('#quality').value=level
  el('#quality').dispatchEvent(new Event('change'))
  const canvas=el('#world'),label=el('#frameInfo')
  if(label.hidden||label.textContent.includes('FPS')||!label.textContent.includes(canvas.width+' × '+canvas.height))
    throw Error('Stale reading after switching graphics')
  window.tickQuality(3600)
  el('#settings .primary').click()
  if(el('#paused').hidden)throw Error('Expected to be paused')
  window.resetCalls()
  el('#paused [data-action=resume]').click()
},level)
async function snap(stage){
  const path=out+'/'+stage+'.png'
  const result=await p.evaluate(()=>window.gpuReport())
  await p.screenshot({path})
  assert.deepEqual(errors,[])
  const image=PNG.sync.read(readFileSync(path))
  const {width,height,data}=image
  const luminance=[]
  for(let y=.32*height|0;y<height*.78;y+=3){
    for(let x=.17*width|0;x<width*.83;x+=3){
      const offset=(y*width+x)*4
      luminance.push(.3*data[offset]+.6*data[offset+1]+.1*data[offset+2])
    }
  }
  const average=luminance.reduce((s,n)=>s+n,0)/luminance.length
  const contrast=Math.sqrt(luminance.reduce((s,n)=>s+(n-average)**2,0)/luminance.length)
  console.log(stage,result,Math.round(average),Math.round(contrast))
  assert.ok(average>34&&average<226&&contrast>15,stage+' blank frame')
  assert.ok(result.triangles>18000)
  assert.equal(result.glError,0)
  assert.equal(result.clock,'03:00','changing graphics must not cost hunt time')
  assert.equal(result.visible,true)
  return {...result,average,contrast}
}
try{
  await p.context().setOffline(true)
  await p.evaluate(()=>{
    let now=101,queue=[]
    performance.now=()=>now
    window.requestAnimationFrame=f=>queue.push(f)
    window.tickQuality=ms=>{now+=ms;const q=queue;queue=[];for(const f of q)f(now)}
    window.nextQuality=()=>queue.length>1
  })
  await p.setContent(readFileSync('dist/index.html','utf8'))
  await p.evaluate(async ()=>{
    await document.fonts.ready
    window.tickQuality(17)
    const el=s=>document.querySelector(s)
    el('#toolbar [data-action=settings]').click()
    el('#quality').value='high'
    el('#quality').dispatchEvent(new Event('change'))
    el('#settings .primary').click()
    const old=Math.random
    Math.random=()=>{Math.random=old;return 8.25/0x3fffffff}
    let triangles=0,calls=0
    const proto=WebGL2RenderingContext.prototype
    for(const [name,index,num] of [['drawElements',1,-1],['drawArrays',2,-1],['drawElementsInstanced',1,4],['drawArraysInstanced',2,3]]){
      const fn=proto[name]
      proto[name]=function(...args){
        if(args[0]===this.TRIANGLES){calls++;triangles+=args[index]/3*(num<0?1:args[num])}
        return fn.apply(this,args)
      }
    }
    window.resetCalls=()=>{triangles=calls=0}
    window.gpuReport=()=>{
      const c=el('#world'),gl=c.getContext('webgl2')
      return {width:c.width,height:c.height,triangles,calls,clock:el('#time').innerText,
        glError:gl.getError(),visible:!el('#hud').hidden}
    }
    el('#start').click()
  })
  for(let i=0;i<16&&!await p.locator('#hud').isVisible();i++){
    await p.waitForFunction(()=>window.nextQuality()||!document.querySelector('#error').hidden,undefined,{polling:100})
    assert.ok(!await p.locator('#error').isVisible(),errors.join('\n'))
    await p.evaluate(()=>window.tickQuality(16))
  }
  assert.ok(await p.locator('#hud').isVisible())
  await p.evaluate(()=>{window.resetCalls();window.tickQuality(0)})
  const high=await snap('high')
  await setQuality('medium')
  const mid=await snap('medium')
  await setQuality('low')
  const low=await snap('low')
  assert.ok(low.triangles<mid.triangles&&mid.triangles<high.triangles)
  await setQuality('high')
  const again=await snap('high-again')
  assert.equal(again.triangles,high.triangles)
  assert.equal(again.calls,high.calls)
  assert.ok(Math.abs(again.average-high.average)<1)
  assert.ok(Math.abs(again.contrast-high.contrast)<1)
  for(const [width,height] of [[422,706],[800,600],[1040,480]]){
    await p.setViewportSize({width,height})
    await p.waitForFunction(w=>document.querySelector('#world').width===w,width,{polling:200})
    await p.evaluate(()=>{window.resetCalls();window.tickQuality(0)})
    const check=await snap('resize-'+width)
    assert.equal(check.width,width)
    assert.equal(check.height,height)
  }
  assert.deepEqual(errors,[])
  console.log('High, medium, low, high, portrait and landscape passed without reloading the forest.')
}finally{
  await browser.close()
}
