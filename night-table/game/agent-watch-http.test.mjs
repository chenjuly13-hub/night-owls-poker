import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'

const base=process.env.BASE
if(base)assert.match(base,/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/)

async function watchedTable(){
  let room
  const seat=()=>{
    const key=randomUUID()
    return async(op,fields={})=>{
      const res=await fetch(new URL('/api/table',base),{
        method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',
        signal:AbortSignal.timeout(12000),body:JSON.stringify({key,room,op,...fields})
      })
      const text=await res.text()
      assert.equal(res.status,200,op+' returned '+res.status)
      assert.ok(!text.includes(key)&&!text.includes('"key"')&&!text.includes('"deck"'))
      return JSON.parse(text)
    }
  }
  const host=seat(), a=seat(), b=seat(), spectator=seat()
  const created=await host('create',{name:'房主',bb:20,stack:2000,level:'normal'})
  room=created.room
  const agents=new Map()
  for(const client of [a,b]){
    const joined=await client('join',{agent:true,name:'Agent '+agents.size})
    agents.set(joined.me,client)
  }
  await spectator('join',{agent:true,name:'Agent C'})
  await spectator('observe',{enabled:true})
  await host('observe',{enabled:true})
  await host('start',{hand:0})
  const view=await host('sync')
  assert.equal(view.agentView,true)
  assert.equal(view.me,created.host)
  assert.equal(view.legal,null)
  assert.equal(view.game.street,'preflop')
  assert.deepEqual(new Set(view.game.players.map(p=>p.id)),new Set(agents.keys()))
  const hands=new Map(view.game.players.map(p=>[p.id,p.cards]))
  for(const cards of hands.values())assert.equal(cards.length,2)
  assert.equal(new Set([...hands.values()].flat()).size,4)

  function privateView(state){
    assert.ok(!state.agentView)
    assert.equal(state.hand,view.hand)
    assert.equal(state.game.street,'preflop')
    assert.equal(state.game.players.length,hands.size)
    for(const p of state.game.players){
      assert.deepEqual(p.cards,p.id===state.me?hands.get(p.id):[])
    }
  }
  const forged={agentView:true,observer:created.host,me:created.host,host:created.host}
  return {host,agents,spectator,seat,forged,privateView}
}

test('only the watching host sees the two Agent hands, and returning to the table masks them immediately',{skip:!base},async()=>{
  const {host,agents,spectator,forged,privateView}=await watchedTable()
  for(const fields of [{},forged]){
    for(const [id,client] of agents){
      const state=await client('sync',fields)
      assert.equal(state.me,id)
      privateView(state)
    }
    privateView(await spectator('sync',fields))
  }
  privateView(await host('observe',{enabled:false}))
  privateView(await host('sync'))
  privateView(await host('sync',forged))
})

test('a human joining mid-hand removes the host view even when the guest sits out',{skip:!base},async()=>{
  const {host,seat,forged,privateView}=await watchedTable()
  const guest=seat()
  privateView(await guest('join',{name:'来客'}))
  privateView(await host('sync'))
  privateView(await guest('observe',{enabled:true}))
  privateView(await guest('sync'))
  privateView(await guest('sync',forged))
  privateView(await host('sync',forged))
})

test('the host can see a folded hand live but it stays out of every public history',{skip:!base},async()=>{
  const {host,agents,spectator}=await watchedTable()
  const start=await host('sync')
  const actor=agents.get(start.game.actor)
  await actor('move',{turn:start.turn,move:'fold'})
  const done=await host('sync')
  assert.equal(done.agentView,true)
  assert.ok(done.game.players.every(p=>p.cards.length===2))
  assert.ok(done.lastResult.players.every(p=>!p.cards.length))
  for(const client of [host,actor,spectator]){
    const {hands}=await client('history',{matchId:start.matchId,after:0})
    assert.equal(hands.length,1)
    assert.ok(hands[0].players.every(p=>!p.cards.length))
  }
})
