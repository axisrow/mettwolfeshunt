import {type Signal,type Hunt,type Paw} from './hunt.ts'
import {download} from './files.ts'
import {type Point, bearing,delta,dist,clamp} from './math.ts'

// Onset in the snow recording, gain correction and duration. Trigger close
// to the actual transient so the sound lands with the foot rather than after it.
const footfalls=[
  [.407,.78,.42],[1.432,.26,.45],[2.263,.72,.48],
  [3.344,.23,.39],[4.272,1.15,.42],[5.21,.66,.47]
]

/** One mix per page. Unlock the audio context in the input handler. */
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
    let ctx:AudioContext
    try{ctx=this.ctx=new AudioContext()}catch{this.pending=false;return}
    const master=this.master=ctx.createGain()
    const compressor=ctx.createDynamicsCompressor()
    compressor.threshold.value=-12
    master.connect(compressor).connect(ctx.destination)
    this.adjust()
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
    await Promise.all(['forest','pant','foley','breath','raven'].map(async k=>{
      try{
        const clip=this.bank[k]=await ctx.decodeAudioData(await download(k+'.mp3'))
        if(k==='forest')this.wind=loop(clip,.27,1.08,30.28)
        if(k==='pant')this.pant=loop(clip,0,1.68,5.51)
      }catch{/* An unavailable sound must never block the hunt. */}
    }))
    this.pending=false
  }
  adjust(){
    if(!this.ctx)return
    const target=this.paused||this.muted?0:this.level
    this.master?.gain.setTargetAtTime(target,this.ctx.currentTime,.036)
  }
  update(h:Hunt|null){
    if(!this.ctx)return
    const t=this.ctx.currentTime
    this.wind?.gain.setTargetAtTime(h?.sniff?.16:h?.phase==='hunt'?.47:.36,t,.35)
    this.pant?.gain.setTargetAtTime(h&&h.phase==='hunt'?.48*(1-h.stamina)+.071*h.wolf.speed/11:0,t,.32)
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
    if(s==='lunge')this.play('breath',.27,5.86,.56,.87)
    if(s==='miss')this.play('foley',.31,3.3,.65,.76)
    if(s==='catch'){
      this.play('breath',.33,6.49,1.36,.79)
      this.play('foley',.49,2.16,.9,.79)
    }
    if(s==='startle')this.play('foley',.26,2.24,.68,1.34,this.direction(h,h.quarry))
    if(s==='gasp')this.play('pant',.56,1.8,1.6,.93)
  }
  step(h:Hunt,p:Paw){
    if(p.kind==='wolf'){
      if(h.elapsed-this.lastStep<.118)return
      this.lastStep=h.elapsed
      const [start,gain,duration]=footfalls[Math.floor(Math.random()*footfalls.length)]
      this.play('foley',(.32+.094*h.gallop)*gain,start,duration,1+Math.random()*.32,(p.foot%2-.5)*.49)
    }else if(h.elapsed-this.lastRustle>.28){
      this.lastRustle=h.elapsed
      const rate={hare:1.52,roe:1.03,boar:.79,fox:1.35,opossum:1.3}[p.kind]
      this.play('foley',.28*clamp(1-dist(h.wolf,p)/22),4.3,.38,rate,this.direction(h,p))
    }
  }
  reset(){
    this.lastStep=this.lastRustle=-2
    this.paused=false
    this.adjust()
  }
}
