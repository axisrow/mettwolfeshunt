import {createServer} from 'node:http'
import {createReadStream, statSync} from 'node:fs'
import {extname,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const mime={
  '.js':'text/javascript; charset=utf-8','.html':'text/html; charset=utf-8',
  '.bin':'application/octet-stream','.webp':'image/webp','.mp3':'audio/mpeg','.woff2':'font/woff2',
  '.mp4':'video/mp4'
}

// Only serve the built game, animation viewer and its visual comparisons.
export function serve(req,res){
  const pathname=req.url.split('?')[0]
  const asset=/^\/assets\/[a-z0-9._-]+\.(js|bin|webp|mp3|woff2)$/i.test(pathname)
  if(['/pursuit','/comparison'].includes(pathname))return res.writeHead(308,{Location:pathname+'/'}).end()
  const image=/^\/comparison\/(entry|profile|quarter|face|forest|signal|leap|contact)-(before|after)\.webp$/.test(pathname)
  const file=asset?'dist/web'+pathname:
    ['/','/index.html'].includes(pathname)?'dist/web/index.html':
    ['/comparison/','/comparison/index.html'].includes(pathname)?'preview/Comparison.html':
    image?'preview'+pathname:
    ['/pursuit/','/pursuit/index.html'].includes(pathname)?'preview/Pursuit.html':
    ['/pursuit/Pursuit.mp4','/pursuit/Pursuit.webp'].includes(pathname)?'preview/'+pathname.split('/').pop():
    ['/motion','/motion/','/motion/index.html'].includes(pathname)?'preview/Motion.html':null
  const info=file&&statSync(file,{throwIfNoEntry:false})
  if(!info?.isFile())return res.writeHead(404).end()
  const headers={
    'Content-Type':mime[extname(file)],
    'Content-Length':info.size,
    'Cache-Control':asset?'private, max-age=31536000, immutable':'no-cache'
  }
  let part
  if(file.endsWith('.mp4')){
    headers['Accept-Ranges']='bytes'
    const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'')
    if(range){
      const start=Number(range[1]),end=Math.min(info.size-1,Number(range[2]||info.size-1))
      if(start>end)return res.writeHead(416,{'Content-Range':'bytes */'+info.size}).end()
      part={start,end}
      headers['Content-Length']=end-start+1
      headers['Content-Range']='bytes '+start+'-'+end+'/'+info.size
    }
  }
  res.writeHead(part?206:200,headers)
  if(req.method==='HEAD')return res.end()
  createReadStream(file,part).on('error',()=>res.destroy()).pipe(res)
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const port=Number(process.env.PORT)||3000
  createServer(serve).listen(port,'0.0.0.0',()=>console.log('http://localhost:'+port))
}
