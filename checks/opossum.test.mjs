import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Hunt,neutral,limit} from '../src/hunt.ts'
import {Forest,start} from '../src/terrain.ts'
import {SnowDepth} from '../src/prints.ts'
import {preyKinds,levelNames,fauna} from '../src/fauna.ts'
import {offset,bearing,delta,dist} from '../src/math.ts'

// The opossum is a separate mode. Everything here checks the two promises of
// that mode: it only ever enters through an explicit roster, alone, and the
// ordinary hunt stays exactly what it was before, during and after it.
const forest=new Forest()
const levels=Object.keys(levelNames)
const separate=(seed,level='normal')=>new Hunt(forest,seed,level,['opossum'])
const snapshot=h=>JSON.stringify([h.wolf,h.animals,h.target,h.pinned,h.route,h.elapsed,h.simTime,h.lastSight,
  h.stamina,h.sniff,h.scentDelay,h.sensedAt,h.sensedKind,h.hintFor,h.nextHint,h.lunge,
  h.trail.map(p=>[p.x,p.z,p.yaw,p.time,p.kind,p.foot])])
function play(h){
  for(let i=0;i<12*120;i++)
    h.step(1/120,{...neutral(),up:i>240,sprint:i>900,left:i>480&&i<560,right:i>700&&i<790})
  return snapshot(h)
}

test('the ordinary hunt never holds, tracks or selects an opossum across seeds, levels and relaunches',()=>{
  const names=[...preyKinds].sort()
  for(let seed=-7;seed<=136;seed++)for(const level of levels){
    // The same seed twice is a relaunch: "Ещё раз" or a return to the menu.
    for(const h of [new Hunt(forest,seed,level),new Hunt(forest,seed,level)]){
      assert.deepEqual(Object.keys(h.animals).sort(),names)
      assert.deepEqual([...h.kinds],[...preyKinds])
      assert.ok(h.trail.length>300&&h.trail.every(p=>preyKinds.includes(p.kind)))
      for(let i=0;i<9;i++){h.cycleTarget();assert.ok(preyKinds.includes(h.target))}
      assert.ok(preyKinds.includes(h.closest()))
      // Neither a key nor a stale preference can name it inside the ordinary hunt.
      h.pick('opossum')
      h.pick('opossum',false,false)
      assert.ok(preyKinds.includes(h.target))
    }
  }
})

test('the separate hunt holds the opossum alone on its own trail, identically for the same seed',()=>{
  const gaps=new Set()
  for(let seed=1;seed<=96;seed++){
    const h=separate(seed)
    assert.deepEqual(Object.keys(h.animals),['opossum'])
    assert.deepEqual([...h.kinds],['opossum'])
    assert.equal(h.target,'opossum')
    assert.equal(h.closest(),'opossum')
    const track=h.trail,a=h.animals.opossum
    assert.ok(track.length>100&&track.every(p=>p.kind==='opossum'))
    assert.ok(dist(start,track[0])<3.1&&dist(a,track.at(-1))<2.1)
    assert.ok(!forest.blocked(a.x,a.z,Math.max(fauna.opossum.size,.3)))
    assert.ok(track.every(p=>!forest.blocked(p.x,p.z,.12)))
    assert.ok(h.gap>32)
    gaps.add(h.gap.toFixed(2))
    // Cycling, the number keys and proximity cannot choose anything else.
    const before=snapshot(h).slice(-4000)
    h.cycleTarget()
    for(const kind of preyKinds)h.pick(kind)
    assert.equal(h.target,'opossum')
    assert.equal(snapshot(h).slice(-4000),before)
  }
  assert.ok(gaps.size>80,'seeds give distinct hunts')
  const first=separate(41,'hard')
  assert.deepEqual(first.trail,separate(41,'hard').trail)
  assert.deepEqual(first.animals,separate(41).animals)
})

test('the separate hunt has a real pursuit and the ordinary outcomes on every level',()=>{
  for(const level of levels)for(const seed of [3,11,29,58,77]){
    const h=separate(seed,level),signals=[]
    h.signal=s=>signals.push(s)
    assert.ok(h.gap>20&&!h.running)
    let fled=0
    for(let i=0;i<150*120&&h.phase==='hunt';i++){
      const d=delta(h.wolf.yaw,bearing(h.wolf,h.quarry))
      if(h.canStrike&&h.gap<2.66)h.attack()
      h.step(1/120,{...neutral(),up:Math.abs(d)<1,sprint:h.gap<9||h.running,left:d<-.053,right:d>.053})
      if(h.running)fled++
    }
    // A short-sighted animal, it hears the wolf coming, breaks away and
    // leaves a fresh trail before the lunge.
    assert.ok(fled>30,level+' '+seed+' never fled')
    assert.ok(h.trail.some(p=>p.kind==='opossum'&&p.time>0))
    assert.equal(h.phase,'feeding',level+' '+seed)
    assert.equal(h.target,'opossum')
    assert.equal(h.contact.quarry.kind,'opossum')
    for(const s of ['startle','lunge','catch'])assert.ok(signals.includes(s),s)
    assert.ok(h.elapsed<limit)
    const clock=h.elapsed
    for(let i=0;i<6*120;i++)h.step(1/120,neutral())
    assert.equal(h.phase,'won')
    assert.equal(h.elapsed,clock)
  }
  const idle=separate(5)
  for(let i=0;i<179*120;i++)idle.step(1/120,neutral())
  assert.equal(idle.phase,'hunt')
  idle.step(1,neutral())
  assert.equal(idle.phase,'lost')
  assert.equal(idle.timeLeft,0)
})

test('inside a separate hunt no key or card re-targets its only animal or cancels the scent',()=>{
  const h=separate(12,'easy')
  // As the menu starts it: the chosen animal, then a scent taken on the move.
  h.pick('opossum',true,false)
  for(let i=0;i<150;i++)h.step(1/120,{...neutral(),up:true})
  h.smell()
  for(let i=0;i<40;i++)h.step(1/120,{...neutral(),up:true})
  assert.equal(h.pinned,true)
  assert.ok(h.sniff>3&&h.scentDelay>4)
  const before=snapshot(h)
  // What Tab, 0, 1–4 and the single card do in the running game.
  h.cycleTarget()
  h.pick(h.closest(),false)
  for(const kind of preyKinds)h.pick(kind,true)
  h.pick('opossum',true)
  assert.equal(h.pinned,true,'0 kept the target pinned')
  assert.ok(Math.abs(h.sniff-(3.8-40/120))<1e-9,'the scent was not cancelled')
  assert.equal(snapshot(h),before,'the hunt is exactly as it was')
  // The scent still runs out on its own and the hunt still ends in a capture.
  for(let i=0;i<480;i++)h.step(1/120,neutral())
  assert.equal(h.sniff,0)
  assert.ok(h.scentDelay>0&&h.scentDelay<5)
  for(let i=0;i<60*120&&h.phase==='hunt';i++){
    const d=delta(h.wolf.yaw,bearing(h.wolf,h.quarry))
    if(h.canStrike&&h.gap<2.66)h.attack()
    h.step(1/120,{...neutral(),up:Math.abs(d)<1,sprint:h.gap<9||h.running,left:d<-.053,right:d>.053})
  }
  assert.equal(h.phase,'feeding')
  // The ordinary hunt keeps its keys: 0 follows the nearest and drops the pinned trail.
  for(const level of levels){
    const k=new Hunt(forest,12,level)
    k.pick('roe',true,false)
    k.smell()
    const nearest=k.closest()
    k.pick(nearest,false)
    assert.equal(k.pinned,false)
    assert.equal(k.target,nearest)
    assert.equal(k.sniff,0)
  }
})

test('a separate hunt leaves no trace in the ordinary hunt that follows it',()=>{
  for(const level of levels)for(const seed of [2,9,16,23,31,47]){
    const reference=play(new Hunt(forest,seed,level))
    // A separate hunt and an abandoned one run in between, on the same seed.
    play(separate(seed,level))
    play(separate(seed+1,level))
    assert.equal(play(new Hunt(forest,seed,level)),reference,level+' '+seed)
  }
})

test('an opossum step leaves a hand-like print with toes ahead of the palm',()=>{
  const depth=new SnowDepth()
  const step={x:12,z:-40.5,yaw:.4,kind:'opossum',foot:0,time:1}
  depth.update([step],step)
  // Pad offsets in prints.ts are in centimetres, positive Z behind the animal.
  const palm=offset(step,step.yaw,-.013)
  const toe=offset(step,step.yaw,.029)
  const outer=offset(step,step.yaw,.018,-.035)
  const past=offset(step,step.yaw,-.09)
  assert.ok(depth.sample(palm.x,palm.z)<-.004)
  assert.ok(depth.sample(toe.x,toe.z)<-.001)
  assert.ok(depth.sample(outer.x,outer.z)<-.001)
  assert.ok(depth.sample(past.x,past.z)>=0)
})
