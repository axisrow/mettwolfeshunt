import {download} from './files.ts'
import type * as Engine from './engine.ts'

declare const __WEB__:boolean

const manifest=window.gameFiles
const textures=Object.keys(manifest??{}).filter(key=>key.endsWith('-hd.webp'))
const required=Object.keys(manifest??{}).filter(key=>!key.endsWith('.mp3')&&!textures.includes(key))
const total=required.reduce((n,key)=>n+manifest![key].bytes,0)
const received=new Map<string,number>()
const images:Record<string,HTMLImageElement>={}
const files:Record<string,ArrayBuffer>={}
const cache=new Map<string,Promise<void>>()
const failed=new Set<string>()
let engine:typeof Engine
let attempts=0
let preparation:Promise<typeof Engine>|undefined
let report:((percent:number)=>void)|undefined

function percent(){
  let bytes=0
  for(const n of received.values())bytes+=n
  return total?Math.floor(100*bytes/total):100
}
function advance(key:string,bytes:number){
  if(textures.includes(key))return
  received.set(key,bytes)
  report?.(percent())
}
async function load(key:string){
  const {url,bytes}=manifest![key]
  if(key==='engine'){
    // A failed import can remain in the browser module map. A retry needs
    // its own URL, whereas a successful import is shared by all rounds.
    const source=attempts?url+'?retry='+attempts:url
    attempts++
    let timer:number|undefined
    try{
      const stalled=new Promise<never>((_,reject)=>{
        timer=window.setTimeout(()=>reject(new Error('Engine download timed out')),60000)
      })
      engine=await Promise.race([import(source),stalled])
    }finally{clearTimeout(timer)}
    advance(key,bytes)
    return
  }
  const data=await download(key,n=>advance(key,n),failed.has(key))
  if(key.endsWith('.webp')){
    const image=new Image()
    const blob=URL.createObjectURL(new Blob([data],{type:'image/webp'}))
    try{
      image.src=blob
      await image.decode()
      images[key]=image
    }finally{URL.revokeObjectURL(blob)}
  }else files[key]=data
}
function once(key:string){
  let task=cache.get(key)
  if(!task){
    task=load(key).catch(err=>{
      cache.delete(key)
      failed.add(key)
      advance(key,0)
      throw err
    })
    cache.set(key,task)
  }
  return task
}
async function prepare(){
  if(!__WEB__){
    const local=await import('./engine.ts')
    await local.prepareMaps()
    return local
  }
  await Promise.all(required.map(once))
  await engine.prepareMaps(files,images)
  return engine
}

// Keep detailed surface maps off the critical path. A failed transfer
// falls back to the base material and can be retried on the next hunt.
export function streamSurfaces(){
  if(!__WEB__||!engine)return
  for(const key of textures)void once(key)
    .then(()=>engine.prepareMaps(undefined,{[key]:images[key]}))
    .catch(()=>{})
}

/** Downloads may finish in the menu. WebGL and the game clock wait for Play. */
function shared(){
  if(!preparation){
    preparation=prepare().catch(err=>{
      preparation=undefined
      throw err
    })
  }
  return preparation
}
export async function prepareGame(progress:(percent:number)=>void){
  report=progress
  report(percent())
  try{return await shared()}
  finally{report=undefined}
}
export function prefetch(){
  if(__WEB__)requestAnimationFrame(()=>requestAnimationFrame(()=>{
    // A background failure must not interrupt menu interaction. Play will
    // retry failed files, retaining the settled and in-flight requests.
    if(!preparation&&!report)void shared().catch(()=>{})
  }))
}
