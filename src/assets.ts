import {Texture, SRGBColorSpace} from 'three'
declare global {
  interface Window {data:Record<string,string>}
}
export function binary(key:string){
  const decoded=atob(window.data[key])
  const bytes=new Uint8Array(decoded.length)
  for(let i=0;i<bytes.length;i++)bytes[i]=decoded.charCodeAt(i)
  return bytes.buffer
}
export const maps:Record<string,Texture>={}
let ready:Promise<void>|undefined
export function prepareMaps(){
  if(!ready)ready=Promise.all(Object.keys(window.data).filter(k=>k.endsWith('.webp')).map(async key=>{
    const img=new Image()
    img.src='data:image/webp;base64,'+window.data[key]
    await img.decode()
    const texture=new Texture(img)
    texture.colorSpace=SRGBColorSpace
    texture.anisotropy=4
    texture.needsUpdate=true
    maps[key.slice(0,-5)]=texture
  })).then(()=>{})
  return ready
}
