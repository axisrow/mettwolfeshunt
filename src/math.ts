export const tau = 2 * Math.PI
export const clamp = (x:number, a=0, b=1) => Math.min(b, Math.max(a, x))
export const mix = (x:number, y:number, t:number) => x + (y-x)*t
export function smooth(a:number,b:number,x:number) {
  const t=clamp((x-a)/(b-a))
  return t*t*(3-2*t)
}
export const damp = (a:number,b:number,k:number,dt:number) => mix(a,b,1-Math.exp(-dt*k))
export const delta = (a:number,b:number) => Math.atan2(Math.sin(b-a), Math.cos(b-a))
export const aim = (dx:number,dz:number) => Math.atan2(dx,-dz)
export function random(seed:number) {
  return () => {
    seed |= 0
    seed = seed + 0x6d2b79f5 | 0
    let x = Math.imul(seed ^ seed >>> 15,1 | seed)
    x ^= x + Math.imul(x ^ x >>> 7,61 | x)
    return ((x ^ x >>> 14) >>> 0) / 4294967296
  }
}
export type Point = {x:number,z:number}
export const dist = (a:Point,b:Point) => Math.hypot(a.x-b.x,a.z-b.z)
export function offset(p:Point, yaw:number, forward:number, right=0):Point {
  return {x:p.x + Math.sin(yaw)*forward+Math.cos(yaw)*right, z:p.z - Math.cos(yaw)*forward+Math.sin(yaw)*right}
}
export const bearing = (a:Point,b:Point) => aim(b.x-a.x,b.z-a.z)
