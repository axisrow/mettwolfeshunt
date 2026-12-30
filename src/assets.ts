import {Texture, SRGBColorSpace,RepeatWrapping} from 'three'
import {embedded} from './files.ts'
let buffers:Record<string,ArrayBuffer>={}
export function binary(key:string){
  return buffers[key]??embedded(key)
}
export const maps:Record<string,Texture>={}
// Material uniforms are shared by all LODs. A missing optional map must
// never leave a black sampler, nor trigger recompilation on a running hunt.
const detail=new Map<string,{tex:{value:Texture},mix:{value:number}}>()
export function extraMap(name:string,base:Texture){
  if(!detail.has(name))detail.set(name,{tex:{value:maps[name]??base},mix:{value:maps[name]?1:0}})
  return detail.get(name)!
}
export function fadeMaps(dt:number){
  for(const [name,state] of detail)if(maps[name]&&state.mix.value<1){
    state.tex.value=maps[name]
    state.mix.value=Math.min(1,state.mix.value+dt*1.35)
  }
}
export async function prepareMaps(files?:Record<string,ArrayBuffer>,images?:Record<string,HTMLImageElement>){
  if(files)buffers=files
  const keys=Object.keys(images??window.data).filter(k=>k.endsWith('.webp'))
  await Promise.all(keys.map(async key=>{
    if(maps[key.slice(0,-5)])return
    const image=images?.[key]??new Image()
    if(!images){
      image.src='data:image/webp;base64,'+window.data[key]
      await image.decode()
    }
    const texture=new Texture(image)
    texture.colorSpace=SRGBColorSpace
    // The blood atlas holds two tiles side by side; the snow looks at one square
    // of it and must never see the next repeat.
    if(key.endsWith('-hd.webp')&&key!=='blood-hd.webp')texture.wrapT=texture.wrapS=RepeatWrapping
    texture.anisotropy=4
    texture.needsUpdate=true
    maps[key.slice(0,-5)]=texture
  }))
}
