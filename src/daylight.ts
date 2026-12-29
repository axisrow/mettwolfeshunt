import * as T from 'three'
import {SunLight} from 'three/addons/lights/SunLight.js'

// The sun in the horizon texture is at (0.481, 0.386). The same vector
// drives surface lighting, snow crystals, mist and fur transmission.
export const morning='vec3(.022,.148,-1.)'
export const sunDir=new T.Vector3(.022,.148,-1).normalize()
export class Daylight {
  sun=new SunLight(0xffdbac,4.58)
  sky=new T.HemisphereLight(0xd4e5ff,0xbacfe2,1.85)
  constructor(scene:T.Scene){
    scene.add(this.sun,this.sky)
    const s=this.sun.shadow
    s.camera.near=.28
    s.camera.layers.enable(2)
    s.bias=-.000142
    s.normalBias=.0096
    s.intensity=.93
    this.sun.position.copy(sunDir)
    this.sun.updateMatrixWorld()
  }
  quality(level:string){
    const high=level==='high',low=level==='low'
    this.sun.castShadow=!low
    const s=this.sun.shadow
    const res=high?2048:1024
    s.mapSize.set(res,res)
    s.radius=high?1.89:1.19
    s.camera.far=high?38:27
    s.camera.updateProjectionMatrix()
    if(low&&s.map){
      s.map.dispose()
      s.map=null
    }
  }
}
