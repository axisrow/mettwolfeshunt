import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {FollowCamera} from '../src/camera.ts'
import {Hunt,neutral} from '../src/hunt.ts'
import {Forest,ground} from '../src/terrain.ts'
import {fauna,preyKinds} from '../src/fauna.ts'
import {offset,dist,delta} from '../src/math.ts'

const forest=new Forest(),dt=1/30-1e-9,go={...neutral(),up:true}
// Tight turns, overhanging spruce, the bank and the former sightline
// overlaps. The short run always includes these regressions.
const examples=[1,2,3,4,5,9,17,24,37,59,68,70,75,227,242,285,302,317,
  322,330,333,343,362,380,443,475,532,617]
const frames=Number(process.env.CAMERA_ROUTES??examples.length)
function project(c,p,height){
  return new Vector3(p.x,ground(p.x,p.z)+height,p.z).project(c.camera)
}
function advance(c,h,keys,elapsed=dt){
  const n=Math.ceil(elapsed*90*Math.max(1,h.timeScale))
  for(let i=0;i<n;i++)h.step(elapsed/n,keys)
  c.moveCamera(h,elapsed)
}
test('in the recorded approach the body of the hare clears the muzzle from the prompt to the leap',()=>{
  const h=new Hunt(forest,9,'easy')
  h.pick('hare',true,false)
  const c=new FollowCamera()
  c.camera.aspect=16/9
  c.moveCamera(h,0)
  for(let i=0;i<560;i++){
    if(i===397)h.attack()
    advance(c,h,{...neutral(),up:i>=49&&i<416,left:i>=7&&i<17,right:i>=23&&i<34})
    if(i===382)assert.ok(h.canStrike)
    if(i===406)assert.ok(h.lunge)
    if(i===517)assert.ok(Math.abs(delta(h.wolf.yaw,c.angle))>1.16,'side view after landing')
    if(i<378||i>408)continue
    const a=h.quarry,w=h.wolf
    const body=project(c,a,.15+a.lift),nose=project(c,offset(w,w.yaw,.705),.68+w.lift)
    assert.ok(Math.abs(body.x-nose.x)>.099,'muzzle at '+i)
    assert.ok(Math.abs(body.x)<.54&&Math.abs(body.y)<.45,'body at '+i)
    assert.ok(c.marker(h).y>body.y+.049,'marker at '+i)
  }
  assert.ok(h.contact)
  c.resetCamera()
  const fresh=new FollowCamera(),h2=new Hunt(forest,9,'easy')
  fresh.camera.aspect=c.camera.aspect
  fresh.moveCamera(h2,0)
  c.moveCamera(h2,0)
  assert.deepEqual(fresh.camera.matrixWorld.elements,c.camera.matrixWorld.elements)
  assert.equal(fresh.camera.fov,c.camera.fov)
})

test('camera clears solid obstacles, keeps all four prey species on screen and settles after the landing',t=>{
  let steps=0,aimed=0,sighted=0,close=0,overlap=0,seen=0,largestStep=0
  for(let route=0;route<frames;route++){
    // Include the close trunks that shorten the arm to under a metre.
    const seed=frames<=examples.length?examples[route]:route+1
    const kind=preyKinds[(seed-1)%preyKinds.length]
    const h=new Hunt(forest,seed,'easy')
    h.pick(kind,true,false)
    const c=new FollowCamera()
    c.camera.aspect=16/9
    c.moveCamera(h,0)
    for(let i=0;i<30*90&&h.finishTime<3.33;i++){
      if(h.canStrike&&!h.lunge)h.attack()
      const prev=c.angle,lastRadius=c.distance
      advance(c,h,go)
      const w=h.wolf,a=h.quarry,eye=c.camera.position
      const label=kind+' '+seed+' frame '+i
      assert.ok(Math.abs(delta(prev,c.angle))<.22,label+' angular step')
      if(h.gap<7){
        const change=Math.abs(c.distance-lastRadius)
        largestStep=Math.max(largestStep,change)
        assert.ok(change<.48,label+' abrupt zoom')
      }
      assert.ok(eye.y>ground(eye.x,eye.z)+.46,label+' below ground')
      forest.near(eye.x,eye.z,b=>{
        if(b.kind==='tree'||b.h>eye.y-ground(eye.x,eye.z)-.04)
          assert.ok(dist(eye,b)>b.r+.052,label+' inside '+b.kind)
      })
      steps++
      if(h.phase==='hunt'&&(h.canStrike||h.lunge)){
        const nose=project(c,offset(w,w.yaw,.705),.68+w.lift)
        const body=project(c,a,fauna[kind].body*.56+a.lift)
        aimed++
        assert.ok(Math.abs(body.y)<.8,label+' framing')
        assert.ok(c.marker(h).y<.93,label+' pin')
        if(Math.abs(body.x)<.94&&Math.abs(body.y)<.8&&body.z<1)sighted++
        if(h.gap>=2&&h.gap<=4.2){
          close++
          if(Math.abs(body.x-nose.x)<.059&&Math.abs(body.y-nose.y)<.14){
            overlap++
            assert.ok(!examples.includes(seed),label+' target behind the muzzle')
          }
        }
      }
      if(h.finishTime>=3.33){
        const body=project(c,a,fauna[kind].fall)
        if(Math.abs(body.x)<.84&&Math.abs(body.y)<.84&&body.z<1)seen++
      }
    }
    assert.equal(h.phase,'feeding',kind+' '+seed)
  }
  t.diagnostic(JSON.stringify({routes:frames,steps,aimed,sighted,close,overlap,seen,largestStep}))
  assert.equal(seen,frames)
  assert.ok(sighted/aimed>.999)
  assert.ok(overlap/close<.001)
})
test('the approach and braking step beside a trunk are smooth at different refresh rates',()=>{
  for(const hz of [24,60,120]){
    const h=new Hunt(forest,17,'easy'),c=new FollowCamera()
    h.pick('hare',true,false)
    c.setViewport(1920,1080)
    c.moveCamera(h,0)
    const step=1/hz-1e-9
    for(let i=0;i<hz*60&&h.finishTime<.55;i++){
      if(h.canStrike&&!h.lunge)h.attack()
      const start=c.distance
      advance(c,h,go,step)
      if(h.gap<7)assert.ok(Math.abs(c.distance-start)<11*step,hz+' Hz, frame '+i)
    }
    assert.ok(h.finishTime>=.55)
  }
})
test('manual orbit can put a trunk behind the back, even closer than one metre',()=>{
  const h=new Hunt(forest,12)
  const tree=forest.trees[0]
  Object.assign(h.wolf,{x:tree.x,z:tree.z+tree.r+.3,yaw:0})
  const c=new FollowCamera()
  c.camera.aspect=16/9
  c.orbit=Math.PI-.32
  c.retain=1
  for(let i=0;i<30;i++){
    c.moveCamera(h,dt)
    assert.ok(dist(c.camera.position,tree)>tree.r+.12)
  }
})

test('a paused resize leaves space for the guidance bar without losing a manual orbit',()=>{
  const c=new FollowCamera()
  const h=new Hunt(forest,9,'easy')
  c.setViewport(1920,1080)
  c.orbit=.1
  c.moveCamera(h,0)
  const original=c.camera.position.clone(),wide=c.camera.fov
  c.setViewport(422,706)
  c.moveCamera(h,0)
  assert.ok(c.camera.fov>wide+3)
  assert.ok(c.camera.position.distanceTo(original)>.49)
  const narrow=c.camera.matrixWorld.clone()
  c.moveCamera(h,dt)
  assert.deepEqual(c.camera.matrixWorld.elements,narrow.elements)
  c.setViewport(1920,1080)
  c.moveCamera(h,0)
  assert.equal(c.orbit,.1)
  assert.ok(c.camera.position.distanceTo(original)<1e-8)
  assert.equal(c.camera.fov,wide)
})
