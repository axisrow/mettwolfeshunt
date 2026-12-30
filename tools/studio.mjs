import {build} from 'esbuild'
import {readFileSync as file,mkdirSync,writeFileSync} from 'node:fs'
const assets = {wolf:'wolf.bin',hare:'hare.bin',roe:'roe.bin',fox:'fox.bin',tex:'rabbit.png'}
for(const [k,v] of Object.entries(assets))assets[k]=file('work/'+v).toString('base64')
for(const k of ['gaits.motion','fibre-hd.webp','mask.webp','mask-hd.webp','faces.webp','faces-hd.webp','blood.webp','blood-hd.webp',...['wolf','hare','roe','boar','fox','opossum'].flatMap(n=>[n+'.skin',n+'-low.skin',(n==='wolf'?'pelt':n)+'.webp'])])
  assets[k]=file('assets/'+k).toString('base64')
const compiled=await build({entryPoints:['art/studio.ts'],bundle:true,format:'iife',target:'es2022',write:false,minify:true,legalComments:'inline'})
const js='window.data='+JSON.stringify(assets)+';\n'+compiled.outputFiles[0].text
const license=file('node_modules/three/LICENSE','utf8')+'\n'+file('art/reference/BADJA-LICENSE.txt','utf8')
mkdirSync('preview',{recursive:true})
writeFileSync('preview/Motion.html',file('art/studio.html','utf8').replace('/*STUDIO*/',()=>js)+'<!--\n'+license+'-->')

