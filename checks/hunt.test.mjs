import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Hunt,limit,neutral,strideTime} from '../src/hunt.ts'
import {Forest,edge,start} from '../src/terrain.ts'
import {bearing,delta,dist,offset} from '../src/math.ts'

const forest=new Forest()
function round(seed=8){return new Hunt(forest,seed)}
function simulate(h,duration,keys={}){
  const count=Math.ceil(duration*90)
  const control={...neutral(),...keys}
  for(let n=0;n<count;n++)h.step(duration/count,control)
}
const almost=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} vs ${b}`)
test('three minutes of active play, no movement after timeout',()=>{
  const h=round()
  assert.equal(limit,180)
  simulate(h,179.75)
  assert.equal(h.phase,'hunt')
  almost(h.timeLeft,.25)
  simulate(h,.25)
  assert.equal(h.phase,'lost')
  assert.equal(h.timeLeft,0)
  simulate(h,10,{up:true})
  h.attack()
  h.smell()
  assert.equal(h.lunge,0)
  assert.equal(h.sniff,0)
  assert.equal(h.totalDistance,0)
})
test('new hunts have traversable but varied tracks and one hare',()=>{
  const end=new Set()
  for(let seed=7;seed<=65;seed++){
    const h=round(seed)
    assert.ok(h.gap>=43&&h.gap<=77)
    assert.ok(dist(start,h.trail[0])<2.5)
    assert.ok(dist(h.hare,h.trail.at(-1))<2.1)
    assert.ok(!forest.blocked(h.hare.x,h.hare.z,.3))
    assert.ok(h.trail.every(p=>p.kind==='hare'&&!forest.blocked(p.x,p.z,.12)))
    end.add(h.hare.x.toFixed(2))
  }
  assert.ok(end.size>42)
  assert.deepEqual(round(3).trail,round(3).trail)
})
test('steering, braking and a deliberate turn from rest',()=>{
  const h=round()
  simulate(h,1,{up:true})
  assert.ok(h.wolf.z<start.z-3)
  simulate(h,.5,{down:true})
  assert.ok(h.wolf.speed<.1)
  almost(h.wolf.yaw,0)
  simulate(h,.1)
  simulate(h,1.1,{down:true})
  almost(h.wolf.yaw,Math.PI)
  simulate(h,.15,{right:true})
  assert.ok(h.wolf.yaw>Math.PI)
  simulate(h,.6,{left:true})
  assert.ok(h.wolf.yaw<Math.PI)
})
test('sprint tires the wolf and resting restores stamina',()=>{
  const h=round()
  const signals=[]
  h.signal=s=>signals.push(s)
  simulate(h,1,{sprint:true,up:true})
  assert.ok(h.sprinting&&h.stamina<.9&&h.wolf.speed>10)
  simulate(h,7.63,{sprint:true,up:true})
  assert.ok(h.exhausted&&!h.sprinting&&signals.includes('gasp'))
  simulate(h,2.4)
  assert.ok(!h.exhausted&&h.stamina>.42)
  simulate(h,3)
  almost(h.stamina,1)
})
test('scent is a snapshot with a cooldown, attack interrupts it',()=>{
  const h=round(),p={x:h.hare.x,z:h.hare.z}
  h.smell()
  assert.ok(h.sniff>0)
  h.hare.x+=2
  h.smell()
  assert.deepEqual(h.sensedAt,p)
  simulate(h,4)
  assert.equal(h.sniff,0)
  assert.ok(h.scentDelay>.9)
  simulate(h,1.1)
  h.smell()
  assert.notDeepEqual(h.sensedAt,p)
  h.attack()
  assert.equal(h.sniff,0)
})
test('the first missed lunge recovers and has a bounded range',()=>{
  const h=round()
  h.attack()
  h.attack()
  assert.equal(h.rushes,1)
  simulate(h,strideTime+.01)
  assert.ok(h.totalDistance>4&&h.totalDistance<5.7)
  assert.ok(!h.available&&h.missed>0)
  h.attack()
  assert.equal(h.rushes,1)
  simulate(h,.8)
  assert.ok(h.available)
})
test('rocks can be vaulted, trees and the world edge block travel',()=>{
  const small=forest.rocks.find(p=>p.h<.49)
  assert.ok(forest.vault(small,.6)>small.h)
  const b=forest.trees[0]
  const p={x:b.x+.01,z:b.z}
  forest.resolve(p,.24)
  assert.ok(dist(b,p)>=b.r+.24-1e-6)
  assert.ok(!forest.clear({x:b.x,z:b.z-1},{x:b.x,z:b.z+1}))
  const far={x:edge+15,z:-edge-100}
  forest.resolve(far,.25)
  assert.ok(Math.max(Math.abs(far.x),Math.abs(far.z))<=edge+.01)
})
test('an obstruction or a hare behind the wolf prevents a capture',()=>{
  const h=round(),tree=forest.trees[0]
  Object.assign(h.wolf,{x:tree.x,z:tree.z+tree.r+.26})
  Object.assign(h.hare,{x:tree.x,z:tree.z-tree.r-.27})
  assert.ok(h.gap<2&&!h.canStrike)
  h.attack()
  simulate(h,.45)
  assert.equal(h.phase,'hunt')
  const k=round()
  Object.assign(k.hare,offset(k.wolf,0,-.8))
  assert.ok(!k.canStrike)
  k.attack()
  simulate(k,.55)
  assert.equal(k.phase,'hunt')
})
test('a close forward lunge leads to a timed feeding shot and freezes the hunt clock',()=>{
  const h=round()
  Object.assign(h.hare,offset(h.wolf,h.wolf.yaw,2.02))
  assert.ok(h.canStrike)
  h.attack()
  simulate(h,.33)
  assert.equal(h.phase,'feeding')
  const time=h.elapsed
  assert.ok(h.contact?.wolf.speed>0)
  simulate(h,3.8,{up:true})
  assert.equal(h.phase,'feeding')
  almost(h.elapsed,time)
  simulate(h,1.42)
  assert.equal(h.phase,'won')
  assert.equal(h.rushes,1)
  almost(h.elapsed,time)
})
test('a point-blank bite cannot overshoot the hare',()=>{
  for(const gap of [.39,.48,.7,.98,1.18,1.4]){
    for(const fps of [60,90,120]){
      const h=round()
      Object.assign(h.hare,offset(h.wolf,h.wolf.yaw,gap))
      assert.equal(h.canStrike,true)
      h.attack()
      for(let j=0;j<fps*.19;j++)h.step(1/fps,neutral())
      assert.equal(h.phase,'feeding','gap '+gap+', fps '+fps)
      assert.ok(h.totalDistance<gap)
    }
  }
})
test('whole hunts remain playable across 40 seeds and different step rates',()=>{
  for(let seed=1;seed<=40;seed++){
    const h=round(seed),fps=[60,90,120][seed%3]
    for(let i=0;i<80*fps&&h.phase==='hunt';i++){
      const a=delta(h.wolf.yaw,bearing(h.wolf,h.hare))
      if(h.canStrike&&h.gap<2.8)h.attack()
      h.step(1/fps,{...neutral(),up:Math.abs(a)<1,sprint:h.gap<9||h.running,left:a<-.056,right:a>.056})
      assert.ok(h.stamina>=0&&h.stamina<=1)
      assert.ok(Number.isFinite(h.gap))
    }
    assert.equal(h.phase,'feeding','seed '+seed)
    assert.ok(h.elapsed<limit)
    assert.ok(h.trail.some(p=>p.kind==='wolf')&&h.trail.some(p=>p.kind==='hare'&&p.time>0))
    assert.ok(h.trail.length<=1300)
    const clock=h.elapsed
    const c=h.contact
    let remaining=dist(h.wolf,c.stop)
    for(let i=0;i<30;i++){
      h.step(1/60,neutral())
      const gap=dist(h.wolf,c.stop)
      assert.ok(gap<=remaining+1e-8)
      assert.equal(h.elapsed,clock)
      remaining=gap
    }
    almost(remaining,0)
    almost(h.gap,.63)
  }
})
