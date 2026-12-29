import {Texture, SRGBColorSpace} from 'three'
import {embedded} from './files.ts'
let buffers:Record<string,ArrayBuffer>={}
export function binary(key:string){
  return buffers[key]??embedded(key)
}
export const maps:Record<string,Texture>={}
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
    texture.anisotropy=4
    texture.needsUpdate=true
    maps[key.slice(0,-5)]=texture
  }))
}
