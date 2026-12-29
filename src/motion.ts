import {binary} from './assets.ts'
import {type Hunt,strideTime,strideLength} from './hunt.ts'
import {smooth,clamp,mix,dist} from './math.ts'

/** Poses from art/retarget.py. 29 absolute sagittal rotations (radians),
 * then horizontal and vertical displacement of the pelvis (metres). */
type Clips=Record<string,number[][]>
let clips:Clips
const count=31
export const parent=[-1,0,1,2,3,4,4,4,0,8,9,2,11,12,13,14,2,16,17,18,19,0,21,22,23,0,25,26,27]
function sample(dst:Float64Array,clip:string,time:number,loop=false){
  const frames=clips[clip]
  const len=frames.length
  const p=loop?(time-Math.floor(time))*len:clamp(time)*(len-1)
  const a=Math.floor(p),b=loop?(a+1)%len:Math.min(len-1,a+1)
  const f=p-a
  for(let i=0;i<count;i++)dst[i]=mix(frames[a][i],frames[b][i],f)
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
  animate(h:Hunt,t:number,hare:boolean){
    const p=this.pose,g=this.stride,m=this.action
    const eating=h.phase==='feeding'||h.phase==='won'
    const contact=eating?h.contact:null
    const a=hare?(contact?.hare??h.hare):(contact?.wolf??h.wolf)
    const gait=contact?.gallop??h.gallop
    const braking=contact?dist(a,hare?h.hare:h.wolf)/strideLength(hare,gait):0
    const phase=a.cycle+braking
    const lunge=contact?.lunge??h.lunge
    const travel=(!hare&&h.elapsed>0&&!contact)?Math.min(a.speed,h.progressSpeed):a.speed
    const movement=smooth(.03,hare?2:1.75,travel)
    if(hare){
      sample(p,'sitPose',0)
      const listen=smooth(0,1,h.alert)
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
      blend(p,g,movement)
      if(eating){
        g.set(p)
        p.fill(0)
        p[0]=-.22;p[1]=-.18;p[3]=-.2;p[4]=-.14
        p[6]=.9;p[7]=1.06
        p[12]=.49;p[17]=.36
        p[21]=-.26;p[25]=-.41
        blend(p,g,contact?smooth(.31,0,h.finishTime):0)
      }
      return p
    }
    sample(p,'rest',(t*.3)%1)
    p[3]+=.017*Math.sin(t*3)
    p[4]*=.75
    p[5]=p[4]-.012
    p[6]=p[7]=p[4]
    sample(g,'trot',phase,true)
    if(gait>.0001){
      sample(m,'gallop',phase,true)
      blend(g,m,gait)
    }
    blend(p,g,movement)
    if(!eating&&Math.abs(h.pivotSpeed)>.01){
      sample(g,'trot',h.pivotPhase,true)
      const stepping=smooth(.02,2.1,Math.abs(h.pivotSpeed))*(1-movement)
      // The animal takes small steps around the outside shoulder in a pivot.
      for(let j=11;j<29;j++)p[j]=mix(p[j],g[j],stepping*.19)
      p[30]+=stepping*g[30]*.12
    }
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
      const weight=smooth(0,.21,f)*smooth(1,.78,f)
      const drop=smooth(.12,.6,f)*smooth(.98,.77,f)
      // Keep the arc and the legs on the same timeline throughout the leap.
      sample(g,'gallop',.55+f*.79+braking,true)
      blend(p,g,weight)
      sample(m,'strike',.12+.6*f)
      p[30]+=.137*weight*(1-drop*.93)
      p[3]=mix(p[3],m[3]*.66-.46-.46*drop,weight)
      p[4]=mix(p[4],m[4]*.6-.32-.38*drop,weight)
      p[5]=p[4]-.075-.24*weight
      p[6]=p[7]=p[4]+.5*weight
    }
    if(eating){
      // Stay in the low part of the feeding action so the nose is in reach.
      const settle=smooth(0,.42,h.finishTime)
      blend(p,clips.feedPose[0],settle)
      sample(m,'eat',.233+.067*Math.sin(h.finishTime*4.4))
      const chew=Math.sin(h.finishTime*7.3)
      p[3]+=((m[3]+.96)*.41+.028*chew)*settle
      p[4]+=((m[4]+1.06)*.58+.056*chew)*settle
      p[5]=mix(p[5],p[4]-.028-.055*(1+chew),settle)
    }
    return p
  }
}

