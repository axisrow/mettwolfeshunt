import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import '../tools/actors.mjs'
import {species,preyKinds,strides,fauna} from '../src/fauna.ts'
import {Creature} from '../src/animal.ts'
import {orbitFrame} from '../src/faces.ts'
import {FollowCamera} from '../src/camera.ts'
import {PlantedMarks,SnowDepth} from '../src/prints.ts'
import {Hunt,neutral,strideTime} from '../src/hunt.ts'
import {Forest,ground} from '../src/terrain.ts'
import {offset,dist} from '../src/math.ts'
import {parent} from '../src/motion.ts'
import {sampleAction,actionsFor} from '../art/clips.ts'

const forest=new Forest()
const actors=Object.fromEntries(species.map(k=>[k,new Creature(k)]))
// Poses of every species, the opossum included, need it in the hunt's roster.
const all=[...preyKinds,'opossum']
// A hunt as the game builds it for that species: the opossum only ever alone.
const den=(kind,seed,level='normal')=>new Hunt(forest,seed,level,kind==='opossum'?['opossum']:undefined)
const {wolf,hare}=actors
const paws=[15,20,24,28]
const names=[...Object.keys(strides),'lunge','sit','feed','stand','transition','brake']
const actorFor=name=>name==='bound'||name==='sit'?hare:actors[name]||wolf
const stepSinceTouch=(phase,spec,i)=>(phase+3-spec.strike[i])%1

test('idle stance is staggered, with all four paws planted while the wolf breathes',()=>{
  const h=new Hunt(forest,9,'easy')
  const foot=new T.Vector3()
  for(const z of [58,53.8,49.6]){
    h.wolf.z=z
    wolf.animate(h,0)
    const b=wolf.bones
    const rest=paws.map(k=>new T.Vector3().setFromMatrixPosition(b[k].matrixWorld))
    assert.ok(b[20].position.z-b[15].position.z>.09)
    assert.ok(b[24].position.z-b[28].position.z>.09)
    for(let i=0;i<120;i++){
      wolf.animate(h,i/30)
      for(const [j,k] of paws.entries()){
        foot.setFromMatrixPosition(b[k].matrixWorld)
        assert.ok(foot.distanceTo(rest[j])<.003)
        assert.ok(Math.abs(wolf.clearance(k,false))<.002)
      }
    }
  }
})

test('opening stance and braking on the bank compress the snow at the actual paw locations',()=>{
  const marks=new PlantedMarks(),field=new SnowDepth()
  const h=new Hunt(forest,9,'easy')
  h.pick('hare',true,false)
  wolf.animate(h,0)
  const initial=h.trail.length
  const seen=marks.update(h,wolf)
  assert.equal(seen.length,initial+4)
  assert.equal(marks.update(h,wolf),seen,'no repeat marks on a stationary frame')
  assert.equal(h.trail.length,initial,'cosmetic footprints must not trigger simulation events')
  field.update(seen,h.wolf)
  for(const p of seen.slice(-4))assert.ok(field.sample(p.x,p.z)<-.015)
  const track=[]
  const point=new T.Vector3()
  for(let i=0;i<465;i++){
    if(i===397)h.attack()
    h.step(1/30-1e-9,{...neutral(),up:i>=49&&i<416,left:i>=7&&i<17,right:i>=23&&i<34})
    wolf.animate(h,h.simTime)
    const trail=marks.update(h,wolf)
    if(h.finishTime>.6){
      for(const [j,id] of paws.entries()){
        point.setFromMatrixPosition(wolf.bones[id].matrixWorld)
        const p=trail.findLast(p=>p.kind==='wolf'&&p.foot===j)
        assert.ok(p&&dist(point,p)<.039,'print displaced on bank at foot '+j)
      }
      track.push(trail.length-h.trail.length)
    }
  }
  assert.ok(track.length>12)
  assert.ok(track.every(n=>n===track[0]))
  marks.reset()
  const reset=marks.update(h,wolf)
  assert.equal(reset.length,h.trail.length+4)
})

test('braking steps keep the elbow and hock on their own side of the leg and toes above the surface',t=>{
  const seeds=[0,1,2,3,4,9,12,19,22,23,26,32,37,78,108]
  const segment=(a,b)=>Math.atan2(a.z-b.z,a.y-b.y)
  const flex=(a,b,c)=>{
    const d=segment(b,c)-segment(a,b)
    return Math.atan2(Math.sin(d),Math.cos(d))*180/Math.PI
  }
  let worst=0,stopped=0,recorded=0
  for(const route of seeds){
    const h=new Hunt(forest,route||9,'easy')
    h.pick(route?preyKinds[(route-1)%4]:'hare',true,false)
    for(let i=0;i<2400&&h.phase==='hunt';i++){
      if(route?h.canStrike:i===397)h.attack()
      h.step(1/30-1e-9,route?{...neutral(),up:true}:
        {...neutral(),up:i>=49&&i<416,left:i>=7&&i<17,right:i>=23&&i<34})
    }
    assert.ok(h.contact)
    const anchors=[]
    for(let t=0;t<66;t++){
      wolf.animate(h,h.simTime)
      const b=wolf.bones.map(b=>b.position)
      for(const i of [11,16,21,25]){
        const first=flex(b[i],b[i+1],b[i+2])
        const second=flex(b[i+1],b[i+2],b[i+3])
        assert.ok(first> -125&&first<0)
        assert.ok(second>0&&second<120)
        if(i<21){
          const wrist=flex(b[i+2],b[i+3],b[i+4])
          assert.ok(wrist> -70&&wrist<14)
        }
      }
      for(const id of paws){
        const clearance=wolf.clearance(id,false)
        assert.ok(clearance>=-1e-6)
        const v=new T.Vector3().setFromMatrixPosition(wolf.bones[id].matrixWorld)
        if(clearance>.009){anchors[id]=null;continue}
        anchors[id]??=v
        const slip=dist(v,anchors[id])
        worst=Math.max(worst,slip)
        if(!route)recorded=Math.max(recorded,slip)
        if(h.finishTime>.33)stopped=Math.max(stopped,slip)
      }
      h.step(1/120,neutral())
    }
  }
  t.diagnostic(JSON.stringify({routes:seeds.length,worst,stopped,recorded}))
  assert.ok(worst<.08&&stopped<.025&&recorded<.02)
})

test('elbows, stifles and hocks keep their bending direction in all 19 actions',()=>{
  const h=new Hunt(forest,5,'normal',all)
  const segment=(a,b)=>Math.atan2(a.z-b.z,a.y-b.y)
  const flex=(a,b,c)=>{
    const diff=segment(b,c)-segment(a,b)
    return Math.atan2(Math.sin(diff),Math.cos(diff))*180/Math.PI
  }
  for(const actor of Object.values(actors)){
    // The opossum folds a flat palm or sole where the others bend a pastern.
    const flat=actor.kind==='opossum'
    const clips=actionsFor(actor.kind)
    for(const [id,spec] of clips.entries()){
      for(let f=0;f<=320;f++){
        sampleAction(h,actor,f/320,id)
        const p=actor.bones.map(b=>b.position)
        const label=actor.kind+' '+spec.name+' '+f
        for(const i of [11,16]){
          const shoulder=flex(p[i],p[i+1],p[i+2])
          const elbow=flex(p[i+1],p[i+2],p[i+3])
          const carpus=flex(p[i+2],p[i+3],p[i+4])
          assert.ok(shoulder<0&&shoulder> -125,label+' shoulder '+shoulder)
          assert.ok(elbow>0&&elbow<120,label+' elbow '+elbow)
          assert.ok(carpus>(flat?-10:-70)&&carpus<(flat?120:14),label+' wrist '+carpus)
        }
        for(const i of [21,25]){
          const stifle=flex(p[i],p[i+1],p[i+2])
          const hock=flex(p[i+1],p[i+2],p[i+3])
          assert.ok(stifle<0&&stifle>(actor.hare?-140:-115),label+' stifle '+stifle)
          assert.ok(hock>0&&hock<(actor.hare?145:flat?185:116),label+' hock '+hock)
        }
      }
    }
  }
})

test('both levels of detail share the same 29 joints and skin weights are normalized',()=>{
  for(const a of Object.values(actors)){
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

test('face markings surround the eye sockets on both meshes and move with the skull',()=>{
  for(const a of Object.values(actors)){
    const {basis,v}=orbitFrame(a.kind)
    // The opossum carries its markings on the coat and has no face chart at all.
    const chart=a.kind!=='opossum'
    for(const geo of [a.detailed,a.basic]){
      const {faceUV,position,skinWeight,skinIndex}=geo.attributes
      assert.equal(faceUV.count,position.count)
      const sides=new Set()
      for(let i=0;i<position.count;i++){
        const x=position.getX(i)
        const distance=Math.hypot(Math.abs(x)-v.x,position.getY(i)-v.y,position.getZ(i)-v.z)
        if(distance>basis.z*1.6)continue
        assert.ok(chart?faceUV.getZ(i)>.7:faceUV.getZ(i)===0&&faceUV.getW(i)===0,a.kind+' uncovered socket')
        assert.equal(skinIndex.getX(i),4,a.kind+' attached to neck or ear')
        assert.ok(skinWeight.getX(i)>.99,a.kind+' eyelid drifts under flexion')
        sides.add(Math.sign(x))
      }
      assert.equal(sides.size,2,a.kind+' missing landmarks')
    }
  }
})

test('corneas face outwards, have no folded triangles and keep their shape through a blink',()=>{
  const h=new Hunt(forest,5,'normal',all)
  for(const a of Object.values(actors)){
    const {basis,v}=orbitFrame(a.kind)
    assert.equal(a.eyes.length,2)
    const lenses=a.eyes.map((lens,i)=>{
      const {geometry:g}=lens
      const side=i*2-1
      const expected=new T.Vector3(v.x*side,v.y,v.z)
      assert.equal(lens.parent,a.bones[4])
      assert.ok(lens.position.clone().add(a.rest[4]).distanceTo(expected)<1e-6)
      const front=new T.Vector3(side*basis.y,0,-basis.x)
      for(let j=0;j<g.index.count;j+=3){
        const [p,q,r]=[0,1,2].map(n=>new T.Vector3().fromBufferAttribute(g.attributes.position,g.index.getX(j+n)))
        const normal=q.sub(p).cross(r.sub(p))
        assert.ok(normal.dot(front)>1e-6,a.kind+' inverted or collapsed cornea')
      }
      return lens.scale.clone()
    })
    let min=1,max=0
    for(let i=0;i<250;i++){
      a.animate(h,i/50,true)
      min=Math.min(min,a.lids.value)
      max=Math.max(max,a.lids.value)
      a.eyes.forEach((eye,n)=>assert.ok(lenses[n].equals(eye.scale)))
    }
    assert.equal(max,1)
    assert.equal(min,0)
    a.setLow(true)
    assert.ok(a.eyes.every(eye=>!eye.visible))
    a.setLow(false)
    assert.ok(a.eyes.every(eye=>eye.visible))
  }
})

test('all six close-ups start with open eyes at frame 16',()=>{
  const h=new Hunt(forest,5,'normal',all)
  for(const a of Object.values(actors)){
    const rest=actionsFor(a.kind).findIndex(action=>action.name==='Покой')
    sampleAction(h,a,16/64,rest)
    assert.equal(a.lids.value,0,a.kind)
  }
})

test('fixed length chains survive uneven snow, turns, acceleration and landing',()=>{
  for(const name of names){
    const h=new Hunt(forest,5,'normal',all)
    const actor=actorFor(name)
    const a=actor===wolf?h.wolf:h.animals[actor.kind]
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
        const contact=!a.speed||stepSinceTouch(a.cycle,strides[name],j)<strides[name].stance[j]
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
    if(['gallop','lunge','bound','roe','fox'].includes(name))assert.ok(above>250,name+' has a suspension phase')
  }
})

test('limbs pass clear of one another and supporting paws travel with the ground',()=>{
  for(const name of Object.keys(strides)){
    const h=new Hunt(forest,9,'normal',all)
    const actor=actorFor(name)
    const a=actor===wolf?h.wolf:h.animals[actor.kind]
    h.gallop=name==='trot'?0:1
    a.speed=h.gallop?10:4.25
    a.yaw=0;a.turn=0;a.x=a.z=0
    const {stride,touch,stance}=strides[name]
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
        const phase=stepSinceTouch(a.cycle,strides[name],j)
        if(phase>.009&&phase<stance[j]-.009){
          const forward=-b[paws[j]].position.z
          const atTouch=touch[j]
          slip=Math.max(slip,Math.abs(forward+phase*stride-atTouch))
        }
      }
    }
    assert.ok(minPass>({trot:.10,gallop:.10,bound:.055,roe:.066,boar:.075,fox:.05,opossum:.03})[name],name+' same-side gap '+minPass)
    assert.ok(slip<.004,name+' supporting paw deviation '+slip)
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

test('straight gaits keep their left/right timing and do not snap the paws across the body',()=>{
  const h=new Hunt(forest,5,'normal',all)
  for(const name of Object.keys(strides)){
    const actor=actorFor(name),n=256
    const id=name==='trot'?1:0
    const period=actionsFor(actor.kind)[id].seconds
    const poses=[]
    for(let i=0;i<=n;i++){
      sampleAction(h,actor,i/n,id)
      poses.push(actor.bones.map(b=>new T.Vector3().setFromMatrixPosition(b.matrixWorld)))
    }
    for(let i=0;i<29;i++){
      assert.ok(poses[0][i].distanceTo(poses[n][i])<1e-6,name+' loop seam at '+i)
    }
    for(const k of paws){
      const x=poses.map(p=>p[k].x)
      const extent=Math.max(...x)-Math.min(...x)
      const lateralSpeed=Math.max(...x.slice(1).map((u,i)=>Math.abs(u-x[i])*n/period))
      assert.ok(lateralSpeed<.65,name+' lateral velocity '+lateralSpeed)
      assert.ok(extent<(name==='bound'?.017:.033),name+' lateral motion '+extent)
    }
    if(name!=='trot'&&name!=='bound')continue
    for(let i=0;i<n;i++){
      for(const [a,b] of name==='trot'?[[15,20],[24,28]]:[[24,28]]){
        const frame=name==='bound'?i:(i+n/2)%n
        const mirror=poses[frame][b].clone()
        mirror.x*=-1
        assert.ok(poses[i][a].distanceTo(mirror)<.00015,name+' symmetry broken at '+i)
      }
    }
  }
})

test('shifting into and out of a sprint never repeats a footfall or reverses its phase',()=>{
  for(let offset=0;offset<16;offset++){
    const h=new Hunt(forest,5)
    const last=[-1,-1,-1,-1]
    const kick=.9+offset/36
    h.landed=p=>{
      if(p.kind!=='wolf')return
      assert.ok(h.elapsed-last[p.foot]>.14,'duplicate footfall '+p.foot+' at '+h.elapsed)
      last[p.foot]=h.elapsed
    }
    for(let i=0;i<420;i++){
      const before=h.wolf.legs?.slice()
      h.step(1/120,{...neutral(),up:true,sprint:h.elapsed>kick&&h.elapsed<kick+1.25})
      wolf.animate(h,h.simTime,true)
      for(let j=0;j<4;j++){
        const phase=h.wolf.legs[j]
        assert.ok(phase>=0&&phase<=2)
        if(before)assert.ok((phase-before[j]+2)%2<.39)
        if(h.wolf.speed<4)continue
        const ht=wolf.clearance(paws[j],true)
        if(phase<=1)assert.ok(ht<.008,'paw '+j+' not planted '+ht)
        if(phase>1.24&&phase<1.78)assert.ok(ht>.006,'paw '+j+' dragging '+ht)
      }
    }
    assert.ok(last.every(t=>t>2.65))
  }
})

test('the muzzle reaches the captured body and each resting mesh touches the snow',()=>{
  const point=new T.Vector3()
  for(const kind of all){
    const actor=actors[kind]
    const h=den(kind,10)
    h.pick(kind)
    Object.assign(h.quarry,{x:h.wolf.x,z:h.wolf.z-1.6,yaw:0})
    h.attack()
    for(let i=0;i<120;i++)h.step(1/90,neutral())
    assert.equal(h.phase,'feeding')
    const a=actor.mesh
    for(let j=0;j<4;j++){
      h.finishTime=1.2+j*.87
      wolf.animate(h,h.finishTime,true)
      actor.animate(h,h.finishTime,true)
      a.skeleton.update()
      let near=Infinity,min=Infinity
      for(let v=0;v<a.geometry.attributes.position.count;v++){
        a.getVertexPosition(v,point).applyMatrix4(a.matrixWorld)
        near=Math.min(near,point.distanceTo(wolf.mouth))
        min=Math.min(min,point.y)
      }
      assert.ok(near<.06,kind+' muzzle gap '+near)
      assert.ok(min>=-.013&&min<=.004,kind+' ground gap '+min)
      assert.ok(Math.abs(h.gap-(fauna[kind].bite-.01))<1e-6)
    }
  }
})

test('each fallen animal settles its lower hooves or paws into the slope without stretching the limbs',()=>{
  const v=new T.Vector3(),go={...neutral(),up:true}
  for(const kind of all){
    const h=den(kind,9,'easy'),actor=actors[kind],mesh=actor.mesh
    h.pick(kind,true,false)
    let active=0
    for(let i=0;i<1100&&h.finishTime<.68;i++){
      if(h.canStrike&&++active===24)h.attack()
      h.step(1/30-1e-9,i>=49?go:{...neutral(),left:i>=7&&i<17,right:i>=23&&i<34})
    }
    assert.ok(h.contact&&h.target===kind)
    for(const flat of [true,false]){
      actor.animate(h,h.simTime,flat)
      wolf.animate(h,h.simTime,flat)
      // Sample the forward surface of both braced forelegs in their
      // own vertical plane. The torso may be hidden in projection, but
      // a hip or a shank must not pass through the wolf's planted leg.
      const front=new Float32Array(110*200).fill(Infinity)
      const pixel=p=>Math.floor(200*p.x)+55+(Math.floor(200*p.y)+41)*110
      const local=wolf.group.matrixWorld.clone().invert()
      const skin=wolf.mesh.geometry.attributes.skinIndex
      for(let i=0;i<skin.count;i++){
        if(skin.getX(i)<11||skin.getX(i)>20)continue
        wolf.mesh.getVertexPosition(i,v).applyMatrix4(wolf.mesh.matrixWorld).applyMatrix4(local)
        if(v.y>.56)continue
        const key=pixel(v)
        for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
          const j=key+dx+110*dy
          front[j]=Math.min(front[j],v.z)
        }
      }
      let separation=Infinity
      const gap=Array(29).fill(Infinity)
      const {skinIndex:index}=mesh.geometry.attributes
      for(let i=0;i<index.count;i++){
        const k=index.getX(i)
        mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld)
        if(paws.includes(k))gap[k]=Math.min(gap[k],v.y-(flat?0:ground(v.x,v.z)))
        v.applyMatrix4(local)
        if(Math.abs(v.x)<.23&&v.y<.54&&v.y>-.18)
          separation=Math.min(separation,front[pixel(v)]-v.z)
      }
      assert.ok(separation>.015,kind+' foreleg clearance '+separation)
      for(const k of [20,28])assert.ok(Math.abs(gap[k])<.013,kind+' lower '+k+' '+gap[k])
      for(const k of [15,24])assert.ok(gap[k]>.005&&gap[k]<.065,kind+' upper '+k+' '+gap[k])
      for(const k of [11,16,21,25])for(let i=k;i<(k<20?k+4:k+3);i++){
        const len=actor.bones[i+1].position.distanceTo(actor.bones[i].position)
        assert.ok(Math.abs(len-actor.rest[i+1].distanceTo(actor.rest[i]))<1e-6,kind+' bone '+i)
      }
    }
  }
})

test('the Easy prompt leaves room for the four paws in the recorded approach on narrow and wide screens',()=>{
  // Bottom edge of the guidance panel plus its measured height. Include
  // both the single and double row HUDs and the full HD reference.
  const screens=[[320,568,125,104],[422,706,125,104],[568,320,61,97],[667,375,66,108],
    [800,600,78,104],[1024,768,99,121],[1366,768,100,123],[1920,1080,140,172],[2560,1080,144,181]]
  const h=new Hunt(forest,9,'easy')
  h.pick('hare',true,false)
  const views=screens.map(([width,height])=>{
    const c=new FollowCamera()
    c.setViewport(width,height)
    c.moveCamera(h,0)
    return c
  })
  const dt=1/30-1e-9,foot=new T.Vector3(),projected=new T.Vector3()
  for(let i=0;i<396;i++){
    h.step(dt,{...neutral(),up:i>=49,left:i>=7&&i<17,right:i>=23&&i<34})
    wolf.animate(h,h.simTime)
    for(const c of views)c.moveCamera(h,dt)
    for(const k of paws){
      foot.setFromMatrixPosition(wolf.bones[k].matrixWorld)
      foot.y-=wolf.rest[k].y
      for(const [j,c] of views.entries()){
        const [width,height,below,half]=screens[j]
        const pos=projected.copy(foot).project(c.camera)
        if(Math.abs(pos.x*width*.5)>half)continue
        assert.ok((pos.y+1)*height*.5>below+4,width+'×'+height+' paw '+k+' at '+i)
      }
    }
  }
})

test('prey push off and slow to rest continuously after breaking away',()=>{
  const dt=1/120
  for(const kind of all){
    for(const phase of [.05,.3,.55,.8]){
      const h=den(kind,8)
      h.pick(kind,true,false)
      const actor=actors[kind],a=h.quarry
      Object.assign(a,{...offset(h.wolf,0,4.2),yaw:0,alert:1})
      const pose=()=>{
        actor.animate(h,h.simTime,true)
        return [0,2,...paws].map(k=>new T.Vector3().setFromMatrixPosition(actor.bones[k].matrixWorld))
      }
      let prev=pose()
      h.step(dt,neutral())
      assert.ok(a.running)
      let p=pose()
      assert.ok(p.every((v,j)=>v.distanceTo(prev[j])<.025),kind+' first movement')
      // Start deceleration at several points of the cycle, including flight.
      // The alert stance must not instantly replace an extended stride.
      Object.assign(a,{speed:4,escape:4,cycle:phase,turn:0})
      h.wolf.z+=40
      prev=pose()
      h.step(dt,neutral())
      assert.ok(a.running&&a.speed>3.5&&a.speed<4,kind+' initial braking')
      for(let i=0;i<200;i++){
        p=pose()
        assert.ok(p.every((v,j)=>v.distanceTo(prev[j])<.11),kind+' abrupt stop at '+i)
        prev=p
        h.step(dt,neutral())
      }
      assert.equal(a.speed,0)
      assert.equal(a.running,false)
      assert.equal(a.alert,0)
    }
  }
})

test('a pivot lifts alternating diagonals without dragging the supporting feet or crossing legs',()=>{
  for(const key of ['left','right','down']){
    const h=new Hunt(forest,8)
    const previous=paws.map(()=>new T.Vector3())
    const lifted=paws.map(()=>0)
    const locked=paws.map(()=>0)
    const now=new T.Vector3()
    for(let i=0;i<240;i++){
      h.step(1/120,{...neutral(),[key]:true})
      wolf.animate(h,h.simTime,true)
      const active=Math.abs(h.pivotSpeed)>2.35
      let touches=0
      const b=wolf.bones
      for(const [j,id] of paws.entries()){
        now.setFromMatrixPosition(b[id].matrixWorld)
        const clearance=wolf.clearance(id,true)
        const travel=now.distanceTo(previous[j])
        previous[j].copy(now)
        assert.ok(clearance>=-1e-6,key+' below surface')
        if(!active)continue
        if(clearance<.003){
          touches++
          if(travel<.0004)locked[j]++
        }
        if(clearance>.038)lifted[j]++
      }
      if(active)assert.ok(touches>=2,key+' missing support')
      assert.ok(b[20].position.x-b[15].position.x>.09,key+' forefeet crossing')
      assert.ok(b[28].position.x-b[24].position.x>.10,key+' hindfeet crossing')
    }
    assert.ok(locked.every(n=>n>20),key+' slipping '+locked)
    assert.ok(lifted.every(n=>n>8),key+' shuffling '+lifted)
    if(key==='down')assert.ok(Math.abs(h.wolf.yaw-Math.PI)<1e-7)
  }
})

test('loaded paws hold their tracks through turns and direction changes at a trot and a gallop',()=>{
  // Isolate curved locomotion from collisions and the vaulting animation.
  const glade=new Forest()
  glade.bins.clear()
  for(const sprint of [false,true])for(const direction of [1,-1]){
    const h=new Hunt(glade,8)
    const feet=[],contact=paws.map(()=>0)
    for(let i=0;i<320;i++){
      const sign=i<72?0:i<173?direction:-direction
      h.step(1/120,{...neutral(),up:true,sprint,left:sign<0,right:sign>0})
      wolf.animate(h,h.simTime,true)
      if(i<80)continue
      const b=wolf.bones
      assert.ok(b[20].position.x-b[15].position.x>.074)
      assert.ok(b[28].position.x-b[24].position.x>.13)
      for(const [j,id] of paws.entries()){
        const q=h.wolf.legs[j]
        if(q<.07||q>.93){feet[j]=null;continue}
        const now=new T.Vector3().setFromMatrixPosition(b[id].matrixWorld)
        if(!feet[j])feet[j]=now
        const d=new T.Vector3().subVectors(now,feet[j])
        assert.ok(Math.hypot(d.x,d.z)<.036,'paw '+id+' slipped in frame '+i)
        const clearance=wolf.clearance(id,true)
        assert.ok(clearance>=-1e-6&&clearance<.014)
        contact[j]++
      }
    }
    assert.ok(contact.every(n=>n>20))
  }
})

test('a tree stops a jump without snapping to a standing pose on impact',()=>{
  const h=new Hunt(forest,8),tree=forest.trees[0]
  Object.assign(h.wolf,{x:tree.x,z:tree.z+3.6})
  const points=[0,2,4,10,...paws]
  const pose=()=>{
    wolf.animate(h,h.simTime,true)
    return points.map(i=>new T.Vector3().setFromMatrixPosition(wolf.bones[i].matrixWorld))
  }
  h.attack()
  let prev=pose()
  for(let i=0;i<90;i++){
    h.step(1/120,neutral())
    const current=pose()
    if(h.landing){
      for(const [j,p] of current.entries()){
        assert.ok(p.distanceTo(prev[j])<.17,'snap at '+points[j]+' in frame '+i)
        assert.ok(p.z>tree.z+tree.r)
      }
    }
    prev=current
  }
  assert.ok(h.wolf.z>tree.z+tree.r+.95)
  assert.equal(h.landing,undefined)
  assert.ok(paws.every(id=>wolf.clearance(id,true)<.005))
})

test('the animated wolf stays outside the bark during head-on and glancing jumps',()=>{
  const tree=forest.trees[0],mesh=wolf.mesh
  const p=new T.Vector3(),count=mesh.geometry.attributes.position.count
  const base=ground(tree.x,tree.z)-.22
  for(const x of [0,tree.r+.08,-tree.r-.08]){
    const h=new Hunt(forest,5)
    Object.assign(h.wolf,{x:tree.x+x,z:tree.z+3.4})
    h.attack()
    let impact=false
    for(let i=0;i<35;i++){
      h.step(1/60,neutral())
      if(h.landing)impact=true
      wolf.animate(h,h.simTime)
      // Check the actual skinned vertices against the two widest rings
      // of the rendered trunk, including its irregular bark.
      for(let j=0;j<count;j+=7){
        mesh.getVertexPosition(j,p).applyMatrix4(mesh.matrixWorld)
        const height=Math.min(1,Math.max(0,(p.y-base)/(.044*(tree.h+.2))))
        const r=tree.h*(.022-.006*height)*1.064
        assert.ok(Math.hypot(p.x-tree.x,p.z-tree.z)>r,'wolf entered bark at frame '+i)
      }
    }
    assert.ok(impact)
  }
})
