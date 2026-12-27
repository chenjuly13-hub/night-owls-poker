// Run against a loopback preview with local migrations applied. Vite's dev
// login middleware strips identity headers and simulates one user by cookie.
import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {createRoom,command} from './room.mjs'

function localBase(raw='') {
  if (!/^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d{1,5})?\/?$/.test(raw)) return null
  try { return new URL(raw) } catch { return null }
}
const base=localBase(process.env.BASE)
const scenario=(name,fn)=>test(name,{skip:base?false:'Set BASE to an HTTP preview on 127.0.0.1 or localhost'},fn)
const identity=()=>{
  const uid='local_'+randomUUID()
  return {uid,email:uid+'@sites.test',key:randomUUID()}
}
const options={bb:20,stack:2000,level:'normal',minutes:0}

async function request(path,user,payload,status=200) {
  const url=new URL(path,base)
  assert.equal(url.origin,base.origin)
  const headers={}
  if (user?.cookie) headers.Cookie='__sites_local_auth=1'
  else if (user) {
    headers['oai-authenticated-user-id']=user.uid
    headers['oai-authenticated-user-email']=user.email
  }
  if (payload) headers['Content-Type']='application/json'
  const response=await fetch(url,{headers,method:payload?'POST':'GET',body:JSON.stringify(payload),
    redirect:'error',signal:AbortSignal.timeout(15000)})
  assert.equal(response.status,status,path+' returned HTTP '+response.status)
  const body=await response.json()
  if (status>=400) assert.ok(body.error)
  return body
}
const archive=(user,query='',data,status)=>request('/api/archive'+query,user,data,status)
const hands=async(user,id,after=0)=>(await archive(user,'?id='+id+'&after='+after)).hands
async function signedIn() {
  const user=identity()
  const {owner}=await archive(user,'?account=1')
  if(owner) return {...user,owner}
  const local={...user,uid:'local_seedy',email:'seedy@sites.test',cookie:true}
  const account=await archive(local,'?account=1')
  assert.ok(account.owner,'Neither local identity headers nor the Vite sign-in cookie worked')
  return {...local,owner:account.owner}
}

function localMatch(owner) {
  const now=Date.now()
  const key=randomUUID()
  const r=createRoom({...options,key,name:'单人练习'},now,true)
  command(r,{op:'add',key},now)
  const s=command(r,{op:'start',key,hand:0},now)
  const done=command(r,{op:'move',key,turn:s.turn,move:'fold'},now+1)
  const meta={id:s.matchId+'.'+s.me,me:s.me,seatName:'单人练习',local:true,
    startedAt:now,updatedAt:now+2,bb:s.bb,stack:s.stack,buyIn:s.stack,minutes:s.minutes,left:true}
  return {owner,meta,hands:[done.lastResult]}
}

scenario('anonymous visitors cannot list, read or upload personal matches',async()=>{
  const {owner}=await archive(null,'?account=1')
  assert.ok(!owner)
  const payload=localMatch('anonymous')
  await archive(null,'',undefined,401)
  await archive(null,'?id='+payload.meta.id,undefined,401)
  await archive(null,'',payload,401)
})

scenario('local AI imports are idempotent and only accept the signed-in owner',async()=>{
  const a=await signedIn()
  const data=localMatch(a.owner)
  const id=data.meta.id
  await archive(a,'',{...data,owner:'wrong-owner'},400)
  for(let n=0;n<2;n++) assert.equal((await archive(a,'',data)).saved,true)
  const items=(await archive(a)).items.filter(m=>m.id===id)
  assert.equal(items.length,1)
  assert.equal(items[0].id,id)
  assert.equal(items[0].local,true)
  assert.equal(items[0].count,1)
  assert.equal(items[0].played,1)
  assert.equal(items[0].net,-options.bb/2)
  assert.deepEqual(items[0].standings.map(p=>p.net).sort((a,b)=>a-b),[-10,10])
  assert.ok(items[0].standings.some(p=>p.name==='单人练习'&&p.net===-10))
  assert.deepEqual(await hands(a,id),data.hands)
  assert.deepEqual(await hands(a,id,1),[])
})

scenario('one account cannot read or overwrite another account’s private hands',async t=>{
  const a=await signedIn()
  if(a.cookie) return t.skip('Vite dev strips identity headers and supports only one account. Use the built Worker preview for isolation.')
  const b=await signedIn()
  assert.notEqual(a.owner,b.owner)
  const data=localMatch(a.owner)
  const id=data.meta.id
  await archive(a,'',data)
  await archive(b,'',data,400)
  assert.deepEqual((await archive(b,'?owner='+a.owner)).items,[])
  assert.deepEqual(await hands(b,id),[])
  // An identical table/seat id on another account must not replace either copy.
  const other=structuredClone(data)
  other.owner=b.owner
  other.hands[0].log.push({id:null,text:'另一账号的本地记录'})
  await archive(b,'',other)
  assert.deepEqual(await hands(b,id),other.hands)
  assert.deepEqual(await hands(a,id),data.hands)
})

for (const leaveDuringHand of [false,true]) {
  scenario('settled hands survive '+(leaveDuringHand?'a player leaving mid-hand':'normal departure')+' and an empty table',async()=>{
    const a=await signedIn(),b=await signedIn()
    let room
    async function table(user,op,params={},status=200) {
      const data=await request('/api/table',user,{room,op,key:user.key,...params},status)
      const wire=JSON.stringify(data)
      for(const u of [a,b]) for(const value of [u.uid,u.email,u.owner,u.key]) {
        assert.ok(!wire.includes(value),'Private account or seat credentials escaped in '+op)
      }
      return data
    }
    const created=await table(a,'create',{name:'房主',...options})
    room=created.room
    const guest=await table(b,'join',{name:'来客'})
    const start=await table(a,'start',{hand:0})
    assert.equal(start.game.actor,created.me)
    await table(a,'pause',{hand:start.hand,enabled:true})
    if (leaveDuringHand) await table(a,'leave')
    else await table(a,'move',{move:'fold',turn:start.turn})
    const done=await table(b,'sync')
    assert.equal(done.game.street,'done')
    assert.ok(done.lastResult.players.every(p=>p.cards.length===0))
    const history=await table(b,'history',{matchId:start.matchId,after:0})
    assert.deepEqual(history.hands,[done.lastResult])
    const hostId=start.matchId+'.'+created.me, guestId=start.matchId+'.'+guest.me
    assert.deepEqual(await hands(a,hostId),history.hands)
    assert.deepEqual(await hands(b,guestId),history.hands)
    if(!leaveDuringHand) await table(a,'leave')
    await table(b,'leave')
    await table(b,'sync',{},400)
    const preview=await table(b,'resume')
    assert.equal(preview.unseated,true)
    assert.equal(preview.returning.matchId,start.matchId)
    assert.equal(preview.returning.net,10)
    for (const [user,id,other,net] of [[a,hostId,guestId,-10],[b,guestId,hostId,10]]) {
      const items=(await archive(user)).items.filter(m=>m.id===id)
      assert.equal(items.length,1)
      assert.equal(items[0].id,id)
      assert.equal(items[0].local,false)
      assert.equal(items[0].count,1)
      assert.equal(items[0].played,1)
      assert.equal(items[0].net,net)
      assert.deepEqual(await hands(user,id),history.hands)
      // In dev, the two independent seat keys belong to one simulated account.
      if(a.cookie) assert.deepEqual(await hands(user,other),history.hands)
      else assert.deepEqual(await hands(user,other),[])
    }
  })
}
