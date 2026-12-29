import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {maps} from '../src/assets.ts'
import {Creature} from '../src/animal.ts'
import {Hunt,stepPhase,strideLength,strideTime} from '../src/hunt.ts'
import {Forest,ground} from '../src/terrain.ts'
import {parent} from '../src/motion.ts'
import {sampleAction,wolfActions,hareActions} from '../art/clips.ts'

const inputs=['gaits.motion','wolf.skin','hare.skin','wolf-low.skin','hare-low.skin']
globalThis.window={data:Object.fromEntries(inputs.map(k=>[k,readFileSync('assets/'+k).toString('base64')]))}
maps.hare=new T.Texture()
maps.pelt=new T.Texture()
const forest=new Forest()
const wolf=new Creature(false)
const hare=new Creature(true)
const paws=[15,20,24,28]
const names=['trot','gallop','bound','lunge','sit','feed','stand','transition','brake']

test('elbows, stifles and hocks keep their bending direction in all nine actions',()=>{
  const h=new Hunt(forest,5)
  const segment=(a,b)=>Math.atan2(a.z-b.z,a.y-b.y)
  const flex=(a,b,c)=>{
    const diff=segment(b,c)-segment(a,b)
    return Math.atan2(Math.sin(diff),Math.cos(diff))*180/Math.PI
  }
  for(const actor of [wolf,hare]){
    const clips=actor.hare?hareActions:wolfActions
    for(const [id,spec] of clips.entries()){
      for(let f=0;f<=320;f++){
        sampleAction(h,actor,f/320,id)
        const p=actor.bones.map(b=>b.position)
        const label=spec.name+' '+f
        for(const i of [11,16]){
          const shoulder=flex(p[i],p[i+1],p[i+2])
          const elbow=flex(p[i+1],p[i+2],p[i+3])
          const carpus=flex(p[i+2],p[i+3],p[i+4])
          assert.ok(shoulder<0&&shoulder> -125,label+' shoulder '+shoulder)
          assert.ok(elbow>0&&elbow<120,label+' elbow '+elbow)
          assert.ok(carpus> -70&&carpus<14,label+' wrist '+carpus)
        }
        for(const i of [21,25]){
          const stifle=flex(p[i],p[i+1],p[i+2])
          const hock=flex(p[i+1],p[i+2],p[i+3])
          assert.ok(stifle<0&&stifle>(actor.hare?-140:-115),label+' stifle '+stifle)
          assert.ok(hock>0&&hock<(actor.hare?145:116),label+' hock '+hock)
        }
      }
    }
  }
})

test('both levels of detail share the same 29 joints and skin weights are normalized',()=>{
  for(const a of [wolf,hare]){
    assert.equal(a.bones.length,29)
    assert.equal(parent.length,29)
    for(const mesh of [a.detailed,a.basic,a.fur.geometry]){
      const {skinIndex:index,skinWeight:weights}=mesh.attributes
      const count=Math.min(mesh.drawRange.count,weights.count)
      for(let j=0;j<count;j++){
        let sum=0
        for(let k=0;k<4;k++){
          assert.ok(index.getComponent(j,k)<parent.length)
          sum+=weights.getComponent(j,k)
        }
        assert.ok(Math.abs(sum-1)<.01,'sum='+sum)
      }
    }
  }
})

test('fixed length chains survive uneven snow, turns, acceleration and landing',()=>{
  for(const name of names){
    const h=new Hunt(forest,5)
    const actor=name==='bound'||name==='sit'?hare:wolf
    const a=actor===hare?h.hare:h.wolf
    a.speed=name==='trot'?4.25:['sit','stand','feed'].includes(name)?0:9
    h.gallop=a.speed>6?1:0
    const restLength=actor.rest.map((p,j)=>j?p.distanceTo(actor.rest[parent[j]]):0)
    let above=0,loaded=0,error=0,worst=0
    const points=parent.map(()=>new T.Vector3())
    for(let i=0;i<2000;i++){
      a.cycle=i/64;a.x=Math.sin(i*.05)*9;a.z=-i/15+58;a.yaw=i*.005;a.turn=Math.sin(i*.04)*2.1
      h.phase=name==='feed'?'feeding':'hunt'
      h.finishTime=h.phase==='feeding'?.5+(i%256)/64:0
      h.lunge=name==='lunge'?strideTime*(1-(i%256)/256):0
      if(name==='transition')h.gallop=(i%57)/57
      if(name==='brake'){h.gallop=0;a.speed=(i%57)/30}
      actor.animate(h,i/64)
      const b=actor.bones
      for(let j=0;j<b.length;j++){
        points[j].setFromMatrixPosition(b[j].matrixWorld)
        if(j)assert.ok(Math.abs(points[j].distanceTo(points[parent[j]])-restLength[j])<1e-6,name+' joint '+j)
        assert.ok(Math.abs(b[j].quaternion.lengthSq()-1)<1e-6)
      }
      const touch=paws.map(k=>actor.clearance(k,false))
      assert.ok(Math.min(...touch)>-1e-5,name+' contact below snow')
      if(Math.min(...touch)>.0125)above++
      if(['lunge','transition','brake'].includes(name))continue
      for(let j=0;j<4;j++){
        const phase=stepPhase(a.cycle,j,actor===hare,h.gallop)
        const contact=!a.speed||phase<(actor===hare?(j>1?.167:.105):(h.gallop?.15:.31))
        if(contact){
          error+=Math.abs(touch[j])
          loaded++
          worst=Math.max(worst,Math.abs(touch[j]))
        }
      }
    }
    if(loaded>0){
      assert.ok(error/loaded<.003,name+' average deviation '+error/loaded)
      assert.ok(worst<.075,name+' maximum deviation '+worst)
    }
    if(['gallop','lunge','bound'].includes(name))assert.ok(above>250,name+' has a suspension phase')
  }
})

test('limbs pass clear of one another and supporting paws travel with the ground',()=>{
  for(const name of ['trot','gallop','bound']){
    const h=new Hunt(forest,9)
    const actor=name==='bound'?hare:wolf
    const a=actor===hare?h.hare:h.wolf
    h.gallop=name==='trot'?0:1
    a.speed=h.gallop?10:4.25
    a.yaw=0;a.turn=0;a.x=a.z=0
    const stride=strideLength(actor===hare,h.gallop)
    const n=512
    let minPass=Infinity,slip=0
    for(let i=0;i<n;i++){
      a.cycle=i/n
      actor.animate(h,1+i/n,true)
      const b=actor.bones
      for(const side of [0,1]){
        for(const fore of [14+side*5,15+side*5])for(const rear of [23+side*4,24+side*4]){
          minPass=Math.min(minPass,b[fore].position.distanceTo(b[rear].position))
        }
      }
      for(let j=0;j<4;j++){
        const phase=stepPhase(a.cycle,j,actor===hare,h.gallop)
        if(phase>.009&&phase<(actor===hare?(j>1?.155:.092):h.gallop?.14:.305)){
          const forward=-b[paws[j]].position.z
          const atTouch=actor===hare?[.242,.251,.076,.071][j]:h.gallop?[.698,.742,-.002,.035][j]:[.67,.67,-.057,-.057][j]
          slip=Math.max(slip,Math.abs(forward+phase*stride-atTouch))
        }
      }
    }
    assert.ok(minPass>(actor===hare?.055:.10),name+' same-side gap '+minPass)
    assert.ok(slip<.022,name+' supporting paw deviation '+slip)
  }
})
test('rest, feeding and capture poses are grounded and continuous at impact',()=>{
  const h=new Hunt(forest,2)
  Object.assign(h.hare,{x:h.wolf.x,z:h.wolf.z-2.1})
  h.attack()
  for(let i=0;i<32&&h.phase==='hunt';i++)h.step(1/90,{up:false,down:false,left:false,right:false,sprint:false})
  assert.ok(h.contact)
  for(const actor of [wolf,hare]){
    h.finishTime=0
    actor.animate(h,1.3)
    const initial=actor.bones.map(b=>new T.Vector3().setFromMatrixPosition(b.matrixWorld))
    h.finishTime=.001
    actor.animate(h,1.301)
    const shifts=actor.bones.map((b,i)=>initial[i].distanceTo(new T.Vector3().setFromMatrixPosition(b.matrixWorld)))
    assert.ok(Math.max(...shifts)<.01)
  }
  h.finishTime=2.2
  wolf.animate(h,3.5)
  const foot=wolf.mouth
  const height=foot.y-ground(foot.x,foot.z)
  assert.ok(height>.01&&height<.21)
})
