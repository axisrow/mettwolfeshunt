import type {Control,Hunt} from './hunt.ts'
import {stickInput} from './stick.ts'
import markup from './touch.html'
import css from './touch.css'

// All controls are loaded with the forest. The start menu is usable before
// any of the gameplay code, control surfaces or models have arrived.
export class TouchControls {
  private id?:number
  private cx=0
  private cy=0
  private radius=1
  private input=stickInput(0,0,false)
  private stick:HTMLElement
  private knob:HTMLElement
  private sprint:HTMLButtonElement
  private jump:HTMLButtonElement
  private scent:HTMLElement
  private run=false
  private ready=false
  private getHunt:()=>Hunt|null
  constructor(getHunt:()=>Hunt|null){
    this.getHunt=getHunt
    const style=document.createElement('style')
    style.textContent=css
    document.head.append(style)
    const hud=document.getElementById('hud')!
    hud.insertAdjacentHTML('beforeend',markup)
    this.stick=hud.querySelector('#stick')!
    this.knob=hud.querySelector('#thumb')!
    this.sprint=hud.querySelector('#sprint')!
    this.jump=hud.querySelector('#jump')!
    this.scent=hud.querySelector('#scentBar')!
    this.scent.classList.add('pad')
    const cue=hud.querySelector<HTMLElement>('#bite')!
    // Prevent the compatibility click at lift-off. If pause or the result
    // screen appears under the held thumb it must not activate a menu item.
    for(const node of [this.stick,this.sprint,this.jump,this.scent,cue,document.getElementById('world')!])
      node.addEventListener('touchstart',e=>{if(e.cancelable)e.preventDefault()},{passive:false})
    // The stamina gauge travels with the objective instead of the stick.
    hud.querySelector('#objective')!.append(hud.querySelector('#strength')!)
    for(const node of [cue,this.scent]){
      node.role='button'
      node.tabIndex=0
      node.onkeydown=e=>{
        if(e.code==='Enter'||e.code==='Space'){
          e.preventDefault()
          e.stopPropagation()
          if(!e.repeat)node.click()
        }
      }
    }
    const act=(el:HTMLElement,fn:(h:Hunt)=>void)=>{
      const trigger=()=>{
        const h=getHunt()
        if(h)fn(h)
      }
      el.onpointerdown=e=>{
        // A second finger does not generate a compatibility mouse click.
        // Fire on contact so the signal window cannot expire on release.
        if(e.button!==0)return
        e.preventDefault()
        trigger()
      }
      el.onclick=e=>{if(e.detail===0)trigger()}
      el.oncontextmenu=e=>e.preventDefault()
    }
    act(this.jump,h=>h.attack())
    act(cue,h=>h.attack())
    act(this.scent,h=>h.smell())
    act(this.sprint,()=>this.setSprint(!this.run))
    // On a phone only the first finger dispatches a normal click. Pause
    // and change target even when the other thumb is still holding the pad.
    for(const node of document.querySelectorAll<HTMLElement>('#toolbar button,#objective')){
      node.addEventListener('pointerdown',e=>{
        if(e.pointerType==='touch'&&!e.isPrimary&&getHunt()){
          e.preventDefault()
          node.click()
        }
      })
    }
    const pad=this.stick
    pad.oncontextmenu=e=>e.preventDefault()
    pad.onpointerdown=e=>{
      if(!getHunt()||this.id!==undefined||e.button!==0)return
      e.preventDefault()
      pad.setPointerCapture(e.pointerId)
      this.id=e.pointerId
      const box=pad.getBoundingClientRect()
      this.radius=box.width*.318
      this.cx=box.left+box.width*.5
      this.cy=box.top+box.height*.5
      // Resting a thumb slightly off centre should still start straight.
      // Pressing a direction on the outer ring moves immediately.
      if(Math.hypot(e.clientX-this.cx,e.clientY-this.cy)<this.radius*.59){
        this.cx=e.clientX
        this.cy=e.clientY
      }
      pad.classList.add('held')
      this.move(e)
    }
    pad.onpointermove=e=>this.move(e)
    pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=e=>{
      if(e.pointerId===this.id)this.release()
    }
  }
  private setSprint(run:boolean){
    this.run=run
    this.sprint.setAttribute('aria-pressed',String(run))
  }
  private move(e:PointerEvent){
    const h=this.getHunt()
    if(this.id!==e.pointerId||!h)return
    const k=this.input=stickInput((e.clientX-this.cx)/this.radius,(e.clientY-this.cy)/this.radius,h.difficulty==='easy')
    this.knob.style.transform='translate('+k.x*this.radius+'px,'+k.y*this.radius+'px)'
  }
  private release(){
    const id=this.id
    this.id=undefined
    if(id!==undefined&&this.stick.hasPointerCapture(id))this.stick.releasePointerCapture(id)
    this.input=stickInput(0,0,false)
    this.stick.classList.remove('held')
    this.knob.style.transform=''
  }
  reset(){
    this.release()
    this.setSprint(false)
  }
  get forward(){return this.input.up}
  apply(k:Control){
    k.up||=this.input.up
    k.down||=this.input.down
    k.steer=this.input.steer
    k.sprint||=this.run
  }
  update(h:Hunt,ready:boolean){
    if(ready!==this.ready){
      this.ready=ready
      this.jump.classList.toggle('ready',ready)
    }
    this.jump.classList.toggle('spent',!h.available)
    this.sprint.classList.toggle('fast',h.sprinting)
    this.sprint.classList.toggle('spent',h.exhausted)
  }
}
