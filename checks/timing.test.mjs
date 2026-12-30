import {test} from 'node:test'
import assert from 'node:assert/strict'
import {FrameMeter} from '../src/timing.ts'

test('the frame meter measures active browser time, omits pauses and resets with new settings',()=>{
  const meter=new FrameMeter()
  let t=1000
  meter.frame(t)
  for(let i=0;i<35;i++)meter.frame(t+=1000/60)
  assert.equal(meter.fps,undefined)
  meter.pause()
  meter.frame(t+=20000)
  for(let i=0;i<25;i++)meter.frame(t+=1000/60)
  assert.equal(Math.round(meter.fps),60)
  meter.pause()
  assert.equal(Math.round(meter.fps),60)
  meter.reset()
  meter.frame(t+=15000)
  assert.equal(meter.fps,undefined)
  meter.frame(t+=2000)
  assert.equal(meter.fps,.5)
})
test('old intervals leave the rolling sample, even after the counter wraps',()=>{
  const meter=new FrameMeter()
  let t=0
  meter.frame(t)
  for(let i=0;i<4800;i++)meter.frame(t+=1000/144)
  assert.equal(Math.round(meter.fps),144)
  for(let i=0;i<100;i++)meter.frame(t+=50)
  assert.equal(Math.round(meter.fps),20)
  meter.frame(t)
  assert.equal(Math.round(meter.fps),20)
})
test('mobile auto mode distinguishes sustained load from a single long frame or pause',()=>{
  const meter=new FrameMeter()
  let t=0
  meter.frame(t)
  meter.frame(t+=3400)
  for(let i=0;i<60;i++)meter.frame(t+=16)
  assert.ok(meter.fps<23)
  assert.equal(meter.sustainedSlowdown,false)
  meter.reset()
  for(let i=0;i<60;i++)meter.frame(t+=60)
  assert.equal(meter.sustainedSlowdown,false)
  meter.pause()
  meter.frame(t+=8000)
  assert.equal(meter.sustainedSlowdown,false)
  for(let i=0;i<30;i++)meter.frame(t+=60)
  assert.equal(meter.sustainedSlowdown,true)
  for(let i=0;i<230;i++)meter.frame(t+=20)
  assert.equal(meter.sustainedSlowdown,false)
})
