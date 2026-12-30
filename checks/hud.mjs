/** Stress the real HUD markup at the limits of the camera projection. Force
 * the top and bottom stops and sweep the tracked distance over both sides.
 * The end-to-end browser test also exercises the live projection in WebGL. */
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {chromium} from '@playwright/test'

const sizes=[[320,568],[360,640],[390,844],[422,706],[530,880],[600,550],[568,320],[667,375],
  [640,567],[800,600],[835,720],[880,570],[1024,768],[1200,680],[1366,768],[1920,1080],[2560,1080]]
const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined)
})
const p=await browser.newPage({reducedMotion:'reduce'})
p.setDefaultTimeout(75000)
try{
  await p.context().setOffline(true)
  await p.setContent(readFileSync('dist/index.html','utf8'))
  await p.evaluate(async()=>{
    await document.fonts.ready
    for(const n of document.querySelectorAll('#cover,#toolbar [data-action=settings]'))n.hidden=true
    for(const n of document.querySelectorAll('#hud,#edge,#pin,#toolbar,#toolbar [data-action=pause]'))n.hidden=false
    document.querySelector('#distance').textContent='126 м'
    document.querySelector('#job').textContent='Догоните косулю'
    document.querySelector('#command').textContent='До прыжка 115 м'
    document.querySelector('#action').textContent='Удерживайте ↑'
    document.querySelector('#slow b').textContent='×0,38'
    document.querySelector('#time').textContent='03:00'
    await document.fonts.ready
  })
  let cases=0
  const collisions=[]
  for(const [width,height] of sizes){
    await p.setViewportSize({width,height})
    const report=await p.evaluate(()=>{
      const el=s=>document.getElementById(s)
      const pin=el('pin')
      const blocks=['objective','timer','toolbar','strength','scentBar','course','bite','pin','slow','signal']
      const bad=new Set()
      let count=0
      for(let state=0;state<8;state++){
        el('slow').hidden=!(state&1)
        el('signal').hidden=!(state&2)
        el('bite').hidden=!(state&4)
        el('course').hidden=!!(state&4)
        pin.classList.toggle('ready',!!(state&4))
        for(const y of [0,.45,.74])for(let i=0;i<9;i++){
          pin.classList.toggle('out',y===.45)
          if(y===.45&&i>0&&i<8)continue
          const inset=y===.45?72:53
          pin.style.setProperty('--pin-x',(inset+(innerWidth-2*inset)*i/8)+'px')
          pin.style.setProperty('--pin-y',innerHeight*y+'px')
          const boxes=blocks.filter(id=>!el(id).hidden).map(id=>[id,el(id).getBoundingClientRect()])
          for(const [j,[id,a]] of boxes.entries()){
            if(a.left<-.5||a.right>innerWidth+.5||a.top<-.5||a.bottom>innerHeight+.5||
               el(id).scrollWidth>el(id).clientWidth+1)bad.add(id+' clipped')
            for(const [name,b] of boxes.slice(0,j)){
              if(a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top)
                bad.add(id+' / '+name+' '+Math.round(Math.min(b.bottom-a.top,a.bottom-b.top))+'px')
            }
          }
          count++
        }
      }
      return {count,bad:[...bad]}
    })
    cases+=report.count
    if(report.bad.length)collisions.push({width,height,bad:report.bad})
  }
  console.log(cases,'HUD placements across',sizes.length,'viewports.')
  if(collisions.length)console.error(JSON.stringify(collisions))
  assert.equal(collisions.length,0)
}finally{
  await browser.close()
}
