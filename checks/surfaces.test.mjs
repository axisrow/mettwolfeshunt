import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {outcrop} from '../src/granite.ts'
import {SnowDepth,SnowCells,snowDivisions} from '../src/prints.ts'
import {snowPatch,PlantWindow} from '../src/landscape.ts'
import {ground,creek,Forest} from '../src/terrain.ts'
import {crown} from '../src/trees.ts'

const paw=(x,z,kind='wolf',foot=0,yaw=0)=>({kind,time:.4,x,z,yaw,foot})
test('undergrowth keeps the same visible order on both sides of a moving window',()=>{
  const {plants}=new Forest()
  const patch=new PlantWindow()
  let previous
  for(const [x,z,reuse] of [[0,58,false],[8,50,true],[8.001,49.99,false],[4,53,true],[-89,-68,false],[-96,-63,true]]){
    const groups=patch.around(plants,{x,z})
    assert.equal(groups===previous,reuse)
    previous=groups
    for(let i=0;i<plants.length;i++){
      assert.ok(groups[i].length<plants[i].length*.2)
      for(const range of [16,25,38]){
        const within=p=>Math.hypot(p.x-x,p.z-z)<=range
        assert.deepEqual(groups[i].filter(within),plants[i].filter(within))
      }
    }
  }
})

test('a remote step skips the snow upload, then appears exactly when the window reaches it',()=>{
  const depth=new SnowDepth(),p=paw(0,0),q=paw(27,-51,'hare',3,.731)
  depth.update([p],p)
  const version=depth.texture.version
  assert.equal(depth.update([p,q],p),false)
  assert.equal(depth.texture.version,version)
  assert.equal(depth.update([p,q],q),true)
  const patch=depth.data.slice()
  assert.ok(patch.some(n=>n>165))
  assert.ok(patch.some(n=>n<128))
  for(const dx of [-7,-2,2,7]){
    const focus={x:q.x+dx,z:q.z-1}
    depth.update([p,q],focus)
    const fresh=new SnowDepth()
    fresh.update([q],focus)
    assert.deepEqual(depth.data,fresh.data)
  }
  depth.update([p,q],q)
  assert.deepEqual(depth.data,patch)
  assert.ok(depth.update([p],q))
  assert.ok(depth.data.every(n=>n===137))
})

test('hanging sprays and both faces of each bough share its attachment to the trunk',()=>{
  for(let i=0;i<3;i++){
    const g=crown(i),b=g.attributes.bough
    assert.equal(b.count,g.attributes.position.count)
    assert.ok(b.array.every(Number.isFinite))
    for(let j=0;j<g.index.count;j+=3){
      for(let k=0;k<4;k++){
        const x=b.getComponent(g.index.getX(j),k)
        assert.equal(x,b.getComponent(g.index.getX(j+1),k))
        assert.equal(x,b.getComponent(g.index.getX(j+2),k))
      }
    }
    assert.ok(!crown(i,true).attributes.bough)
  }
})
test('rock variants stay within their collision cylinders on both LODs',()=>{
  for(let i=0;i<6;i++)for(const low of [true,false]){
    const g=outcrop(i,low),p=g.attributes.position
    let r=0,top=0
    for(let k=0;k<p.count;k++){
      r=Math.max(r,Math.hypot(p.getX(k),p.getZ(k)))
      top=Math.max(top,p.getY(k))
    }
    assert.ok(r>.8&&r<=1.0001)
    assert.ok(Math.abs(top-1)<1e-5)
    assert.ok(g.attributes.normal.array.every(Number.isFinite))
  }
})
test('a canine paw compacts powder, raises a lip and remains anchored as the camera moves',()=>{
  const depth=new SnowDepth(),p=paw(0,0),trail=[p]
  assert.equal(depth.update(trail,p),true)
  assert.equal(depth.update(trail,p),false)
  const base=depth.sample(0,.021)
  assert.ok(base<-.03&&base>-.044)
  assert.ok(depth.sample(.052,.026)>0)
  assert.equal(depth.sample(.3,.3),0)
  const patch=()=>Array.from({length:25},(_,j)=>Array.from({length:25},
    (_,i)=>depth.sample((i-12+.5)/96,(j-12+.5)/96)))
  const before=patch()
  depth.update(trail,{x:2,z:-1})
  assert.deepEqual(patch(),before)
  assert.equal(depth.sample(0,.021),base)
  assert.equal(depth.sample(-1,1),0)
  depth.update([],p)
  assert.equal(depth.sample(0,.021),0)
})
test('marks follow foot direction and distinguish the hare’s long hind paws, hooves and hard ice',()=>{
  const depth=new SnowDepth()
  const front=paw(0,0,'hare',1)
  const hind=paw(1,0,'hare',2,Math.PI*.5)
  const hoof=paw(-1,0,'roe')
  const rock=paw(creek(0),0)
  depth.update([front,hind,hoof],front)
  assert.ok(depth.sample(0,.074)>=0)
  assert.ok(depth.sample(.93,0)<-.006)
  assert.ok(depth.sample(-1.025,0)<-.014)
  assert.ok(depth.sample(-1,.095)>=0)
  depth.update([rock],rock)
  assert.equal(depth.marks.length,0)
  assert.ok(depth.sample(rock.x,.021)>-.018)
})
test('snow deformation spans a four-tile intersection and releases all replaced triangles',()=>{
  const tiles=[],source=[]
  for(const x of [-15,15])for(const z of [-15,15]){
    const fine=snowPatch(x,z,snowDivisions)
    source.push(fine.index.array.slice())
    tiles.push({pt:{x,z},mesh:new T.Mesh(fine),fine,coarse:fine,light:fine})
  }
  const cells=new SnowCells(tiles,new T.MeshBasicMaterial(),new SnowDepth()),p=paw(0,0)
  cells.update([p],p,'high')
  const geometry=cells.mesh.geometry
  assert.equal(geometry.instanceCount,4)
  for(let i=0;i<4;i++){
    const attr=geometry.attributes.origin
    const x=attr.getX(i),z=attr.getY(i)
    assert.ok(Math.abs(geometry.attributes.elev.getX(i)-ground(x,z))<1e-5)
    const changed=tiles[i].fine.index.array.filter((v,j)=>v!==source[i][j])
    assert.equal(changed.length,6)
  }
  cells.update([p],p,'low')
  assert.equal(geometry.instanceCount,0)
  assert.ok(!cells.mesh.visible)
  for(let i=0;i<4;i++)assert.deepEqual(tiles[i].fine.index.array,source[i])
})
