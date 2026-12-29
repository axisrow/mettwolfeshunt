import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
const port=Number(process.env.PORT)||3000
createServer((req,res)=>{
  if(!['/','/index.html'].includes(req.url.split('?')[0]))return res.writeHead(404).end()
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'})
  createReadStream('dist/index.html').on('error',()=>res.end('Run npm run build')).pipe(res)
}).listen(port,'0.0.0.0',()=>console.log('http://localhost:'+port))
