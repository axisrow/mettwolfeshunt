/** Stress the phone layout, including landscape cutouts and the home bar.
 * The actual controls are mounted without allocating a WebGL context. */
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {createServer} from 'node:http'
import {chromium} from '@playwright/test'
import {serve} from '../tools/preview.mjs'

const sizes=[
  // width, height, top, bottom, left and right in CSS pixels
  [268,568],[280,653],[320,520],[320,568],[360,640],[375,667],[375,812,44,34],[390,844],[393,852,59,34],
  [412,740],[430,932,59,34],[768,1024,24,20],[820,1180],[1024,1366,24,20],
  [568,268],[568,320],[600,550],[640,360],[653,280],[667,300],[667,375],[740,360],
  [800,360,0,20,36],[812,375,0,21,44,44],[844,326],[844,390],[844,390,0,21,47,47],
  [896,414,0,21,44,44],[915,412,0,20,0,32],[932,430,0,21,59,59],[1024,768,24,20],[1280,720]
]
const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined)
})
const p=await browser.newPage({isMobile:true,hasTouch:true,reducedMotion:'reduce'})
const server=createServer(serve)
const errors=[]
p.on('pageerror',err=>errors.push(err.message))
try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  await p.goto('http://127.0.0.1:'+server.address().port)
  await p.evaluate(async()=>{
    await document.fonts.ready
    const engine=await import(window.gameFiles.engine.url)
    new engine.TouchControls(()=>null)
    const el=id=>document.getElementById(id)
    el('distance').textContent='126 м'
    el('job').textContent='Выследите косулю'
    el('command').textContent='До прыжка 115 м'
    el('action').textContent='Держите стик вверх'
    el('hint').textContent='Сбавьте скорость, чтобы восстановить силы'
    el('slow').querySelector('b').textContent='×0,38'
    el('time').textContent='03:00'
    el('toolbar').hidden=false
  })
  let cases=0
  for(const [width,height,top=0,bottom=0,left=0,right=0] of sizes){
    await p.setViewportSize({width,height})
    const report=await p.evaluate(async([top,bottom,left,right])=>{
      // Override env() fallbacks to also exercise Safari-style notches.
      const sheet=document.documentElement.style
      for(const [name,n] of Object.entries({left,right,base:bottom,edge:Math.max(12,top)}))
        sheet.setProperty('--'+name,n+'px')
      const el=id=>document.getElementById(id)
      const pin=el('pin')
      const bad=new Set()
      let count=0
      const check=ids=>{
        const boxes=ids.filter(id=>el(id).getClientRects().length).map(id=>[id,el(id).getBoundingClientRect()])
        for(const [j,[id,a]] of boxes.entries()){
          if(a.left<left-.5||a.right>innerWidth-right+.5||a.top<top-.5||a.bottom>innerHeight-bottom+.5||
             el(id).scrollWidth>el(id).clientWidth+1)bad.add(id+' clipped')
          for(const [name,b] of boxes.slice(0,j))
            if(a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top)bad.add(id+'/'+name)
        }
        count++
      }
      const showGame=active=>{
        el('cover').hidden=active
        el('hud').hidden=!active
        el('toolbar').querySelector('[data-action=settings]').hidden=active
        el('toolbar').querySelector('[data-action=pause]').hidden=!active
      }
      showGame(false)
      await document.fonts.ready
      check(['toolbar','place','launch','legend','levels','modeInfo','kicker'])
      const title=document.querySelector('h1 a').getBoundingClientRect()
      if(title.top<el('place').getBoundingClientRect().bottom&&el('place').getBoundingClientRect().left<title.right)
        bad.add('title/place')
      showGame(true)
      await document.fonts.ready
      const blocks=['objective','timer','toolbar','scentBar','jump','sprint','stick','course','bite','pin','slow','signal','hint']
      const knob=el('thumb').getBoundingClientRect(),stick=el('stick').getBoundingClientRect()
      if(Math.abs(knob.width-knob.height)>1||Math.abs(knob.top+knob.height/2-stick.top-stick.height/2)>1)
        bad.add('off-centre thumb')
      for(let state=0;state<10;state++){
        el('slow').hidden=state>=8||!(state&1)
        el('signal').hidden=state>=8?state===9:!(state&2)
        el('bite').hidden=state<4||state===8
        el('course').hidden=state>=4
        el('hint').hidden=state!==8
        pin.hidden=state>=8
        pin.classList.toggle('ready',!!(state&4))
        if(pin.hidden){check(blocks);continue}
        for(const y of [0,.45,.74])for(let i=0;i<11;i++){
          const out=y===.45
          if(out&&i>0&&i<10)continue
          const inset=out?72:53
          const x=inset+(innerWidth-2*inset)*i/10
          pin.classList.toggle('out',out)
          pin.classList.toggle('flank',out||Math.abs(x-innerWidth*.5)>innerWidth*.16)
          pin.style.setProperty('--pin-x',x+'px')
          pin.style.setProperty('--pin-y',innerHeight*y+'px')
          check(blocks)
        }
      }
      for(const id of ['scentBar','jump','sprint','stick','bite']){
        const box=el(id).getBoundingClientRect()
        const target=document.elementFromPoint(box.x+box.width*.5,box.y+box.height*.5)
        if(box.height<42||box.width<42||!el(id).contains(target))bad.add(id+' touch target')
      }
      return {count,bad:[...bad]}
    },[top,bottom,left,right])
    cases+=report.count
    if(report.bad.length)errors.push([width,height,bottom,report.bad])
  }
  console.log(cases,'touch placements across',sizes.length,'viewports.')
  if(errors.length)console.error(JSON.stringify(errors))
  assert.equal(errors.length,0)
}finally{
  await browser.close()
  server.closeAllConnections()
  server.close()
}
