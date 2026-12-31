import {createServer} from 'node:http'
import {readFileSync,readdirSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {Forest,edge} from '../src/terrain.ts'
import {Duel} from '../src/duel.ts'
import {neutral} from '../src/hunt.ts'

const roles=['wolf','hare']
const other=role=>role==='wolf'?'hare':'wolf'
const forest=new Forest()
const map=JSON.stringify({edge,objects:[...forest.bins.values()].flat()
  .filter(a=>a.kind!=='rock'||a.h>=.51).map(({x,z,r})=>[x,z,r])})
const page=readFileSync(new URL('./duel.html',import.meta.url))
const timeout=5000

// Use the standalone engine's embedded asset format, only on the local duel server.
let bundle
async function scene(){
  const {build}=await import('esbuild')
  const assets=new URL('../assets/',import.meta.url)
  const data={}
  for(const key of readdirSync(assets)){
    if(!/\.(webp|motion|skin)$/.test(key)||key==='cover.webp'||key.endsWith('-hd.webp'))continue
    data[key]=readFileSync(new URL(key,assets)).toString('base64')
  }
  const result=await build({entryPoints:['src/duel-view.ts'],bundle:true,format:'esm',
    target:'es2022',write:false,banner:{js:'window.data='+JSON.stringify(data)+';'}})
  return result.outputFiles[0].contents
}

class Room {
  players={}
  round=0
  game=new Duel(forest)
  phase='waiting'
  join(role,now){
    const token=randomBytes(24).toString('hex')
    this.players[role]={token,last:now,seq:0}
    if(this.players[other(role)])this.start(now)
    return token
  }
  start(now){
    this.round++
    this.phase='playing'
    this.time=now
    this.game=new Duel(forest)
    for(const role of roles)this.players[role].ready=false
  }
  update(now){
    if(this.phase!=='playing'){
      this.closed=Object.values(this.players).some(p=>now-p.last>=timeout)
      return
    }
    const game=this.game
    const absent=roles.find(role=>now-this.players[role].last>=timeout)
    const until=absent?this.players[absent].last+timeout:now
    // Fixed steps independent of how fast either client sends requests.
    while(this.time+1000/60<=until){
      this.time+=1000/60
      for(const role of roles){
        if(this.time-this.players[role].last>500)game.keys[role]=neutral()
      }
      game.step(1/60,game.keys.wolf)
      if(game.phase!=='hunt'){
        this.phase=game.phase==='lost'?'survival':'capture'
        return
      }
    }
    if(absent){
      this.phase='forfeit'
      this.winner=other(absent)
    }
  }
  input(role,msg,now){
    const player=this.players[role]
    player.last=now
    if(msg.round!==this.round||!Number.isSafeInteger(msg.seq)||msg.seq<=player.seq)return
    player.seq=msg.seq
    if(this.phase==='playing'){
      const keys=neutral()
      for(const key of Object.keys(keys))keys[key]=msg.keys?.[key]===true
      this.game.keys[role]=keys
      if(role==='wolf'&&msg.attack===true)this.game.attack()
    }else if(['capture','survival'].includes(this.phase)&&msg.rematch===true){
      player.ready=true
      if(this.players[other(role)].ready)this.start(now)
    }
  }
  snapshot(){
    const {wolf,hare,timeLeft,stamina,lunge}=this.game
    const {phase,round}=this
    const winner=phase==='capture'?'wolf':phase==='survival'?'hare':this.winner
    return {phase,round,winner,pose:this.game.pose(),wolf,hare,timeLeft,stamina,lunge,
      closed:this.closed,ready:roles.filter(role=>this.players[role]?.ready)}
  }
}

export function duelServer(clock=()=>performance.now()){
  const rooms=new Map()
  function sweep(now){
    for(const [code,room] of rooms){
      room.update(now)
      if(Object.values(room.players).every(p=>now-p.last>=timeout))rooms.delete(code)
    }
  }
  const server=createServer(async(req,res)=>{
    const send=(status,body,type='application/json')=>res.writeHead(status,{
      'Content-Type':type,'Cache-Control':'no-store'
    }).end(body)
    const host='127.0.0.1:'+req.socket.localPort
    if(req.headers.host!==host)return send(403)
    if(req.method==='GET'&&req.url==='/')return send(200,page,'text/html; charset=utf-8')
    if(req.method==='GET'&&req.url==='/scene.js'){
      try{return send(200,await (bundle??=scene()),'text/javascript')}
      catch(err){bundle=undefined;console.error(err);return send(500)}
    }
    if(req.method==='GET'&&req.url==='/map')return send(200,map)
    if(req.method!=='POST'||req.url!=='/play'||req.headers['content-type']!=='application/json'
      ||(req.headers.origin&&req.headers.origin!=='http://'+host))return send(403)
    let msg
    try{
      let body=''
      for await(const part of req){
        if(body.length+part.length>1024)return send(413)
        body+=part
      }
      msg=JSON.parse(body)
    }catch{return send(400)}
    if(!roles.includes(msg?.role))return send(400)
    const {role}=msg,now=clock()
    let {code}=msg,token
    let room=rooms.get(code)
    if(msg.create===true){
      if(rooms.size>=32)return send(503)
      code=randomBytes(8).toString('hex')
      room=new Room()
      rooms.set(code,room)
    }
    if(!room)return send(404)
    room.update(now)
    if(msg.create===true||msg.join===true){
      if(room.closed)return send(404)
      if(room.players[role]||room.phase!=='waiting')return send(409)
      token=room.join(role,now)
    }else{
      const player=room.players[role]
      if(!player||player.token!==msg.token||now-player.last>=timeout)return send(403)
      room.input(role,msg,now)
    }
    send(200,JSON.stringify({code,token,...room.snapshot()}))
  })
  const timer=setInterval(()=>sweep(clock()),100).unref()
  server.on('close',()=>clearInterval(timer))
  return server
}

if(import.meta.main){
  duelServer().listen(3039,'127.0.0.1',()=>console.log('http://127.0.0.1:3039'))
}
