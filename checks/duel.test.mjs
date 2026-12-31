import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {duelServer} from '../tools/duel.mjs'

async function fixture(t){
  let now=0
  const server=duelServer(()=>now).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  async function send(body,status=200){
    const res=await fetch('http://127.0.0.1:'+server.address().port+'/play',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
    })
    assert.equal(res.status,status)
    if(res.ok)return res.json()
  }
  const {code,token,phase}=await send({role:'hare',create:true})
  assert.equal(phase,'waiting')
  const hare={role:'hare',code,token}
  const join={role:'wolf',code,join:true}
  return {send,hare,join,advance:ms=>{now+=ms}}
}

test('Room binds each role, ignores forged state and old controls, and requires two rematch votes',async t=>{
  const {send,hare,join,advance}=await fixture(t)
  const {token,phase}=await send(join)
  const wolf={role:'wolf',code:hare.code,token}
  assert.equal(phase,'playing')
  await send(join,409)
  await send({...hare,role:'wolf'},403)
  await send({...hare,round:1,seq:2,keys:{up:true},wolf:{z:0},winner:'hare',attack:true})
  await send({...hare,round:1,seq:1,keys:{up:false}})
  advance(400)
  const state=await send(wolf)
  assert.equal(state.wolf.z,58)
  assert.ok(state.hare.z<45)
  assert.equal(state.lunge,0)
  assert.equal(state.winner,undefined)
  assert.deepEqual(await send(hare),state)
  // Drive the real 180 s Hunt clock, keeping both players connected.
  for(let second=1;second<=180;second++){
    advance(1000)
    await send(hare)
    await send(wolf)
  }
  const result=await send(hare)
  assert.equal(result.phase,'survival')
  assert.equal(result.winner,'hare')
  assert.deepEqual(await send(wolf),result)
  const vote={round:1,seq:3,rematch:true}
  assert.equal((await send({...wolf,...vote})).phase,'survival')
  const fresh=await send({...hare,...vote})
  assert.equal(fresh.round,2)
  assert.equal(fresh.phase,'playing')
  await send({...wolf,seq:4,round:1,keys:{up:true},attack:true})
  advance(300)
  assert.deepEqual((await send(hare)).wolf,fresh.wolf)
  advance(4800)
  const end=await send(hare)
  assert.equal(end.phase,'forfeit')
  assert.equal(end.winner,'hare')
  await send(wolf,403)
})

test('Joining an abandoned lobby cannot start a phantom round',async t=>{
  const {join,advance,send}=await fixture(t)
  advance(5100)
  await send(join,404)
})
