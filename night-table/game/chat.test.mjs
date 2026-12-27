import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {command,createRoom,reactLocally,view,tick} from './room.mjs'

const host={key:'host-key',name:'夜猫',avatar:0,bb:20,stack:2000,level:'normal'}
const guest={op:'join',key:'guest-key',name:'小虎',avatar:4}
const post=(r,text,now,key=host.key)=>command(r,{op:'chat',key,text},now)

test('chat is scoped to active room members, including spectators, with server-assigned identity',()=>{
  const r=createRoom(host,0)
  const first=post(r,'  大家好！ ',1)
  const joined=command(r,guest,2)
  command(r,{op:'observe',key:guest.key,enabled:true},3)
  const next=command(r,{op:'chat',key:guest.key,text:'😎',id:42,at:800,from:r.host,name:'假名',avatar:1},4)
  assert.deepEqual(first.chat,joined.chat)
  assert.equal(first.chat.length,1)
  assert.deepEqual(next.chat,[
    {id:1,at:1,text:'大家好！',from:r.host,name:host.name,avatar:host.avatar},
    {id:2,at:4,text:'😎',from:joined.me,name:guest.name,avatar:guest.avatar}
  ])
  assert.deepEqual(command(r,{op:'sync',key:host.key},5).chat,next.chat)
  assert.throws(()=>post(r,'test',600,'not-a-seat'),/未入座/)
  command(r,{op:'leave',key:guest.key},700)
  assert.throws(()=>post(r,'test',800,guest.key),/未入座/)
  assert.deepEqual(view(createRoom(host,0),r.host,1000).chat,[])
  assert.equal(reactLocally(r,1000),undefined)
})

test('chat bounds messages and rate per player, preserving emoji and the newest 40 entries',()=>{
  const r=createRoom(host,0)
  for(const text of [undefined,{},1,'','\n ','\u200b','\u202eabc','a\nb','\ud800','😀'.repeat(81)]){
    assert.throws(()=>post(r,text,1))
  }
  assert.deepEqual(post(r,'😀'.repeat(80),0).chat.map(m=>m.text),['😀'.repeat(80)])
  assert.throws(()=>post(r,'再来一把！',649),/太快/)
  for(let n=1;n<=42;n++)post(r,'👨‍👩‍👧‍👦'+n,n*650)
  assert.equal(r.chat.length,40)
  assert.equal(r.chat[0].text,'👨‍👩‍👧‍👦3')
  assert.equal(r.chat.at(-1).id,43)
  assert.equal(new Set(r.chat.map(m=>m.id)).size,40)
})

test('chat does not advance play, expose an opponent, touch a settlement, or enter the ledger',()=>{
  const r=createRoom(host,0)
  command(r,guest,0)
  const before=command(r,{op:'start',key:host.key,hand:0},50)
  const copy=structuredClone(r)
  const sent=post(r,'桌边消息',1000,guest.key)
  assert.deepEqual({...r,chat:undefined},{...copy,chat:undefined})
  assert.equal(sent.game.players.find(p=>p.id===r.host).cards.length,0)
  assert.equal(sent.game.players.find(p=>p.id===sent.me).cards.length,2)
  assert.ok(!JSON.stringify(sent).includes(host.key))
  const done=command(r,{op:'move',key:host.key,turn:before.turn,move:'fold'},1500)
  assert.ok(done.nextAt>0)
  assert.ok(!JSON.stringify(done.lastResult).includes('桌边消息'))
  const late=post(r,'再来一把！',done.nextAt+1)
  assert.deepEqual(late.lastResult,done.lastResult)
  assert.equal(late.nextAt,done.nextAt)
  assert.equal(late.turn,done.turn)
  tick(r,done.nextAt+1)
  assert.equal(r.hand,2)
  assert.deepEqual(view(r,r.host).chat,late.chat)
})

test('watching an agent-only table never forwards the host view through chat',()=>{
  const r=createRoom(host,0)
  command(r,{...guest,agent:true},0)
  command(r,{...guest,key:'agent-2',name:'山猫',agent:true},0)
  command(r,{op:'observe',key:host.key,enabled:true},0)
  command(r,{op:'start',key:host.key,hand:0},1)
  const watching=post(r,'👏',100)
  assert.ok(watching.agentView&&watching.game.players.every(p=>p.cards.length===2))
  const seated=post(r,'🍀',101,guest.key)
  assert.equal(seated.agentView,false)
  assert.deepEqual(seated.game.players.filter(p=>p.cards.length).map(p=>p.id),[seated.me])
  assert.deepEqual(Object.keys(seated.chat[0]).sort(),['at','avatar','from','id','name','text'])
  const onlooker=command(r,{...guest,key:'watcher',name:'旁观者'},102)
  const spectator=post(r,'🤝',103,'watcher')
  assert.equal(spectator.me,onlooker.me)
  assert.ok(spectator.game.players.every(p=>!p.cards.length))
  assert.ok(post(r,'😀',900).game.players.every(p=>!p.cards.length))
})

test('local AI can react without changing a bot deadline or the table action',()=>{
  const r=createRoom(host,0,true)
  command(r,{op:'add',key:host.key},0)
  const start=command(r,{op:'start',key:host.key,hand:0},100)
  const waiting=command(r,{op:'move',key:host.key,turn:start.turn,move:'call'},200)
  assert.ok(waiting.until>0)
  const sent=post(r,'好运！',250)
  const chat=reactLocally(r,1100)
  assert.equal(sent.chat.length,1)
  assert.equal(chat.length,2)
  assert.equal(chat[1].from,r.seats[1].id)
  assert.ok(['🍀','🤝'].includes(chat[1].text))
  assert.equal(reactLocally(r,1200),undefined)
  assert.deepEqual(view(r,r.host,200),{...waiting,chat})
})

const base=process.env.BASE
test('concurrent chat and action both survive a room revision race',{skip:!base},async()=>{
  assert.match(base,/^http:\/\/(localhost|127\.0\.0\.1):\d+\/?$/)
  const a=randomUUID(), b=randomUUID()
  let room
  async function send(key,op,fields={}){
    const response=await fetch(base.replace(/\/$/,'')+'/api/table',{method:'POST',redirect:'error',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({...fields,op,key,room}),signal:AbortSignal.timeout(15000)})
    const reply=await response.json()
    assert.ok(response.ok,reply.error)
    return reply
  }
  room=(await send(a,'create',host)).room
  try{
    const visitor=await send(b,'join',guest)
    const {turn}=await send(a,'start',{hand:0})
    await Promise.all([send(a,'move',{move:'call',turn}),send(b,'chat',{text:'😏'}),send(a,'chat',{text:'好运！'})])
    const state=await send(b,'sync')
    assert.equal(state.turn,turn+1)
    assert.equal(state.game.actor,visitor.me)
    assert.deepEqual(state.chat.map(m=>m.text).sort(),['好运！','😏'].sort())
    assert.deepEqual((await send(a,'sync')).chat,state.chat)
    assert.equal(state.game.players.find(p=>p.id===state.host).cards.length,0)
  }finally{
    await send(b,'leave')
    await send(a,'leave')
  }
})
