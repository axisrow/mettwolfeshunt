import {build} from 'esbuild'
import {readFileSync as file, writeFileSync, readdirSync, mkdirSync} from 'node:fs'

const res = await build({entryPoints:['src/main.ts'],format:'iife',bundle:true,target:'es2022',write:false,minify:true,legalComments:'inline'})
const assets = Object.fromEntries(readdirSync('assets').sort().map(f=> [f,file('assets/'+f).toString('base64')]))
const fonts = []
for(const [family,dir,face,weight] of [
  ['Hunt','@fontsource/oswald','oswald-SUBSET-700-normal','700'],
  ['Text','@fontsource-variable/manrope','manrope-SUBSET-wght-normal','300 800']
]) for(const subset of ['cyrillic','latin']){
  const name=face.replace('SUBSET',subset)
  const data=file('node_modules/'+dir+'/files/'+name+'.woff2').toString('base64')
  fonts.push(`@font-face{font-family:${family};src:url(data:font/woff2;base64,${data}) format("woff2");font-weight:${weight};font-display:swap;${subset==='cyrillic'?'unicode-range:U+0400-045F,U+0490-0491,U+2116;':''}}`)
}
const licenses=['three','@fontsource-variable/manrope','@fontsource/oswald'].map(m=>file('node_modules/'+m+'/LICENSE','utf8')).join('\n')+'\n'+file('art/reference/BADJA-LICENSE.txt','utf8')
const head = `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Matt Wolfe's AI Animal Channel</title><link rel="icon" href="data:,"><style>${fonts.join('')}${file('src/style.css','utf8')}</style></head>`
const cover = 'data:image/webp;base64,'+assets['cover.webp']
delete assets['cover.webp']
const menu=file('src/menu.html','utf8').replace('COVER_ART',cover)
  .replace(/PORTRAIT_(hare|roe|boar|fox)/g,(_,kind)=>'data:image/webp;base64,'+file('art/portraits/'+kind+'.webp').toString('base64'))
const html=head+'<body>'+menu+'<script>window.data='+JSON.stringify(assets)+';\n'+res.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script><!--\n'+licenses.replaceAll('--','- -')+'--></body></html>'
mkdirSync('dist',{recursive:true})
writeFileSync('dist/index.html',html)
console.log('Самостоятельная сборка dist/index.html', (Buffer.byteLength(html)/1048576).toFixed(2), 'MiB')
