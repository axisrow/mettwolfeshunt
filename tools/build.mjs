import {build,transform} from 'esbuild'
import {createHash} from 'node:crypto'
import {readFileSync as file, writeFileSync, readdirSync, mkdirSync} from 'node:fs'
import {extname} from 'node:path'

// Comments and indentation of the stylesheet are for the source, not for the document.
const css=(await transform(file('src/style.css','utf8'),{loader:'css',minify:true})).code

// The document is UTF-8: keep Cyrillic as is instead of six-byte \u escapes.
const bundle=(entry,format,web)=>build({
  entryPoints:[entry],format,bundle:true,target:'es2022',write:false,charset:'utf8',
  minify:true,legalComments:'inline',define:{__WEB__:String(web)},metafile:true,
  loader:{'.css':'text','.html':'text'}
})
const [offline,menu,engine]=await Promise.all([
  bundle('src/main.ts','iife',false),
  bundle('src/main.ts','iife',true),
  bundle('src/engine.ts','esm',true)
])
if(Object.keys(menu.metafile.inputs).some(path=>path.includes('/three/')||path==='src/engine.ts')){
  throw new Error('The menu must not import the 3D engine')
}

const webRoot='dist/web'
mkdirSync(webRoot+'/assets',{recursive:true})
const assets=readdirSync('assets').sort().filter(key=>key!=='cover.webp')
// Both fonts use the same OFL text. Keep both attribution notices and
// include a single copy of that license in the initial document.
const license=m=>file('node_modules/'+m+'/LICENSE','utf8')
const manrope=license('@fontsource-variable/manrope'),oswald=license('@fontsource/oswald')
const terms=s=>s.slice(s.indexOf('SIL OPEN FONT LICENSE'))
const fontsLicense=terms(manrope).length>3000&&terms(manrope)===terms(oswald)
  ?manrope.split('\n')[0]+'\n'+oswald:manrope+'\n'+oswald
const licenses=[license('three'),fontsLicense,file('art/reference/BADJA-LICENSE.txt','utf8')].join('\n')
const fonts=[]
for(const [family,dir,face,weight] of [
  ['Hunt','@fontsource/oswald','oswald-SUBSET-700-normal','700'],
  ['Text','@fontsource-variable/manrope','manrope-SUBSET-wght-normal','300 800']
])for(const subset of ['cyrillic','latin']){
  const name=face.replace('SUBSET',subset)+'.woff2'
  fonts.push({family,weight,subset,name,data:file('node_modules/'+dir+'/files/'+name)})
}
function asset(name,data){
  // Twelve hex digits, 48 bits, still name the contents of a file beyond doubt.
  // Each one costs a byte of the menu, and the menu has a fixed size.
  const hash=createHash('sha256').update(data).digest('hex').slice(0,12)
  const ext=extname(name)
  const url='./assets/'+name.slice(0,-ext.length)+'-'+hash+ext
  writeFileSync(webRoot+'/'+url,data)
  return url
}
// Translations do not fit under the menu's size limit. The web build ships them as
// a cached file whose blocking tag still precedes all markup, so that no text is
// ever shown in another language first. The offline file embeds them instead.
// The interface stays hidden (html.pending) until the menu script has applied
// the stored language to the markup, even when the HTML arrives in slow pieces.
const dictionary='window.i18n='+JSON.stringify(JSON.parse(file('src/i18n.json','utf8')))+';\n'
function page(web){
  const url=(name,mime,data)=>web?asset(name,data):'data:'+mime+';base64,'+data.toString('base64')
  const rules=fonts.map(({family,weight,subset,name,data})=>
    `@font-face{font-family:${family};src:url(${url(name,'font/woff2',data)}) format("woff2");font-weight:${weight};font-display:swap;${subset==='cyrillic'?'unicode-range:U+0400-045F,U+0490-0491,U+2116;':''}}`)
  const i18n=web?'<script src="'+asset('i18n.js',dictionary)+'" charset="utf-8"></script>':'<script>'+dictionary.replace(/<\/script/gi,'<\\/script')+'</script>'
  const head = `<!DOCTYPE html><html lang="ru" class="pending"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Matt Wolfe's AI Animal Channel</title><link rel="icon" href="data:,">${i18n}<style>${rules.join('')}${css}</style></head>`
  const cover=url('cover.webp','image/webp',file('assets/cover.webp'))
  const markup=file('src/menu.html','utf8').replace('COVER_ART',cover)
    .replace(/PORTRAIT_(hare|roe|boar|fox|opossum)/g,(_,kind)=>url(kind+'-portrait.webp','image/webp',file('art/portraits/'+kind+'.webp')))
  const payload={}
  if(web){
    const code=engine.outputFiles[0].contents
    payload.engine={url:asset('engine.js',code),bytes:code.length}
  }
  for(const key of assets){
    const data=file('assets/'+key)
    const name=key.replace(/\.(skin|motion)$/,'.$1.bin')
    payload[key]=web?{url:asset(name,data),bytes:data.length}:data.toString('base64')
  }
  const script=(web?menu:offline).outputFiles[0].text.replace(/<\/script/gi,'<\\/script')
  const html=head+'<body>'+markup+'<script>window.'+(web?'gameFiles':'data')+'='+JSON.stringify(payload)+';\n'+script+'</script><!--\n'+licenses.replaceAll('--','- -')+'--></body></html>'
  const name=(web?webRoot:'dist')+'/index.html'
  writeFileSync(name,html)
  if(web&&Buffer.byteLength(html)>80000)throw new Error('Menu exceeded 80 kB')
  console.log(name,Buffer.byteLength(html),'bytes'+(web?', '+Buffer.byteLength(dictionary)+' bytes of translations beside it':''))
}
page(false)
page(true)
