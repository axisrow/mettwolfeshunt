// Use the browser's animation timestamps, not the scaled simulation clock.
// Keep a rolling five seconds of completed frame intervals. A pause breaks
// the timestamp pair without throwing away the reading the player came for.
export class FrameMeter {
  private intervals=new Float64Array(4096)
  private first=0
  private size=0
  private ms=0
  private previous?:number

  reset(){
    this.first=this.size=this.ms=0
    this.pause()
  }
  pause(){this.previous=undefined}
  frame(now:number){
    const dt=this.previous===undefined?0:now-this.previous
    this.previous=now
    if(dt<=0)return
    const q=this.intervals
    while(this.size&&(this.size===q.length||this.ms+dt-q[this.first]>=5000)){
      this.ms-=q[this.first]
      this.first=(this.first+1)%q.length
      this.size--
    }
    q[(this.first+this.size)%q.length]=dt
    this.ms+=dt
    this.size++
  }
  get fps(){return this.ms>=999?this.size*1000/this.ms:undefined}
  // Ignore a slow first paint or an occasional shader-compilation hitch.
  // Mobile auto mode can afford one downgrade when the majority of frames
  // have been slow over several seconds of active play.
  get sustainedSlowdown(){
    if(this.ms<4000||this.size<5||this.size*1000>=23*this.ms)return false
    let slow=0
    for(let i=0;i<this.size;i++)
      if(this.intervals[(this.first+i)%this.intervals.length]>1000/24)slow++
    return slow>this.size*.6
  }
}
