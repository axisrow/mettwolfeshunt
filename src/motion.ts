import {binary} from './assets.ts'
import {type Hunt,strideTime,strideLength} from './hunt.ts'
import {pace,resting,strides,legSample,preyWeight,type Species} from './fauna.ts'
import {smooth,clamp,mix,dist} from './math.ts'

/** Poses from art/retarget.py. 29 absolute sagittal rotations (radians),
 * then horizontal and vertical displacement of the pelvis (metres). */
type Clips=Record<string,number[][]>
let clips:Clips
const count=31
export const parent=[-1,0,1,2,3,4,4,4,0,8,9,2,11,12,13,14,2,16,17,18,19,0,21,22,23,0,25,26,27]
function sample(dst:Float64Array,clip:string,time:number,loop=false,start=0,end=count){
  const frames=clips[clip]
  const len=frames.length
  const p=loop?(time-Math.floor(time))*len:clamp(time)*(len-1)
  const a=Math.floor(p),b=loop?(a+1)%len:Math.min(len-1,a+1)
  const f=p-a
  if(!loop){
    for(let i=start;i<end;i++)dst[i]=mix(frames[a][i],frames[b][i],f)
    return
  }
  // Match first derivatives at all samples, including the cycle seam.
  const prev=frames[(a+len-1)%len],next=frames[(b+1)%len]
  const x=frames[a],y=frames[b]
  const edge=.5*f*(1-f)
  for(let i=start;i<end;i++){
    const d=y[i]-x[i]
    dst[i]=x[i]+f*d+edge*((1-f)*(x[i]-prev[i]-d)-f*(next[i]-y[i]-d))
  }
}
function blend(a:Float64Array,b:ArrayLike<number>,weight:number){
  for(let i=0;i<count;i++)a[i]=mix(a[i],b[i],weight)
}
export class Locomotion {
  pose=new Float64Array(count)
  action=new Float64Array(count)
  stride=new Float64Array(count)
  constructor(){
    clips??=JSON.parse(new TextDecoder().decode(binary('gaits.motion')))
  }
  animate(h:Hunt,t:number,kind:Species,leave=0){
    const p=this.pose,g=this.stride,m=this.action
    const wolf=kind==='wolf'
    const live=wolf?h.wolf:h.animals[kind]
    const eating=(h.phase==='feeding'||h.phase==='won')&&(wolf||kind===h.target)
    const contact=eating?h.contact:null
    const a=contact?(wolf?contact.wolf:contact.quarry):live
    const gait=contact?.gallop??h.gallop
    const stride=wolf?strideLength(false,gait):pace(kind).stride
    const braking=contact?dist(a,live)/stride:0
    const phase=a.cycle+braking
    const lunge=contact?.lunge??h.landing?.lunge??h.lunge
    const travel=wolf&&h.elapsed>0&&!contact?Math.min(a.speed,h.progressSpeed):a.speed
    let movement=wolf?smooth(.03,1.75,travel):preyWeight(travel,h.animals[kind])
    if(wolf&&lunge&&h.takeoffSpeed!==undefined){
      const progress=1-lunge/strideTime
      movement=mix(smooth(.03,1.75,h.takeoffSpeed),movement,smooth(0,.23,progress))
    }
    if(!wolf){
      const animal=h.animals[kind]
      const listen=smooth(0,1,animal.alert)
      if(kind==='hare'){
        sample(p,'sitPose',0)
        blend(p,clips.listenPose[0],listen)
        sample(m,'sit',(t/22.92)%1)
        sample(g,'listen',(t/16.67)%1)
        blend(m,g,listen)
        p[3]+=m[3]*.27
        p[4]+=m[4]*.42+.028*Math.sin(t*4.2)
        p[5]=p[4]
        p[6]+=m[6]*.67
        p[7]+=m[7]*.67
        sample(g,'bound',phase,true)
      }else{
        p.fill(0)
        const fox=kind==='fox',roe=kind==='roe'
        const breathe=Math.sin(t*(roe?1.58:fox?2.75:1.75))
        const scuff=(1-listen)*(.5+.5*Math.sin(t*.92+.9))
        p[3]=(roe?-.65:fox?-.31:-.4)*scuff+.085*listen+.04*breathe
        p[4]=p[5]=p[3]*.68+.037*Math.sin(t*2.35)
        p[6]=p[4]+scuff*.21
        p[7]=p[4]+scuff*.3
        p[8]=p[9]=p[10]=fox?-.115:0
        sample(g,kind,phase,true)
      }
      blend(p,g,movement)
      if(eating){
        g.set(p)
        p.fill(0)
        p[0]=-.16;p[1]=-.24;p[2]=-.12
        p[3]=-.26;p[4]=p[5]=-.36
        // The elbow bends toward the brisket. Stifle and hock fold in
        // opposite directions. The upper pair remains less extended.
        if(kind==='hare'){
          p.set([1.37,1.19,.47,.46,.39],6)
          p.set([.17,-.44,.52,-.04,-.23, .14,-.28,.39,-.27,-.28],11)
          p.set([.88,.16,.41,.13, .54,.25,.02,-.08],21)
        }else if(kind==='roe'){
          // One carpus tucks toward the chest. Let the other forelimb
          // extend, with the two hocks at slightly different stages of flex.
          p[6]=.47;p[7]=.74
          p[3]=-.61;p[4]=p[5]=-.71
          p.set([-.12,-.67,.43,-.65,-.62, .18,-.21,.38,.16,.08],11)
          p.set([.71,-.11,.58,.24, .33,.29,-.13,-.26],21)
        }else if(kind==='boar'){
          p[6]=.39;p[7]=.56
          p.set([-.17,-.58,.46,-.49,-.53, .24,-.24,.39,.18,.11],11)
          p.set([.82,.12,.49,.28, .34,.18,-.26,-.1],21)
        }else if(kind==='opossum'){
          // On its flank with the limbs folded; palms and soles stay in line
          // with the shin instead of a pastern.
          p[6]=.2;p[7]=.4
          p[3]=-.3;p[4]=p[5]=-.45
          p.set([.21,-.25,.5,0,0,-.05,-.4,.45,0,0],11)
          p.set([.5,.2,.1,0,.2,.3,.05,0],21)
          p[8]=.04;p[9]=.12;p[10]=.2
        }else{
          p[6]=.51;p[7]=.69
          p[3]=-.44;p[4]=p[5]=-.59
          p.set([.19,-.29,.49,.02,-.26, -.12,-.71,.56,-.56,-.52],11)
          p.set([.74,.17,.44,.17, .24,.17,-.18,-.12],21)
          p[8]=.06;p[9]=.19;p[10]=.31
        }
        if(contact){
          const t=h.finishTime
          // A shoulder lands first. The paws and ears lag a fraction of
          // a stride behind the torso and settle into the snow independently.
          for(let i=0;i<count;i++){
            const delay=i===6||i===7?.13:i>=21&&i<29?.081:i>=11&&i<21?.031:0
            p[i]=mix(g[i],p[i],smooth(delay,.341+delay,t))
          }
        }
      }
      return p
    }
    sample(p,'rest',t*.3,true)
    p[3]+=.017*Math.sin(t*3)
    p[4]*=.75
    p[5]=p[4]-.012
    p[6]=p[7]=p[4]
    // Sample each paw at its own support / flight fraction. Blending a
    // planted foreleg with a swinging one would slide it across the snow.
    const walk=(out:Float64Array,name:'trot'|'gallop')=>{
      sample(out,name,phase,true)
      if(a.legs)for(let i=0;i<4;i++){
        const at=legSample(i,a.legs[i],strides[name])+braking
        const start=i<2?11+5*i:21+4*(i-2)
        sample(out,name,at,true,start,start+(i<2?5:4))
      }
    }
    if(gait>.9999)walk(g,'gallop')
    else walk(g,'trot')
    if(gait>.0001&&gait<=.9999){
      walk(m,'gallop')
      blend(g,m,gait)
    }
    blend(p,g,movement)
    if(h.sniff>0){
      const time=(3.8-h.sniff)/2.07
      const strength=smooth(0,.23,time)*smooth(.92,.56,time)
      sample(m,'sniff',time)
      p[3]=mix(p[3],m[3]*1.36-.21,strength)
      p[4]=mix(p[4],m[4]*1.16-.11,strength)
      p[5]=mix(p[5],p[4]-.035,strength)
      p[6]=mix(p[6],p[4]+.08,strength)
      p[7]=mix(p[7],p[4]+.04,strength)
    }
    if(a.lift>.01){
      const weight=smooth(.01,.32,a.lift)
      sample(m,'vault',.36+weight*.33)
      p[3]=mix(p[3],m[3]-.27,weight*.62)
      p[4]=mix(p[4],m[4]-.13,weight*.6)
      for(const i of [12,13,14,17,18,19,21,22,23,25,26,27])p[i]=mix(p[i],m[i],weight*.44)
    }
    if(lunge>0){
      const f=1-lunge/strideTime
      const land=h.landing?smooth(0,.18,h.simTime-h.landing.time):0
      const weight=smooth(0,.21,f)*smooth(1,.78,f)*(1-land)
      const drop=smooth(.12,.6,f)*smooth(.98,.77,f)
      // Keep the arc and the legs on the same timeline throughout the leap.
      sample(g,'gallop',.55+f*.79+braking,true)
      blend(p,g,weight)
      sample(m,'strike',.12+.6*f)
      p[30]+=.137*weight*(1-drop*.93)-.03*Math.sin(land*Math.PI)**2
      p[3]=mix(p[3],m[3]*.66-.46-.46*drop,weight)
      p[4]=mix(p[4],m[4]*.6-.32-.38*drop,weight)
      p[5]=p[4]-.075-.24*weight
      p[6]=p[7]=p[4]+.5*weight
    }
    if(eating){
      // Stay in the low part of the feeding action so the nose is in reach.
      const settle=smooth(0,.42,h.finishTime)
      blend(p,clips.feedPose[0],settle)
      const impact=smooth(.04,.21,h.finishTime)*smooth(.53,.235,h.finishTime)
      p[1]-=.087*impact
      p[2]-=.063*impact
      p[12]-=.083*impact
      p[17]-=.11*impact
      p[13]+=.074*impact
      p[18]+=.064*impact
      p[30]-=.034*impact
      if(contact){
        const push=smooth(.04,1.35,dist(contact.wolf,contact.stop))
        p[30]+=.043*push*smooth(.031,.092,h.finishTime)*smooth(.168,.092,h.finishTime)
      }
      sample(m,'eat',.233+.067*Math.sin(h.finishTime*4.4))
      const chew=Math.sin(h.finishTime*7.3)
      p[3]+=settle*resting[h.target].neck
      p[4]+=settle*.1
      p[3]+=((m[3]+.96)*.41+.028*chew)*settle
      p[4]+=((m[4]+1.06)*.58+.056*chew)*settle
      p[5]=mix(p[5],p[4]-.028-.055*(1+chew),settle)
      // Drawing back from the prey, the whole body rises into a stand. The
      // feet are then placed on their marks as before.
      if(leave>0){
        sample(m,'rest',t*.3,true)
        blend(p,m,leave)
      }
    }
    return p
  }
}

