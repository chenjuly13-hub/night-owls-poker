import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {mkdtemp, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createGameServer} from '../bundle/server.mjs'

// Each test gets new databases. A restart reuses them and the client cookies,
// while binding a fresh ephemeral loopback port.
async function fixture(t, prefix='') {
  const dataDir=await mkdtemp(join(tmpdir(),'night-owls-test-'))
  let server, origin, room
  async function stop() {
    if (server?.listening) {
      const closed=once(server,'close')
      server.close()
      await closed
    }
  }
  t.after(async()=>{
    await stop()
    await rm(dataDir,{recursive:true,force:true,maxRetries:3})
  })
  async function restart() {
    await stop()
    server=createGameServer({dataDir})
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    origin='http://127.0.0.1:'+server.address().port
  }
  await restart()

  function device() {
    const key=randomUUID()
    const cookies=new Map()
    async function request(path, payload, status=200) {
      const headers={origin}
      if (cookies.size) headers.cookie=[...cookies.values()].join('; ')
      if (payload) headers['content-type']='application/json'
      const res=await fetch(origin+prefix+path,{
        headers,method:payload?'POST':'GET',body:JSON.stringify(payload),
        redirect:'error',signal:AbortSignal.timeout(10000)
      })
      for (const cookie of res.headers.getSetCookie()) {
        assert.match(cookie,/; HttpOnly/i)
        cookies.set(cookie.split('=')[0],cookie.split(';')[0])
      }
      const text=await res.text()
      assert.ok(!text.includes(key),'private seat token in '+path)
      const data=JSON.parse(text)
      assert.equal(res.status,status,(payload?.op??path)+' '+(data.error??''))
      if (status>=400) assert.ok(data.error)
      return data
    }
    async function table(op, fields={}, status) {
      const state=await request('/api/table',{op,key,room,...fields},status)
      if (op==='create') {
        assert.match(state.room,/^[A-Z2-9]{16}$/)
        room=state.room
      }
      return state
    }
    return {table,get:path=>request(path)}
  }
  return {device,restart}
}

test('eight poker clients share a hand, chat and recover private records after restart',async t=>{
  const {device,restart}=await fixture(t)
  const players=Array.from({length:8},device)
  const [host]=players
  const owners=await Promise.all(players.map(async p=>(await p.get('/api/archive?account=1')).owner))
  assert.ok(owners.every(Boolean))
  assert.equal(new Set(owners).size,8)
  const created=await host.table('create',{name:'房主',bb:20,stack:2000,level:'normal',minutes:0})
  const joins=await Promise.all(players.slice(1).map((p,i)=>p.table('join',{name:'好友'+(i+1)})))
  const seats=[created,...joins].map(s=>s.me)
  assert.equal(new Set(seats).size,8)
  await device().table('join',{name:'第九位'},400)
  const start=await host.table('start',{hand:0})
  await host.table('pause',{hand:start.hand,enabled:true})
  const message='好牌！👍'
  await players[6].table('chat',{text:message})
  const sync=()=>Promise.all(players.map(p=>p.table('sync')))
  const views=await sync()
  const dealt=new Set()
  for (const [i,state] of views.entries()) {
    assert.equal(state.me,seats[i])
    assert.equal(state.turn,start.turn)
    assert.equal(state.game.actor,start.game.actor)
    assert.equal(state.chat.at(-1).from,seats[6])
    assert.equal(state.chat.at(-1).text,message)
    assert.equal(state.game.players.length,8)
    for (const p of state.game.players) {
      assert.equal(p.cards.length,p.id===state.me?2:0)
      for (const card of p.cards) dealt.add(card)
    }
  }
  assert.equal(dealt.size,16)
  const wrong=players[seats.findIndex(id=>id!==start.game.actor)]
  await wrong.table('move',{turn:start.turn,move:'fold'},400)

  // One fold, then call/check to showdown. Even after settlement the folded
  // hand must remain hidden in shared history.
  let state=start
  for (let n=0;state.game.street!=='done';n++) {
    assert.ok(n<32,'hand failed to settle')
    const actor=players[seats.indexOf(state.game.actor)]
    const {turn,legal}=await actor.table('sync')
    const move=n===0?'fold':legal.call?'call':'check'
    state=await actor.table('move',{turn,move})
  }
  const result=state.lastResult
  assert.equal(result.board.length,5)
  assert.equal(result.showdown,true)
  assert.equal(result.players.reduce((sum,p)=>sum+p.net,0),0)
  for (const p of result.players) assert.equal(p.cards.length,p.id===start.game.actor?0:2)
  const history=await host.table('history',{matchId:start.matchId,after:0})
  assert.deepEqual(history.hands,[result])
  await restart()
  for (const s of await sync()) assert.deepEqual(s.lastResult,result)
  const ids=seats.map(id=>start.matchId+'.'+id)
  await Promise.all(players.map(async(p,i)=>{
    const {owner,items}=await p.get('/api/archive')
    assert.equal(owner,owners[i])
    assert.equal(items.length,1)
    assert.equal(items[0].id,ids[i])
    assert.equal(items[0].count,1)
    assert.equal(items[0].standings.length,8)
    assert.equal(items[0].net,result.players.find(s=>s.id===seats[i]).net)
    assert.deepEqual((await p.get('/api/archive?id='+ids[i])).hands,[result])
    assert.deepEqual((await p.get('/api/archive?id='+ids[(i+1)%8])).hands,[])
  }))
  assert.deepEqual((await device().get('/api/archive')).items,[])
})
