import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createGameServer} from '../bundle/server.mjs'

const player=(s,id)=>s.game.players.find(p=>p.id===id)

async function deal(t,{pause=true}={}) {
  const dataDir=await mkdtemp(join(tmpdir(),'night-owls-show-'))
  const server=createGameServer({dataDir})
  t.after(async()=>{
    const closed=once(server,'close')
    server.close()
    await closed
    await rm(dataDir,{recursive:true,force:true,maxRetries:3})
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  let room,hand,matchId
  function device() {
    const key=randomUUID()
    let cookie
    async function request(path,body,status=200) {
      const headers={origin,'content-type':'application/json'}
      if (cookie) headers.cookie=cookie
      const response=await fetch(origin+path,{
        method:body?'POST':'GET',headers,body:JSON.stringify(body),
        redirect:'error',signal:AbortSignal.timeout(10000)
      })
      for (const value of response.headers.getSetCookie()) cookie=value.split(';')[0]
      const state=await response.json()
      assert.equal(response.status,status,
        (body?.op??path)+' HTTP '+response.status+' '+(state.error??''))
      return state
    }
    const table=(op,fields={},status)=>request('/api/table',{op,key,room,...fields},status)
    return {
      table,sync:()=>table('sync'),
      show:(mask,status,extra)=>table('showCards',{hand,matchId,mask,...extra},status),
      move:(turn,move,amount)=>table('move',{turn,move,amount}),
      archive:async id=>(await request('/api/archive?id='+matchId+'.'+id)).hands
    }
  }
  const clients=[device(),device(),device()]
  const host=clients[0]
  const created=await host.table('create',{name:'甲',bb:20,stack:2000,level:'normal'})
  room=created.room
  await clients[1].table('join',{name:'乙'})
  await clients[2].table('join',{name:'丙'})
  const start=await host.table('start',{hand:0})
  hand=start.hand
  matchId=start.matchId
  if (pause) await host.table('pause',{hand,enabled:true})
  for (const c of clients) {
    const s=await c.sync()
    c.id=s.me
    c.cards=player(s,s.me).cards
    assert.equal(c.cards.length,2)
  }
  const actor=s=>clients.find(c=>c.id===s.game.actor)
  return {host,start,actor,clients,outsider:device()}
}

// Check the *whole* response, including logs, previous result and metadata,
// for private card values, not just the public players[].cards array.
function hidden(state,cards) {
  const wire=JSON.stringify(state)
  for (const card of cards) assert.ok(!wire.includes(JSON.stringify(card)),'private card leaked')
}

function visibleToOpponent(state,owner,mask) {
  const p=player(state,owner.id)
  assert.deepEqual(p.cards,[])
  assert.equal(p.showMask??0,mask)
  const expected=owner.cards.map((card,index)=>({card,index})).filter(x=>mask&(1<<x.index))
  assert.deepEqual(p.shownCards??[],expected)
  hidden(state,owner.cards.filter((_,i)=>!(mask&(1<<i))))
}

async function checkHistory(clients,state,privateCards) {
  const {matchId,lastResult}=state
  hidden(lastResult,privateCards)
  for (const p of lastResult.players) {
    assert.ok(!Object.hasOwn(p,'showMask')&&!Object.hasOwn(p,'shownCards'))
    if (!lastResult.showdown||p.folded) assert.deepEqual(p.cards,[])
  }
  for (const c of clients) {
    const history=await c.table('history',{matchId,after:0})
    assert.deepEqual(history.hands,[lastResult])
    assert.deepEqual(await c.archive(c.id),[lastResult])
  }
}

test('private selections survive a fold, can be cancelled, and reveal only the chosen side after settlement',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const {host,start,actor,clients,outsider}=await deal(t)
  const first=actor(start)
  for (const mask of [-1,4,1.5,'1',null]) await first.show(mask,400)
  await first.show(1,400,{hand:start.hand+1})
  await first.show(2,400,{matchId:'Z'.repeat(24)})
  await outsider.show(3,400)
  await outsider.table('join',{name:'旁观者'})
  await outsider.show(3,400,{id:first.id})
  for (const mask of [3,0,1]) {
    const own=await first.show(mask)
    assert.equal(player(own,first.id).showMask??0,mask)
    assert.equal(own.turn,start.turn)
    assert.equal(own.game.actor,first.id)
    for (const c of clients) if (c!==first) visibleToOpponent(await c.sync(),first,0)
  }
  const folded=await first.move(start.turn,'fold')
  const second=actor(folded)
  const winner=clients.find(c=>c!==first&&c!==second)
  assert.equal(player(folded,first.id).folded,true)
  for (const mask of [0,2]) {
    const own=await first.show(mask)
    assert.equal(player(own,first.id).showMask??0,mask)
    visibleToOpponent(await second.sync(),first,0)
  }
  await second.show(3)
  await second.show(0)
  await winner.show(1)
  visibleToOpponent(await first.sync(),winner,0)
  const done=await second.move(folded.turn,'fold')
  assert.equal(done.game.street,'done')
  assert.equal(done.game.showdown,false)
  visibleToOpponent(done,first,2)
  visibleToOpponent(done,winner,1)
  visibleToOpponent(await winner.sync(),second,0)

  visibleToOpponent(await outsider.sync(),first,2)
  await first.show(0,400)
  visibleToOpponent(await winner.sync(),first,2)
  await first.show(3)
  await first.show(1,400)
  visibleToOpponent(await winner.sync(),first,3)
  await second.show(1)
  const updated=await winner.sync()
  visibleToOpponent(updated,second,1)
  assert.deepEqual(updated.lastResult,done.lastResult)
  await checkHistory(clients,done,clients.flatMap(c=>c.cards))

  t.mock.timers.tick(10000)
  const next=await host.table('start',{hand:start.hand})
  assert.equal(next.hand,start.hand+1)
  await first.show(3,400) // This client still targets the previous hand.
  for (const c of clients) {
    const view=await c.sync()
    for (const p of view.game.players) {
      assert.equal(p.showMask??0,0)
      assert.deepEqual(p.shownCards??[],[])
      assert.equal(p.cards.length,p.id===c.id?2:0)
    }
  }
})

test('automatic all-in showdown exposes both live hands but keeps a folded hand opt-in only',async t=>{
  const {start,actor,clients}=await deal(t)
  const folded=actor(start)
  const afterFold=await folded.move(start.turn,'fold')
  await folded.show(1)
  const raiser=actor(afterFold)
  await raiser.show(2)
  const raised=await raiser.move(afterFold.turn,'raise',start.stack)
  const caller=actor(raised)
  const pending=await caller.sync()
  visibleToOpponent(pending,folded,0)
  visibleToOpponent(pending,raiser,0)
  const done=await caller.move(raised.turn,'call')
  assert.equal(done.game.showdown,true)
  assert.equal(done.game.board.length,5)
  await raiser.show(0,400)
  for (const c of clients) {
    const state=await c.sync()
    if (c!==folded) visibleToOpponent(state,folded,1)
    for (const live of [raiser,caller]) {
      assert.deepEqual(player(state,live.id).cards,live.cards)
      assert.deepEqual(player(state,live.id).shownCards??[],[])
      assert.deepEqual(state.lastResult.players.find(p=>p.id===live.id).cards,live.cards)
    }
  }
  await checkHistory(clients,done,folded.cards)
})

async function winByFolds(t,preselect=false) {
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const {start,actor,clients}=await deal(t,{pause:false})
  const first=actor(start)
  const folded=await first.move(start.turn,'fold')
  const second=actor(folded)
  const winner=clients.find(c=>c!==first&&c!==second)
  if (preselect) await winner.show(1)
  const done=await second.move(folded.turn,'fold')
  assert.equal(done.game.showdown,false)
  assert.equal(done.game.street,'done')
  assert.equal(done.paused,false)
  assert.equal(done.nextAt,done.lastResult.at+950+(preselect?6000:3000))
  return {winner,opponent:first,done}
}

async function verifyDealAt(t,opponent,done,deadline) {
  t.mock.timers.tick(deadline-Date.now()-1)
  const waiting=await opponent.sync()
  assert.equal(waiting.nextAt,deadline)
  assert.equal(waiting.hand,done.hand)
  assert.equal(waiting.game.street,'done')
  t.mock.timers.tick(1)
  const next=await opponent.sync()
  assert.equal(next.hand,done.hand+1)
  assert.equal(next.game.street,'preflop')
}

test('a win by folds with no reveal deals again after the 950ms award and 3s result',async t=>{
  const {opponent,done}=await winByFolds(t)
  await verifyDealAt(t,opponent,done,done.nextAt)
})

test('a preselected card gets 6s after the award; an early extra card cannot shorten that window',async t=>{
  const {winner,opponent,done}=await winByFolds(t,true)
  visibleToOpponent(done,winner,1)
  t.mock.timers.tick(300)
  const both=await winner.show(3)
  assert.equal(both.nextAt,done.nextAt)
  visibleToOpponent(await opponent.sync(),winner,3)
  await verifyDealAt(t,opponent,done,done.nextAt)
})

test('each newly revealed card at the deadline adds viewing time, but retrying the same mask does not',async t=>{
  const {winner,opponent,done}=await winByFolds(t)
  let deadline=done.nextAt
  for (const mask of [2,3]) {
    t.mock.timers.tick(deadline-Date.now()-1)
    const shown=await winner.show(mask)
    deadline=Math.max(deadline,shown.now+6000)
    assert.equal(shown.nextAt,deadline)
    t.mock.timers.tick(1000)
    const repeated=await winner.show(mask)
    assert.equal(repeated.nextAt,deadline)
    const synced=await opponent.sync()
    assert.equal(synced.nextAt,deadline)
    assert.deepEqual(synced.lastResult,done.lastResult)
    visibleToOpponent(synced,winner,mask)
  }
  await verifyDealAt(t,opponent,done,deadline)
})
