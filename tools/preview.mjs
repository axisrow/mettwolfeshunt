import {createServer} from 'node:http'
import {createReadStream, statSync} from 'node:fs'
import {extname,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const mime={
  '.js':'text/javascript; charset=utf-8','.html':'text/html; charset=utf-8',
  '.bin':'application/octet-stream','.webp':'image/webp','.mp3':'audio/mpeg','.woff2':'font/woff2'
}

// Only the generated site and the animation viewer belong on the preview.
export function serve(req,res){
  const pathname=req.url.split('?')[0]
  const asset=/^\/assets\/[a-z0-9._-]+\.(js|bin|webp|mp3|woff2)$/i.test(pathname)
  const file=asset?'dist/web'+pathname:
    ['/','/index.html'].includes(pathname)?'dist/web/index.html':
    ['/motion','/motion/','/motion/index.html'].includes(pathname)?'preview/Motion.html':null
  const info=file&&statSync(file,{throwIfNoEntry:false})
  if(!info?.isFile())return res.writeHead(404).end()
  res.writeHead(200,{
    'Content-Type':mime[extname(file)],
    'Content-Length':info.size,
    'Cache-Control':asset?'private, max-age=31536000, immutable':'no-cache'
  })
  if(req.method==='HEAD')return res.end()
  createReadStream(file).on('error',()=>res.destroy()).pipe(res)
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const port=Number(process.env.PORT)||3000
  createServer(serve).listen(port,'0.0.0.0',()=>console.log('http://localhost:'+port))
}
