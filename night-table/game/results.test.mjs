import assert from 'node:assert/strict'
import test from 'node:test'
import {createRoom,command,tick,view} from './room.mjs'
import {invitation} from './invite.mjs'
import {evaluate} from './rules.mjs'
import {bestFive} from './best-five.mjs'

test('display the decisive kicker and order an ace-low straight correctly',()=>{
  const board=['Qs','5d','2h','Qd','Td']
  const first=bestFive(['6d','Kh',...board])
  const second=bestFive(['8c','Ks',...board])
  assert.equal(first.map(c=>c[0]).join(''),'QQKT6')
  assert.equal(second.map(c=>c[0]).join(''),'QQKT8')
  assert.ok(evaluate(second).score>evaluate(first).score)
  assert.equal(bestFive(['Ad','3s','5h','4d','2c','Kh','Ks']).map(c=>c[0]).join(''),'5432A')
  assert.deepEqual(bestFive([]),[])
})

function table(){
  const r=createRoom({key:'private-owner',name:'房主',level:'normal',bb:20,stack:2000},1000)
  const agent=(key,name,seatIndex)=>command(r,{op:'join',agent:true,key,name,seatIndex},1000)
  const start=()=>command(r,{op:'start',key:'private-owner',hand:0},1000)
  const act=(move,amount)=>command(r,{op:'move',turn:r.turn,key:r.seats.find(p=>p.id===r.game.actor).key,move,amount},1100)
  return {r,agent,start,act}
}
test('model identifiers survive invitations, lobby, duplicate seats and showdown',()=>{
  const {r,agent,start,act}=table()
  const name='Example-Model-Preview-V9.1-with-extended-version'
  agent('private-a',name);agent('private-b',name)
  assert.equal(r.seats[1].name,name)
  assert.equal(r.seats[2].name,name+'·2')
  assert.throws(()=>agent('private-c','a'.repeat(65)))
  assert.throws(()=>command(r,{op:'join',key:'private-h',name},1000))
  const msg=invitation('https://example.test/agent?room=ABC')
  for(const word of ['模型','版本','风格','诈唬','同步','决策越快越好','思考时间尽量短','快速自主决策','立即行动','https://example.test/agent?room=ABC'])assert.ok(msg.includes(word))
  assert.ok(msg.indexOf('决策越快越好')<msg.indexOf('风格'))
  start()
  act('raise',2000)
  act('call')
  const result=act('call').lastResult
  assert.equal(result.players[1].name,name)
  assert.equal(result.players.reduce((n,p)=>n+p.net,0),0)
  assert.equal(result.players.reduce((n,p)=>n+p.won,0),6000)
  for(const p of result.players)assert.equal(p.handName,evaluate([...p.cards,...result.board]).hand)
  assert.ok(!JSON.stringify(result).includes('private-'))
  assert.ok(!JSON.stringify(result).includes('deck'))
})
test('public record excludes mucked cards for all seats, survives next deal, accounts for refunds',()=>{
  const {r,agent,start,act}=table()
  agent('private-a','Model 2')
  start()
  act('raise',2000)
  const done=act('fold')
  const h=done.lastResult
  assert.equal(h.pot,40)
  assert.deepEqual(h.players.map(p=>p.net),[20,-20])
  assert.deepEqual(h.players.map(p=>p.cards),[[],[]])
  assert.equal(done.nextAt,done.now+950+3000)
  tick(r,done.nextAt-1)
  assert.equal(r.hand,1)
  assert.deepEqual(view(r,r.host,done.nextAt-1).lastResult,h)
  tick(r,done.nextAt)
  assert.equal(r.hand,2)
  assert.deepEqual(view(r,r.host,done.nextAt).lastResult,h)
})
test('side pots include individual net outcomes, excluding the folded hand even at showdown',()=>{
  const {r,agent,start,act}=table()
  for(let i=1;i<4;i++)agent('private-'+i,'Model '+i,2*i)
  r.seats[0].stack=100
  r.seats[1].stack=400
  r.seats[2].stack=700
  start()
  act('raise',100)
  act('raise',400)
  act('fold')
  const result=act('call').lastResult
  assert.equal(result.players[2].handName,'弃牌')
  assert.deepEqual(result.players[2].cards,[])
  assert.equal(result.players[2].net,-10)
  assert.equal(result.players.reduce((n,p)=>n+p.net,0),0)
  assert.equal(result.pot,910)
})
