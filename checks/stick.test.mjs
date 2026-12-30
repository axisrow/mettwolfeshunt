import {test} from 'node:test'
import assert from 'node:assert/strict'
import {stickInput} from '../src/stick.ts'
import {Hunt,neutral} from '../src/hunt.ts'
import {Forest} from '../src/terrain.ts'
import {delta} from '../src/math.ts'

const forest=new Forest()
const drive=(h,input,n=45)=>{
  const k={...neutral(),...input}
  for(let i=0;i<n;i++)h.step(1/90,k)
}
test('stick ignores small offsets and limits travel even beyond the pad',()=>{
  for(const [x,y] of [[0,0],[.15,-.15],[-.17,.23]]){
    const k=stickInput(x,y,true)
    assert.ok(!k.up&&!k.down&&!k.steer)
  }
  for(const [x,y] of [[3,4],[-14,-8],[0,-60],[30,3]]){
    const k=stickInput(x,y,false)
    assert.ok(Math.abs(Math.hypot(k.x,k.y)-1)<1e-8)
    assert.ok(Math.abs(k.steer)<=1)
    assert.ok(!k.down||!k.up)
  }
})
test('stick has symmetric analog turns, with extra straight-line tolerance in Easy',()=>{
  let last=0
  for(const x of [.2,.31,.52,.78,1]){
    const a=stickInput(x,0,false).steer
    assert.ok(a>last)
    assert.equal(a,-stickInput(-x,0,false).steer)
    last=a
  }
  assert.equal(last,1)
  assert.equal(stickInput(.31,-.85,true).steer,0)
  assert.ok(stickInput(.31,-.85,false).steer>0)
  assert.ok(stickInput(-.67,-.62,true).steer<0)
})
test('a steady upward thumb follows the same pursuit as a held arrow on every level',()=>{
  for(const level of ['easy','normal','hard']){
    const keyboard=new Hunt(forest,8,level),pad=new Hunt(forest,8,level)
    drive(keyboard,{up:true},220)
    drive(pad,stickInput(.1,-1,level==='easy'),220)
    assert.deepEqual(pad.wolf,keyboard.wolf)
    drive(keyboard,{up:true,left:true})
    drive(pad,{...stickInput(.7,-.7,false),left:true})
    assert.deepEqual(pad.wolf,keyboard.wolf)
  }
})
test('thumb pressure controls turn rate and pulling back brakes or turns from rest',()=>{
  const rotate=x=>{
    const h=new Hunt(forest,8,'normal'),angle=h.wolf.yaw
    drive(h,stickInput(x,0,false))
    return delta(angle,h.wolf.yaw)
  }
  assert.ok(rotate(1)>rotate(.6)&&rotate(.6)>0&&rotate(-.6)<0)
  const h=new Hunt(forest,8,'normal')
  const brake=stickInput(.2,.8,false)
  assert.ok(brake.down&&!brake.steer)
  drive(h,stickInput(0,-1,false))
  assert.ok(h.wolf.speed>1)
  const heading=h.wolf.yaw
  drive(h,brake,145)
  assert.ok(h.wolf.speed<.05)
  assert.ok(Math.abs(delta(heading,h.wolf.yaw))<.01)
  drive(h,neutral(),3)
  drive(h,brake,145)
  assert.ok(Math.abs(delta(heading,h.wolf.yaw))>3.1)
})
