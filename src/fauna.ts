import strides from './strides.json' with {type:'json'}
import {mix,clamp,smooth} from './math.ts'

// The opossum is a separate mode: it never joins preyKinds, so the ordinary
// hunt keeps exactly the same animals, trails and odds as before.
export const preyKinds=['hare','roe','boar','fox'] as const
export const lonePrey='opossum' as const
export type PreyKind=typeof preyKinds[number]|typeof lonePrey
export type Species='wolf'|PreyKind
export const species=['wolf',...preyKinds,lonePrey] as const
export const levelNames={easy:'Лёгкий',normal:'Обычный',hard:'Сложный'}
export type Difficulty=keyof typeof levelNames

// All lengths in metres, all speeds in m/s before the difficulty time scale.
// Each profile also sets the species' turning radius and flight response.
export const fauna={
  hare:{name:'Заяц-беляк',acc:'зайца',gait:'bound',scale:.35,size:.16,body:.26,run:9.95,fade:2.1,agility:7,turn:.89,alert:7.8,hearing:7.2,avoid:.49,fall:.111,bite:.64,side:.04,hip:.077},
  roe:{name:'Косуля',acc:'косулю',gait:'roe',scale:.96,size:.28,body:.85,run:12.25,fade:2.5,agility:3.3,turn:.46,alert:12.1,hearing:8.8,avoid:.88,fall:.193,bite:.79,side:.078,hip:.121},
  boar:{name:'Кабан',acc:'кабана',gait:'boar',scale:.8,size:.33,body:.72,run:8.96,fade:1.55,agility:2.8,turn:.31,alert:6.3,hearing:5.7,avoid:.73,fall:.191,bite:.82,side:.093,hip:.122},
  fox:{name:'Лисица',acc:'лисицу',gait:'fox',scale:.513,size:.18,body:.47,run:10.72,fade:1.68,agility:5.7,turn:.75,alert:9.5,hearing:6.7,avoid:.57,fall:.105,bite:.68,side:.044,hip:.064},
  opossum:{name:'Опоссум',acc:'опоссума',gait:'opossum',scale:.4,size:.15,body:.24,run:4.4,fade:1.6,agility:4.4,turn:.62,alert:7.4,hearing:13,avoid:.41,fall:.062,bite:.6,side:.038,hip:.06}
} as const
export const pace=(kind:PreyKind)=>strides[fauna[kind].gait]
// Radians turned between two successive contacts of the same paw.
export const pivotStride=.78
// The centre of a walking turn is beside the ribcage, just behind its
// midpoint. Physics and the four planted paws use the same path.
export const turnRadius=.46
export const turnBack=.085
export const pivotClock=(cycle:number,leg:number)=>(cycle+.26+(leg===0||leg===3?0:.5))%1
export function turnFoot(leg:number,sign:number,angle:number){
  const cx=sign*turnRadius
  const x=(leg%2===0?-1:1)*(leg<2?.132:.153)-cx
  const z=(leg<2?-.334:.445)-turnBack
  const c=Math.cos(angle),s=Math.sin(angle)
  return {x:cx+x*c+z*s,z:turnBack+z*c-x*s}
}
// The outer paws widen the stance in a bend. A paw further ahead or
// behind the ribcage lands toward the inside of a circular path.
export function trackLane(leg:number,z:number,curvature:number){
  const sign=leg%2?1:-1
  const lane=(leg<2?.072:.146)+Math.abs(curvature)*.048
  return sign*Math.max(.043,lane+sign*curvature*(z*z-.154)*.5)
}
// Blend from the alert posture over the first push rather than in the few
// milliseconds it takes an escaping animal to cross the speed threshold.
export function preyWeight(speed:number,a:{running:boolean,escape:number}){
  return smooth(.03,2,speed)*(a.running?smooth(0,.115,a.escape):1)
}
// The longer bodies carry farther along the direction of the chase as
// they fall. Keep their hind legs clear of the wolf's planted forepaws.
export const resting={
  hare:{center:.187,forward:.012,neck:.39,turn:1.05},
  roe:{center:.564,forward:.071,neck:1.04,turn:.80},
  boar:{center:.478,forward:.074,neck:1.26,turn:1.05},
  fox:{center:.309,forward:.03,neck:.30,turn:.61},
  opossum:{center:.15,forward:.024,neck:-.1,turn:.94}
}
export function stepPhase(phase:number,i:number,hare:boolean,gallop:number){
  const shift=hare?strides.bound.strike[i]:mix(strides.trot.strike[i],strides.gallop.strike[i],gallop)
  return (phase+3-shift)%1
}
export const strideLength=(hare:boolean,run:number)=>hare?strides.bound.stride:mix(strides.trot.stride,strides.gallop.stride,run)
// A local foot clock traverses [0,1) under load then [1,2) in the air.
// Contact lasts almost the same *distance* in both gaits. Change the
// spacing of the footfalls only in flight, without replaying a touchdown.
export function legClock(i:number,cycle:number,run:number){
  const phase=stepPhase(cycle,i,false,run)
  const contact=contactLength(i,run)/strideLength(false,run)
  return phase<contact?phase/contact:1+(phase-contact)/(1-contact)
}
function contactLength(i:number,run:number){
  return mix(strides.trot.stance[i]*strides.trot.stride,strides.gallop.stance[i]*strides.gallop.stride,run)
}
export function advanceLeg(i:number,cycle:number,run:number,current:number,distance:number){
  const support=contactLength(i,run)
  if(current<1){
    const step=current+distance/support
    if(step<=1)return step
    distance=(step-1)*support
    current=1
  }
  const stride=strideLength(false,run)
  const phase=(support+(current-1)*(stride-support))/stride
  const error=stepPhase(cycle,i,false,run)-phase
  const relax=smooth(1,1.14,current)*smooth(2,1.84,current)
  const rate=1+relax*clamp((error-Math.round(error))*5.2,-.48,.57)
  const next=current+distance*rate/(stride-support)
  return next<2?next:(next-2)*(stride-support)/support
}
export function legSample(i:number,clock:number,spec:typeof strides.trot){
  const stance=spec.stance[i]
  return spec.strike[i]+(clock<1?clock*stance:stance+(clock-1)*(1-stance))
}
export {strides}
