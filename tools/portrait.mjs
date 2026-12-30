/** Menu portraits from the game's own animals: model, rest pose, fur and coat.
 * Writes art/portraits/<kind>.webp, 608 × 380 on a transparent background.
 * CHROMIUM=<browser> node tools/portrait.mjs [kind ...] [--out dir]
 */
import {build} from 'esbuild'
import {existsSync,readFileSync as file,mkdirSync,writeFileSync} from 'node:fs'
import {chromium} from '@playwright/test'

const args=process.argv.slice(2)
const at=args.indexOf('--out')
// The four older portraits are not remade: only what is named is written.
const out=at<0?'art/portraits':args.splice(at,2)[1]
const kinds=args.length?args:['opossum']
const assets={}
for(const k of ['gaits.motion','fibre-hd.webp','mask.webp','mask-hd.webp','faces.webp','faces-hd.webp',
  ...kinds.flatMap(n=>[n+'.skin',n+'-low.skin',(n==='wolf'?'pelt':n)+'.webp'])])
  assets[k]=file('assets/'+k).toString('base64')
const compiled=await build({entryPoints:['art/portrait.ts'],bundle:true,format:'iife',target:'es2022',write:false,minify:true})
const url='http://localhost/'
const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),
  args:['--enable-unsafe-swiftshader']
})
try{
  const p=await browser.newPage()
  const errors=[]
  p.on('pageerror',err=>errors.push(String(err)))
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-800))})
  const html='<!DOCTYPE html><meta charset="utf-8"><title>Portraits</title><script>window.kinds='+JSON.stringify(kinds)+
    ';window.data='+JSON.stringify(assets)+';</script><script>'+compiled.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script>'
  await p.route(url,route=>route.fulfill({status:200,body:html,contentType:'text/html; charset=utf-8'}))
  await p.goto(url)
  await p.waitForFunction(()=>window.portraits||window.portraitError,undefined,{timeout:180000})
  const failure=await p.evaluate(()=>window.portraitError)
  if(failure)errors.push(failure)
  if(errors.length)throw new Error(errors.join('\n'))
  const images=await p.evaluate(()=>window.portraits)
  mkdirSync(out,{recursive:true})
  for(const [kind,data] of Object.entries(images)){
    const path=out+'/'+kind+'.webp'
    writeFileSync(path,Buffer.from(data.slice(data.indexOf(',')+1),'base64'))
    console.log(path,file(path).length,'bytes')
  }
}finally{
  await browser.close()
}
