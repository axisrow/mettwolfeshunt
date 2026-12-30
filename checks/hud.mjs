/** Stress the real HUD markup at the limits of the camera projection. Force
 * the top and bottom stops and sweep the tracked distance over both sides.
 * Each language is stressed with its own text. The end-to-end browser test
 * also exercises the live projection in WebGL. */
import assert from 'node:assert/strict'
import {existsSync,readFileSync,mkdirSync} from 'node:fs'
import {chromium} from '@playwright/test'
import {t,use,preyObject} from '../src/i18n.ts'

globalThis.i18n=JSON.parse(readFileSync(new URL('../src/i18n.json',import.meta.url),'utf8'))
const sizes=[[320,568],[360,640],[390,844],[422,706],[530,880],[600,550],[568,320],[667,375],
  [640,567],[800,600],[835,720],[880,570],[1024,768],[1200,680],[1366,768],[1920,1080],[2560,1080]]
const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined)
})
const p=await browser.newPage({reducedMotion:'reduce'})
p.setDefaultTimeout(75000)
const out='work/i18n'
mkdirSync(out,{recursive:true})
try{
  await p.context().setOffline(true)
  await p.setContent(readFileSync('dist/index.html','utf8'))
  await p.evaluate(async()=>{
    await document.fonts.ready
    for(const n of document.querySelectorAll('#cover,#toolbar [data-action=settings]'))n.hidden=true
    for(const n of document.querySelectorAll('#hud,#edge,#pin,#toolbar,#toolbar [data-action=pause]'))n.hidden=false
    await document.fonts.ready
  })
  let cases=0
  const collisions=[]
  for(const lang of ['ru','en','zh-Hans']){
    await p.locator('#language').selectOption(lang)
    use(lang)
    const sample={distance:'126'+t(' м'),job:t('Догоните {prey}',{prey:preyObject('roe')}),
      command:t('До прыжка {n}',{n:'115'+t(' м')}),action:t('Удерживайте ↑'),slow:'×0.'+(lang==='ru'?',':'')+'38',time:'03:00'}
    await p.evaluate(async sample=>{
      const el=id=>document.getElementById(id)
      for(const [id,text] of Object.entries(sample)){
        if(id==='slow')el('slow').querySelector('b').textContent=text
        else el(id).textContent=text
      }
      await document.fonts.ready
    },sample)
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
      if(report.bad.length)collisions.push({lang,width,height,bad:report.bad})
      if([390,1366].includes(width)){
        await p.evaluate(()=>{for(const id of ['slow','signal','course'])document.getElementById(id).hidden=false})
        await p.screenshot({path:out+'/'+lang+'-hud-layout-'+width+'.jpg',quality:92})
        await p.evaluate(()=>{for(const id of ['slow','signal','course'])document.getElementById(id).hidden=true})
      }
    }
  }
  console.log(cases,'HUD placements across',sizes.length,'viewports in three languages.')
  if(collisions.length)console.error(JSON.stringify(collisions))
  assert.equal(collisions.length,0)
}finally{
  await browser.close()
}
