import {type Signal,type Hunt,type Paw} from './hunt.ts'
import {binary} from './assets.ts'
import {type Point, bearing,delta,dist,clamp} from './math.ts'

/** One mix per page. Sound is entirely local and only starts after a user gesture. */
export class FieldAudio {
  ctx?:AudioContext
  master?:GainNode
  wind?:GainNode
  pant?:GainNode
  bank:Record<string,AudioBuffer>={}
  level=.7
  muted=false
  paused=false
  pending=false
  lastStep=-2
  lastRustle=-2
  lastCall=0
  async activate(){
    if(this.ctx?.state==='suspended')await this.ctx.resume().catch(()=>{})
    if(this.ctx||this.pending||!window.AudioContext)return
    this.pending=true
    const ctx=this.ctx=new AudioContext()
    const master=this.master=ctx.createGain()
    const compressor=ctx.createDynamicsCompressor()
    compressor.threshold.value=-12
    master.connect(compressor).connect(ctx.destination)
    this.adjust()
    await Promise.all(['forest','pant','foley','breath','raven'].map(async k=>{
      try{this.bank[k]=await ctx.decodeAudioData(binary(k+'.mp3'))}catch{/* quiet fallback when a codec is unavailable */}
    }))
    this.pending=false
    function loop(b:AudioBuffer,volume:number,start:number,end:number){
      if(!b)return
      const node=ctx.createBufferSource(), gain=ctx.createGain()
      node.buffer=b
      node.loop=true
      node.loopStart=start
      node.loopEnd=end
      gain.gain.value=volume
      node.connect(gain).connect(master)
      node.start(0,start)
      return gain
    }
    this.wind=loop(this.bank.forest,.27,1.08,30.28)
    this.pant=loop(this.bank.pant,0,1.68,5.51)
  }
  adjust(){
    if(!this.ctx)return
    const target=this.paused||this.muted?0:this.level
    this.master?.gain.setTargetAtTime(target,this.ctx.currentTime,.036)
  }
  update(h:Hunt|null){
    if(!this.ctx)return
    const t=this.ctx.currentTime
    this.wind?.gain.setTargetAtTime(h?.sniff?.16:.34,t,.35)
    this.pant?.gain.setTargetAtTime(h&&h.phase==='hunt'?.63*(1-h.stamina)+.084*h.wolf.speed/11:0,t,.32)
    if(t>this.lastCall+24){
      this.lastCall=t+Math.random()*14
      this.play('raven',.24,.033,2.38,.9,Math.random()>.5?.77:-.77)
    }
  }
  play(name:string,level:number,offset:number,len:number,rate:number,pan=0){
    const c=this.ctx
    if(!c||!this.master||this.muted||this.paused||!this.bank[name])return
    const src=c.createBufferSource(),f=c.createGain(),p=c.createStereoPanner()
    src.buffer=this.bank[name]
    src.playbackRate.value=rate
    p.pan.value=clamp(pan,-1,1)
    src.connect(p).connect(f).connect(this.master)
    const t=c.currentTime
    f.gain.setValueAtTime(0,t)
    f.gain.linearRampToValueAtTime(level,t+.012)
    f.gain.setValueAtTime(level,t+len/rate-.043)
    f.gain.linearRampToValueAtTime(0,t+len/rate)
    src.start(t,offset,len)
  }
  direction(h:Hunt,p:Point){
    return Math.sin(delta(h.wolf.yaw,bearing(h.wolf,p)))
  }
  signal(h:Hunt,s:Signal){
    if(s==='sniff')this.play('breath',.31,.84,1.35,.96)
    if(s==='lunge')this.play('breath',.46,5.7,.79,.77)
    if(s==='miss')this.play('foley',.58,2.9,.89,.76)
    if(s==='catch')this.play('breath',.4,6.45,1.39,.75)
    if(s==='startle')this.play('foley',.38,1.87,1.06,1.21,this.direction(h,h.hare))
    if(s==='gasp')this.play('pant',.56,1.8,1.6,.93)
  }
  step(h:Hunt,p:Paw){
    if(p.kind==='wolf'){
      if(h.elapsed-this.lastStep<.118)return
      this.lastStep=h.elapsed
      this.play('foley',.42+.18*h.gallop,[.21,1.19,2.05,3.01,4.05,5.04][Math.floor(Math.random()*6)],.73,1.07+Math.random()*.34,(p.foot%2-.5)*.49)
    }else if(h.elapsed-this.lastRustle>.28){
      this.lastRustle=h.elapsed
      this.play('foley',.36*clamp(1-dist(h.wolf,p)/22),4.09,.61,1.52,this.direction(h,p))
    }
  }
  reset(){
    this.lastStep=this.lastRustle=-2
    this.paused=false
    this.adjust()
  }
}
