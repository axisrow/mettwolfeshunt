/** Blood at a kill. Drops leave at the catch, land exactly where they fell,
 * and the pool spreads while the wolf feeds. A new hunt starts clean. */
import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import '../tools/actors.mjs'
import {Blood,dropCapacity,markCapacity,poolSpan} from '../src/blood.ts'
import {Hunt,neutral} from '../src/hunt.ts'
import {Forest,ground,start} from '../src/terrain.ts'
import {Creature} from '../src/animal.ts'
import {Departure,leaveAt} from '../src/braking.ts'
import {dist} from '../src/math.ts'

const forest=new Forest()
const almost=(a,b,t=1e-9)=>assert.ok(Math.abs(a-b)<=t,`${a} vs ${b}`)
// A hunt brought to a catch, the way motion.test.mjs does it.
function caught(kind='hare'){
  const h=new Hunt(forest,10,'normal',kind==='opossum'?['opossum']:undefined)
  h.pick(kind)
  Object.assign(h.quarry,{x:h.wolf.x,z:h.wolf.z-1.6,yaw:0})
  h.attack()
  for(let i=0;i<120&&h.phase!=='feeding';i++)h.step(1/90,neutral())
  assert.equal(h.phase,'feeding')
  // Let the slide after the catch carry the wolf to its stop.
  for(let i=0;i<40;i++)h.step(1/90,neutral())
  return h
}
// The path of one drop under gravity and air drag, solved without stepping.
function landing(x0,y0,z0,vx,vy,vz){
  const k=1.9,g=9.81
  const at=t=>{
    const run=(1-Math.exp(-k*t))/k
    return [x0+vx*run,y0+(vy+g/k)*run-g*t/k,z0+vz*run]
  }
  let low=0,high=6
  for(let i=0;i<90;i++){
    const t=(low+high)/2,[x,y,z]=at(t)
    if(y>ground(x,z)+.003)low=t;else high=t
  }
  return at(low)
}

test('a catch throws a fan of drops forward and up, and no earlier signal throws any',()=>{
  const blood=new Blood(),h=new Hunt(forest,10,'normal')
  h.pick('hare')
  Object.assign(h.quarry,{x:h.wolf.x,z:h.wolf.z-1.6,yaw:0})
  h.attack()
  let catches=0,thrower
  h.signal=s=>{
    if(s!=='catch')return
    catches++
    thrower=h.contact.wolf
    const y=ground(h.wolf.x,h.wolf.z)+.5
    blood.bite({x:h.wolf.x,y,z:h.wolf.z},h.wolf.yaw,h.contact.wolf.speed)
  }
  for(let i=0;i<120&&h.phase!=='feeding';i++){
    assert.equal(blood.alive,0,'blood before the catch')
    h.step(1/90,neutral())
  }
  assert.equal(h.phase,'feeding')
  assert.equal(catches,1)
  assert.equal(blood.alive,50)
  const d=blood.drops
  for(let i=0;i<dropCapacity;i++){
    const n=i*8
    if(!d[n+6])continue
    const forward=d[n+3]*Math.sin(thrower.yaw)-d[n+5]*Math.cos(thrower.yaw)
    assert.ok(forward>0,'drop thrown backwards')
    assert.ok(d[n+4]>0,'drop thrown downwards')
    assert.ok(d[n+6]>=.004&&d[n+6]<.011,'drop size')
  }
})

test('every drop lands as one stain at the exact point where it met the snow',()=>{
  const blood=new Blood(),h=new Hunt(forest,10,'normal')
  h.pick('roe')
  Object.assign(h.quarry,{x:h.wolf.x,z:h.wolf.z-1.6,yaw:0})
  h.attack()
  const y=ground(h.wolf.x,h.wolf.z)+.55
  h.signal=s=>{if(s==='catch')blood.bite({x:h.wolf.x,y,z:h.wolf.z},h.wolf.yaw,h.contact.wolf.speed)}
  for(let i=0;i<120&&h.phase!=='feeding';i++)h.step(1/90,neutral())
  const thrown=blood.alive
  assert.ok(thrown>=50)
  for(let i=0;i<600&&blood.alive;i++)blood.update(1/240,false)
  assert.equal(blood.alive,0,'a drop never came down')
  assert.equal(blood.count,thrown,'one stain per drop')
  const m=blood.marks
  for(let i=0;i<blood.count;i++){
    const n=i*8
    assert.ok(m[n+3]>0&&m[n+4]>=m[n+3],'a stain stretched along its travel')
    almost(m[n+6],.68,1e-6)
  }
  // One drop with a known start: the stepped flight agrees with the solved path.
  const single=new Blood()
  single.drip({x:h.wolf.x+.3,y:y+.2,z:h.wolf.z},{x:.31,y:-.22,z:.44})
  const d=single.drops,[x,y0,z]=landing(d[0],d[1],d[2],d[3],d[4],d[5])
  for(let i=0;i<1200&&single.alive;i++)single.update(1/240,false)
  assert.equal(single.count,1)
  assert.ok(Math.hypot(single.marks[0]-x,single.marks[1]-z)<.004,'stain away from the solved landing '+Math.hypot(single.marks[0]-x,single.marks[1]-z))
  almost(single.marks[5],single.clock,1e-5,'a stain is born when it lands')
})

test('the pool spreads with the square root of time while feeding, then keeps its size',()=>{
  for(const body of [.26,.47,.85]){
    const blood=new Blood(),at={x:start.x,z:start.z}
    blood.pool(at,.7,body)
    assert.equal(blood.count,1)
    const reach=.17+.3*body
    almost(blood.radius,reach*.25)
    let previous=blood.radius
    const first=previous
    for(let i=0;i<480;i++){
      blood.update(1/120,i<360)
      assert.ok(blood.radius>=previous-1e-12,'the pool shrank')
      previous=blood.radius
    }
    assert.ok(previous>first*3.9,'the pool did not spread')
    almost(previous,reach,1e-6)
    almost(blood.marks[3],reach*poolSpan,1e-6)
    assert.equal(blood.marks[6],1,'the pool shows a whole tile')
    blood.update(1/120,false)
    almost(blood.radius,previous)
    assert.equal(blood.count,1,'the pool alone leaves no stains')
  }
})

test('a restart clears every drop and stain, and the same hunt spills the same blood',()=>{
  const first=new Blood(),second=new Blood(),run=blood=>{
    blood.bite({x:0,y:ground(0,0)+.5,z:0},.4,12)
    blood.pool({x:.5,z:-.3},.4,.26)
    for(let i=0;i<90;i++)blood.update(1/90,true)
    blood.spit({x:.4,y:.3,z:-.2},{x:.1,y:-.4,z:-.3},8)
    for(let i=0;i<240;i++)blood.update(1/120,false)
  }
  run(first)
  run(second)
  assert.deepEqual(first.drops,second.drops)
  assert.deepEqual(first.marks,second.marks)
  assert.ok(first.count>50&&first.alive===0)
  first.reset()
  assert.equal(first.alive,0)
  assert.equal(first.count,0)
  assert.equal(first.radius,0)
  assert.equal(first.clock,0)
  assert.ok(first.drops.every(v=>v===0)&&first.marks.every(v=>v===0),'blood left after a restart')
  run(first)
  assert.deepEqual(first.marks,second.marks,'a restart did not reset the sequence')
})

test('lower detail throws fewer drops, and no hunt overflows a buffer',()=>{
  const counts={}
  for(const level of [1,.7,.4]){
    const blood=new Blood()
    blood.level=level
    blood.bite({x:0,y:ground(0,0)+.5,z:0},0,12)
    counts[level]=blood.alive
  }
  assert.deepEqual(counts,{1:50,'0.7':35,'0.4':20})
  assert.ok(counts[1]>counts['0.7']&&counts['0.7']>counts['0.4'])
  const flood=new Blood()
  for(let i=0;i<900;i++)flood.drip({x:0,y:ground(0,0)+.05,z:0},{x:0,y:0,z:0})
  assert.equal(flood.alive,dropCapacity)
  for(let i=0;i<900;i++)flood.update(1/90,false)
  assert.equal(flood.alive,0)
  assert.equal(flood.count,markCapacity)
})

test('the wolf lifts its head and draws back two strides on feet that never slide',()=>{
  const h=caught(),wolf=new Creature('wolf'),leave=new Departure()
  wolf.leave=leave
  const paws=[15,20,24,28],point=new T.Vector3()
  const foot=id=>wolf.bones[id].getWorldPosition(point).clone()
  wolf.animate(h,3,false)
  const head=wolf.bones[4].getWorldPosition(new T.Vector3()),where=wolf.group.position.clone()
  const held=paws.map(foot),free=[false,false,false,false]
  const prints=h.trail.length
  let slip=0,lowest=0,highest=0
  for(let n=1;n<=Math.round(2.1*90);n++){
    const t=3+n/90
    h.finishTime=t
    wolf.animate(h,t,false)
    // Every limb keeps the lengths it was built with.
    for(const [first,last] of [[11,15],[16,20],[21,24],[25,28]])
      for(let i=first;i<last;i++)almost(wolf.bones[i].position.distanceTo(wolf.bones[i+1].position),wolf.rest[i].distanceTo(wolf.rest[i+1]))
    paws.forEach((id,j)=>{
      const at=foot(id)
      leave.step(id,t)
      if(leave.air>0)free[j]=true
      else if(free[j]){free[j]=false;held[j]=at}
      else slip=Math.max(slip,at.distanceTo(held[j]))
      lowest=Math.min(lowest,at.y-ground(at.x,at.z))
    })
    if(n%30===0)highest=Math.max(highest,wolf.bones[4].getWorldPosition(point).y)
  }
  almost(leave.back,.9,1e-6)
  assert.ok(dist(wolf.group.position,where)>.89,'the wolf did not draw back')
  // Two strides away from the prey, in the opposite direction to its heading.
  const away={x:Math.sin(h.contact.stop.yaw),z:-Math.cos(h.contact.stop.yaw)}
  const gone={x:wolf.group.position.x-where.x,z:wolf.group.position.z-where.z}
  assert.ok(gone.x*away.x+gone.z*away.z<-.89,'the wolf did not back away along its heading')
  assert.ok(highest>head.y+.25,`head rose ${highest-head.y}`)
  assert.ok(slip<.002,'a supporting paw slid '+slip)
  assert.ok(lowest>-.03,'a paw went under the snow '+lowest)
  assert.equal(h.trail.length-prints,8,'each step leaves its print')
})

test('the wolf never draws back through what stands behind it',()=>{
  const h=caught(),wolf=new Creature('wolf'),leave=new Departure()
  wolf.leave=leave
  const clear=h.forest.clear.bind(h.forest),stop={...h.contact.stop}
  h.forest.clear=(a,b,r)=>dist(b,stop)<.6&&clear(a,b,r)
  for(let n=0;n<=Math.round(2.1*90);n++){
    h.finishTime=3+n/90
    wolf.animate(h,h.finishTime,false)
  }
  almost(leave.back,.45,1e-6)
  assert.ok(dist(wolf.group.position,stop)>.44&&dist(wolf.group.position,stop)<.47,'the wolf stopped short of one stride')
})
