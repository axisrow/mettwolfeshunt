import {clamp, mix, offset, type Point} from './math.ts'
import {edge, type Forest, type Impact} from './terrain.ts'

export type Pose = Point & {yaw:number}
// Overlapping sections follow the rump, ribs, shoulders and muzzle. The
// forward section includes the nose extension at the peak of a jump.
const sections=[[-.36,.213],[0,.262],[.36,.242],[.68,.208],[.838,.14]] as const
type Contact=Impact & {along:number}
function interpolate(a:Pose,b:Pose,t:number):Pose {
  return {x:mix(a.x,b.x,t),z:mix(a.z,b.z,t),yaw:mix(a.yaw,b.yaw,t)}
}
function sweepBody(forest:Forest,a:Pose,b:Pose){
  let first:Contact|null=null
  // An off-centre section follows an arc as the wolf turns. Its chord can
  // miss a grazing contact by up to radius * angle² / 8. Include that error
  // in the sweep so interpolating back to impact also leaves the body clear.
  const curvature=(b.yaw-a.yaw)**2/8
  for(const [along,r] of sections){
    const from=along?offset(a,a.yaw,along):a
    const to=along?offset(b,b.yaw,along):b
    const hit=forest.sweep(from,to,r+Math.abs(along)*curvature,true)
    if(hit&&(!first||hit.t<first.t))first={...hit,along}
  }
  return first
}
// Sample yaw as well as translation. A large rotation between stationary
// points can carry the muzzle through a tree even with zero forward speed.
export function bodyHit(forest:Forest,a:Pose,b:Pose):Contact|null {
  const steps=Math.max(1,Math.ceil(Math.abs(b.yaw-a.yaw)/.055))
  if(steps===1)return sweepBody(forest,a,b)
  let from=a
  for(let i=0;i<steps;i++){
    const to=interpolate(a,b,(i+1)/steps)
    const hit=sweepBody(forest,from,to)
    if(hit)return {...hit,t:(i+hit.t)/steps}
    from=to
  }
  return null
}
export function travel(forest:Forest,a:Pose,b:Pose,onFoot:boolean){
  b.x=clamp(b.x,-edge,edge)
  b.z=clamp(b.z,-edge,edge)
  const hit=bodyHit(forest,a,b)
  if(!hit)return {end:b,hit}
  // Stop short of the contact plane. In flight the landing direction is
  // committed, so even glancing impacts end the attack here.
  const stop=interpolate(a,b,Math.max(0,hit.t-.002))
  if(!onFoot)return {end:stop,hit}
  // On foot, slide the remaining motion along the contact plane. When
  // turning against a tree the cheek and nose can both touch it. Project
  // against each new contact before accepting a step, leaving a small gap
  // for the turn so rounding cannot pin the wolf to the exact tangent.
  const side={...b}
  let contact:Contact|null=hit
  for(let i=0;i<4&&contact;i++){
    const start=offset(stop,stop.yaw,contact.along)
    const next=offset(side,side.yaw,contact.along)
    const nx=start.x-contact.obstacle.x,nz=start.z-contact.obstacle.z
    const distance=Math.max(1e-6,Math.hypot(nx,nz))
    const separation=.0001+Math.abs(contact.along)*(side.yaw-stop.yaw)**2*.5
    const inward=(next.x-start.x)*nx+(next.z-start.z)*nz
    const slide=Math.min(0,inward/distance-separation)/distance
    side.x=clamp(side.x-slide*nx,-edge,edge)
    side.z=clamp(side.z-slide*nz,-edge,edge)
    contact=bodyHit(forest,stop,side)
  }
  const end=contact?interpolate(stop,side,Math.max(0,contact.t-.002)):side
  return {end,hit}
}
