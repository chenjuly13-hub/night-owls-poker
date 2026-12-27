import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'

const base=process.env.BASE
if(base)assert.match(base,/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/)
const scenario=(name,run)=>test(name,{skip:!base},run)

async function request(path,headers,fields,status=200){
  const response=await fetch(new URL(path,base),{
    method:fields?'POST':'GET',headers:{...headers,'Content-Type':'application/json'},
    body:JSON.stringify(fields),redirect:'error',signal:AbortSignal.timeout(15000)
  })
  const data=await response.json()
  // The independent host identifies each browser via its own device cookie.
  const device=response.headers.getSetCookie().find(v=>v.startsWith('owl_local='))
  if(device&&headers['oai-authenticated-user-id'])headers.Cookie=device.split(';')[0]
  assert.ok([status].flat().includes(response.status),`${fields?.op||path} returned ${response.status} ${data.error||''}`)
  if(!response.ok)assert.ok(data.error)
  return data
}

async function lobby(headers={}){
  const host=randomUUID(),agent=randomUUID(),human=randomUUID()
  let room
  const send=(key,op,params={},status)=>request('/api/table',key===host?headers:{},{room,key,op,...params},status)
  const created=await send(host,'create',{name:'房主',bb:20,stack:2000,level:'normal'})
  room=created.room
  assert.equal(created.canDissolve,false)
  const close=(matchId=null,status=200)=>send(host,'dissolve',{matchId},status)
  const invite=key=>send(key,'join',{name:'Agent',agent:true})
  return {host,agent,human,send,close,invite}
}

scenario('only the host can dissolve a lobby with at least one Agent and no human guest or bot',async()=>{
  const {host,agent,human,send,close,invite}=await lobby()
  await close(null,400)
  assert.equal((await invite(agent)).canDissolve,false)
  assert.equal((await send(host,'sync')).canDissolve,true)
  await send(agent,'dissolve',{matchId:null},400)
  const mixed=await send(host,'add')
  assert.equal(mixed.canDissolve,false)
  await close(null,400)
  await send(host,'remove',{id:mixed.seats.find(p=>p.bot).id})
  await send(human,'join',{name:'来客'})
  await send(human,'observe',{enabled:true})
  assert.equal((await send(host,'sync')).canDissolve,false)
  await close(null,400)
  await send(human,'leave')
  const result=await close()
  assert.ok(result.left&&result.dissolved&&result.ended)
  assert.equal(result.removedAgents,1)
  assert.equal(result.lastResult,null)
  await send(agent,'sync',{},404)
  await send(human,'join',{name:'来客'},404)
})

scenario('a watching host can stop an Agent turn immediately without recording an unfinished hand',async()=>{
  const {host,agent,send,close,invite}=await lobby()
  await invite(agent)
  await invite(randomUUID())
  await send(host,'observe',{enabled:true})
  const start=await send(host,'start',{hand:0})
  assert.ok(start.game.actor&&start.canDissolve)
  await close(null,400)
  const result=await close(start.matchId)
  assert.equal(result.removedAgents,2)
  assert.equal(result.lastResult,null)
  await send(host,'sync',{},404)
  await send(agent,'move',{move:'fold',turn:start.turn},404)
  await send(agent,'join',{agent:true,name:'Agent'},404)
})

scenario('closing on hand two preserves only the settled first hand in the host account',async()=>{
  const uid='local_'+randomUUID()
  let headers={'oai-authenticated-user-id':uid,'oai-authenticated-user-email':uid+'@sites.test'}
  // Vite's dev preview simulates sign-in using a cookie instead of Worker headers.
  if(!(await request('/api/archive?account=1',headers)).owner)headers={Cookie:'__sites_local_auth=1'}
  const {host,agent,send,close,invite}=await lobby(headers)
  await invite(agent)
  const start=await send(host,'start',{hand:0})
  const done=await send(host,'move',{move:'fold',turn:start.turn})
  assert.equal(done.lastResult.hand,1)
  await delay(done.nextAt-done.now+50)
  const next=await send(host,'sync')
  assert.equal(next.hand,2)
  assert.ok(next.game.actor)
  const result=await close(next.matchId)
  assert.deepEqual(result.lastResult,done.lastResult)
  const id=start.matchId+'.'+start.me
  const saved=(await request('/api/archive',headers)).items.find(m=>m.id===id)
  assert.equal(saved.count,1)
  assert.equal(saved.net,-10)
  assert.deepEqual((await request('/api/archive?id='+id,headers)).hands,[done.lastResult])
})

scenario('a concurrent human join and dissolution cannot both succeed',async()=>{
  const {host,agent,human,send,close,invite}=await lobby()
  await invite(agent)
  const [closed,joined]=await Promise.all([
    close(null,[200,400]),send(human,'join',{name:'来客'},[200,404])
  ])
  assert.notEqual(!!closed.dissolved,!!joined.me)
  if(joined.me){
    assert.equal((await send(host,'sync')).canDissolve,false)
    await send(human,'leave')
    await close()
  }
  await send(agent,'sync',{},404)
})
