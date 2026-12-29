/** Reproduce the longer Easy-mode playtest without WebGL or timeouts. */
import assert from 'node:assert/strict'
import {Hunt,neutral,limit} from '../src/hunt.ts'
import {Forest} from '../src/terrain.ts'
import {preyKinds} from '../src/fauna.ts'
import {random} from '../src/math.ts'
import {bodyHit} from '../src/travel.ts'

const forest=new Forest(),rng=random(24431)
const go={...neutral(),up:true},still=neutral()
const results=[]
let predictions=0

// Branch from the first visible signal. Keep input rates and physics rates
// independent, and verify a strike against the actual fleeing animal.
function checkPrompt(h,label){
  for(const fps of [30,60,90,120,180,240]){
    const clone=Object.assign(Object.create(Hunt.prototype),h,{
      wolf:structuredClone(h.wolf),animals:structuredClone(h.animals),trail:[],supports:[]
    })
    clone.attack()
    while(clone.lunge&&clone.phase==='hunt')clone.step(1/fps,still)
    assert.equal(clone.phase,'feeding',label+' at '+fps+' fps')
    assert.equal(clone.target,h.target,label)
    predictions++
  }
}

for(let seed=1;seed<=800;seed++){
  const kind=preyKinds[(seed-1)%preyKinds.length]
  const fps=[18,25,30,50,60,90,120][seed%7]
  const delay=.15+1.6*rng()
  const label=kind+' seed '+seed+', '+fps+' fps'
  const h=new Hunt(forest,seed,'easy')
  h.pick(kind,true,false)
  let first=true,press=0
  for(let i=0;i<limit*fps&&h.phase==='hunt';i++){
    if(h.canStrike&&!press){
      if(first&&seed<=144)checkPrompt(h,label)
      first=false
      press=h.elapsed+delay
    }
    // Let late presses miss, then follow the next hint like a real player.
    if(press&&h.elapsed>=press){h.attack();press=0}
    const steps=Math.ceil(90*Math.max(1,h.timeScale)/fps)
    for(let j=0;j<steps;j++){
      const before=h.lunge?{...h.wolf}:null
      h.step(1/fps/steps,go)
      if(before)assert.equal(bodyHit(forest,before,h.wolf),null,label+' in flight')
      assert.equal(bodyHit(forest,h.wolf,h.wolf),null,label+' at '+h.elapsed)
    }
  }
  assert.equal(h.phase,'feeding',label)
  assert.equal(h.target,kind,label)
  results.push({kind,attempts:h.rushes,duration:h.elapsed})
}
for(const kind of preyKinds){
  const rows=results.filter(r=>r.kind===kind)
  const average=rows.reduce((s,r)=>s+r.duration,0)/rows.length
  console.log(kind,rows.length,'hunts,',rows.filter(r=>r.attempts===1).length,
    'on the first try, mean time',average.toFixed(1),'s')
}
console.log(results.length,'hunts and',predictions,'immediate jumps passed.')
