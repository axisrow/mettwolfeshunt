// The standalone game, motion viewer and rig tests embed their assets.
declare global {
  interface Window {
    data:Record<string,string>
    gameFiles?:Record<string,{url:string,bytes:number}>
  }
}

export function embedded(key:string){
  const decoded=atob(window.data[key])
  const bytes=new Uint8Array(decoded.length)
  for(let i=0;i<bytes.length;i++)bytes[i]=decoded.charCodeAt(i)
  return bytes.buffer
}

// Leave space for the engine and menu on HTTP/1.1. Sound has its own slot
// so unlocking it from Settings cannot delay any of the required files.
function pool(slots:number){
  const queue:Array<()=>void>=[]
  return async (task:()=>Promise<ArrayBuffer>)=>{
    if(slots===0)await new Promise<void>(resolve=>queue.push(resolve))
    else slots--
    try{return await task()}
    finally{
      const next=queue.shift()
      if(next)next()
      else slots++
    }
  }
}
const game=pool(3),audio=pool(1)
export async function download(key:string,progress?:(received:number)=>void,retry=false){
  if(!window.gameFiles)return embedded(key)
  const next=key.endsWith('.mp3')?audio:game
  const file=window.gameFiles[key]
  return next(()=>readFile(file,key,progress,retry))
}

// Start the inactivity timeout when a transfer actually has a slot.
async function readFile({url,bytes}:{url:string,bytes:number},key:string,progress:((received:number)=>void)|undefined,retry:boolean){
  const request=new AbortController()
  let timer:number|undefined
  function arm(){
    clearTimeout(timer)
    timer=window.setTimeout(()=>request.abort(),key.endsWith('-hd.webp')?90000:30000)
  }
  arm()
  try{
    const response=await fetch(url,{cache:retry?'reload':'force-cache',signal:request.signal})
    if(!response.ok||!response.body||response.headers.get('Content-Type')?.includes('text/html')){
      throw new Error('Cannot fetch '+key+' ('+response.status+')')
    }
    const buffer=new Uint8Array(bytes)
    const reader=response.body.getReader()
    let received=0
    for(;;){
      const {value,done}=await reader.read()
      if(done)break
      buffer.set(value,received)
      received+=value.byteLength
      progress?.(received)
      arm()
    }
    if(received!==bytes)throw new Error('Incomplete file: '+key)
    return buffer.buffer
  }catch(err){
    request.abort()
    throw err
  }finally{
    clearTimeout(timer)
  }
}
