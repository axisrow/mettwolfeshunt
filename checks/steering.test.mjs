import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Forest,start} from '../src/terrain.ts'
import {Hunt,neutral} from '../src/hunt.ts'
import {dist,offset,bearing,delta} from '../src/math.ts'
import {turnRadius,turnBack,preyKinds} from '../src/fauna.ts'
import {bodyHit,travel} from '../src/travel.ts'

const forest=new Forest()
const still=neutral()
const go={...still,up:true}
const near=(x,y,tolerance=1e-6)=>assert.ok(Math.abs(x-y)<tolerance,x+' vs '+y)

test('a steering key walks a mirrored arc with a head lead and planted steps',()=>{
  for(const sign of [-1,1]){
    const h=new Hunt(forest,8)
    const keys={...still,[sign===1?'right':'left']:true}
    const centre=offset(start,0,-turnBack,turnRadius*sign)
    for(let i=0;i<120;i++){
      const before=h.wolf.yaw
      h.step(1/120,keys)
      const turn=(h.wolf.yaw-before)*sign
      assert.ok(turn>0&&turn<.024)
      near(dist(centre,h.wolf),dist(centre,start))
      if(i===9)assert.ok(sign*h.gaze>sign*h.bend&&sign*h.bend>sign*h.follow)
    }
    assert.ok(h.wolf.x*sign>.8&&h.totalDistance>1)
    const prints=h.trail.filter(t=>t.kind==='wolf')
    assert.equal(new Set(prints.map(p=>p.foot)).size,4)
    const arc=leg=>prints.filter(p=>p.foot===leg).map(p=>dist(p,centre))
    for(const leg of [0,2]){
      const left=arc(leg),right=arc(leg+1)
      assert.ok(sign*(left[0]-right[0])>.1)
      assert.ok(Math.max(...left)-Math.min(...left)<.00001)
    }
    for(let i=0;i<90;i++)h.step(1/120,still)
    const rest={...h.wolf}
    h.step(.5,still)
    near(dist(h.wolf,rest),0)
    near(h.wolf.yaw,rest.yaw)
  }
})

test('a sprint banks into a wider bend and slows down, with no sudden velocity reversal',()=>{
  for(const mode of ['normal','hard']){
    const h=new Hunt(forest,35,mode)
    const keys={...go,sprint:true}
    h.step(.7,keys)
    const initial=h.wolf.speed
    for(let i=0;i<35;i++){
      const last={...h.wolf}
      h.step(1/120,{...keys,right:true})
      assert.ok(Math.abs(delta(last.yaw,bearing(last,h.wolf)))<.02)
      assert.ok(dist(last,h.wolf)/(h.wolf.yaw-last.yaw)>4)
    }
    assert.ok(h.wolf.speed<initial-.5)
    const angle=h.wolf.yaw
    h.step(1/120,{...keys,left:true})
    assert.ok(h.wolf.yaw>angle&&h.wolf.yaw-angle<.02)
    h.step(.16,{...keys,left:true})
    assert.ok(h.wolf.turn<0)
  }
})

test('a continuous sweep stops at the near side of a trunk, including grazing hits and saplings',()=>{
  const tree=forest.trees[0]
  assert.ok(forest.saplings.length>500)
  assert.deepEqual(forest.plants[2],forest.saplings)
  const sapling=forest.saplings.find(p=>p.x>-3&&p.x<0&&p.z>38&&p.z<44)
  for(const o of [tree,sapling]){
    assert.ok(forest.blocked(o.x,o.z,0))
    for(const x of [0,.16,-.16,o.r+.18]){
      const a={x:o.x+x,z:o.z+2.25,yaw:0}
      const b=offset(a,0,5.25)
      assert.ok(!forest.blocked(a.x,a.z,.24)&&!forest.blocked(b.x,b.z,.24))
      const hit=forest.sweep(a,b,.24)
      assert.equal(hit.obstacle,o)
      near(hit.t,(2.25-Math.sqrt((o.r+.24)**2-x*x))/5.25)
      const slide=travel(forest,a,{...b,yaw:0},false)
      assert.equal(slide.hit.obstacle,o)
      assert.ok(slide.end.z>o.z)
      near(slide.end.x,a.x)
      assert.equal(bodyHit(forest,a,slide.end),null)
      for(const dt of [.33,1/30,1/60,1/90,1/144]){
        const h=new Hunt(forest,5)
        Object.assign(h.wolf,a)
        h.attack()
        for(let i=0;i<Math.ceil(.36/dt);i++)h.step(dt,still)
        assert.equal(h.phase,'hunt')
        assert.equal(h.lunge,0)
        assert.ok(h.wolf.z>o.z)
        near(h.wolf.x,a.x)
        near(h.wolf.z,slide.end.z,.012)
        assert.ok(!forest.blocked(h.wolf.x,h.wolf.z,.255))
      }
    }
  }
  const a={x:tree.x-tree.r-.38,z:tree.z+1.6,yaw:0}
  const b={...offset(a,0,3.8),yaw:0}
  assert.equal(bodyHit(forest,a,b),null)
  const c={x:tree.x,z:tree.z+1.05,yaw:-Math.PI*.5}
  assert.equal(bodyHit(forest,c,{...c,yaw:Math.PI*.5}).obstacle,tree)

  // A turning muzzle traces an arc slightly outside its straight chord.
  const r=tree.r+.14+.838-.00005
  const start={x:tree.x,z:tree.z+r,yaw:-.018}
  const end={...start,yaw:.018}
  const grazing=travel(forest,start,end,false)
  assert.equal(grazing.hit.obstacle,tree)
  assert.equal(bodyHit(forest,grazing.end,grazing.end),null)
})

test('a trunk between prey and muzzle blocks both the signal and the catch',()=>{
  for(const mode of ['easy','normal','hard']){
    const h=new Hunt(forest,17,mode),o=forest.trees[0]
    Object.assign(h.wolf,{x:o.x,z:o.z+2.25,yaw:0})
    Object.assign(h.hare,{x:o.x,z:o.z-1,yaw:0})
    assert.equal(h.canStrike,false)
    const d=h.direction
    assert.equal(d.detour,o)
    assert.ok(Math.abs(d.heading)>.22&&Math.sign(d.heading)===d.side)
    h.attack()
    h.step(.33,still)
    assert.ok(h.wolf.z>o.z+o.r+.95)
    assert.equal(h.phase,'hunt')
    assert.equal(h.contact,undefined)
    assert.equal(h.canStrike,false)
    assert.match(h.nextHint,/ель/)
  }
})

test('a late jump against a sapling can be followed by turning away on foot',()=>{
  const h=new Hunt(forest,14,'easy')
  h.pick('boar',true,false)
  let late=0,impact,turn=0
  for(let i=0;i<60*20&&h.phase==='hunt';i++){
    if(!late&&h.canStrike)late=h.elapsed+.65
    if(late&&h.elapsed>=late){h.attack();late=0}
    h.step(1/60,go)
    if(h.obstruction==='tree'&&!impact)impact={...h.wolf}
    if(impact){
      assert.equal(bodyHit(forest,h.wolf,h.wolf),null)
      turn=Math.max(turn,Math.abs(delta(impact.yaw,h.wolf.yaw)))
    }
  }
  assert.ok(impact&&turn>1)
  assert.equal(h.phase,'feeding')
  assert.equal(h.target,'boar')
})

test('the easy guide counts down the remaining approach and respects manual overrides',()=>{
  const h=new Hunt(forest,68,'easy')
  Object.assign(h.hare,{...offset(h.wolf,0,11),yaw:0,speed:0})
  const far=h.toJump
  assert.ok(far>5&&far<6)
  h.hare.z+=2
  near(h.toJump,far-2)
  h.hare.speed=8
  assert.ok(h.toJump>far-1)
  Object.assign(h.hare,{...offset(h.wolf,.37,11),speed:0})
  assert.ok(h.direction.heading>0)
  h.step(.28,{...go,left:true})
  assert.ok(h.wolf.yaw<-.24)
  h.step(.74,go)
  assert.ok(h.wolf.turn>0)
  for(const level of ['normal','hard']){
    const n=new Hunt(forest,5,level)
    Object.assign(n.hare,offset(n.wolf,1,7))
    n.step(.3,go)
    near(n.wolf.yaw,0)
    assert.ok(!n.sprinting)
  }
})

test('holding forward and reacting after 650 ms can win an easy hunt for every species',()=>{
  for(const kind of preyKinds)for(const seed of [5,7,14,35]){
    const h=new Hunt(forest,seed,'easy')
    h.pick(kind,true,false)
    let press=0
    for(let i=0;i<48*60&&h.phase==='hunt';i++){
      if(!press&&h.canStrike)press=h.elapsed+.65
      if(press&&h.elapsed>=press){h.attack();press=0}
      h.step(1/60,go)
    }
    assert.equal(h.phase,'feeding',kind+' '+seed)
    assert.equal(h.target,kind)
    assert.ok(h.rushes>=1)
  }
})

test('easy steering fits the wolf through a tight gap at low frame rates',()=>{
  const h=new Hunt(forest,315,'easy')
  h.pick('boar',true,false)
  let press=0
  for(let i=0;i<30*18&&h.phase==='hunt';i++){
    if(!press&&h.canStrike)press=h.elapsed+1
    if(press&&h.elapsed>=press){h.attack();press=0}
    for(let j=0;j<5;j++){
      h.step(1/90,go)
      assert.equal(forest.blocked(h.wolf.x,h.wolf.z,.26),false)
    }
  }
  assert.equal(h.phase,'feeding')
  assert.equal(h.target,'boar')
})

test('the first predicted contact works at different frame rates, including slow motion',()=>{
  for(const kind of preyKinds){
    const h=new Hunt(forest,8,'easy')
    h.pick(kind,true,false)
    for(let i=0;i<40*90&&!h.canStrike;i++)h.step(1/90,go)
    assert.ok(h.canStrike&&h.timeScale<.6)
    assert.ok(h.toJump<1)
    for(const fps of [30,60,90,120,180,240]){
      const clone=Object.assign(Object.create(Hunt.prototype),h,{
        wolf:structuredClone(h.wolf),animals:structuredClone(h.animals),trail:[]
      })
      clone.attack()
      while(clone.lunge&&clone.phase==='hunt')clone.step(1/fps,go)
      assert.equal(clone.phase,'feeding',kind+' '+fps)
      assert.equal(clone.contact.quarry.kind,kind)
      assert.equal(bodyHit(forest,clone.contact.wolf,clone.contact.stop),null)
    }
  }
})
