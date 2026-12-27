import test from 'node:test'
import assert from 'node:assert/strict'
import { createRoom, command, tick, view, botDelay } from './room.mjs'

const T = 1_780_000_000_000
const owner = {key:'owner', name:'房主', level:'normal', bb:20, stack:2000}
const host = (r, op, now, args={}) => command(r, {op, key:owner.key, ...args}, now)
const start = (r, now=T) => host(r, 'start', now, {hand:r.hand})
const move = (r, now, action) => host(r, 'move', now, {turn:r.turn, move:action})
const see = (r, now) => view(r, r.host, now)
function headsUp(settings={}, agent=false) {
  const r=createRoom({...owner,...settings},T)
  command(r,{op:'join', key:'guest', name:'客人', agent},T)
  return r
}

test('minutes defaults to unlimited, accepts 0–720 whole minutes and starts only at first deal', () => {
  for (const minutes of [-1, 1.5, 721, '15', NaN]) {
    assert.throws(()=>createRoom({...owner,minutes},T))
  }
  for (const settings of [{},{minutes:0},{minutes:1},{minutes:37},{minutes:720}]) {
    const r=headsUp(settings)
    const first=T+120_000
    tick(r,first-1)
    const lobby=see(r,first-1)
    assert.equal(lobby.hand,0)
    assert.ok(!lobby.endsAt && !lobby.ended)
    const s=start(r,first)
    const duration=(settings.minutes??0)*60_000
    assert.equal(s.endsAt || 0, duration ? first+duration : 0)
    assert.equal(s.ended,false)
    if (!duration) assert.equal(see(r,first+721*60_000).ended,false)
  }
})

test('fold leaves the result visible for three seconds after payout and simultaneous polls deal only once', () => {
  const r=headsUp({minutes:10})
  const first=start(r)
  const done=move(r,T+1000,'fold')
  assert.equal(done.game.street,'done')
  const next=done.nextAt
  assert.equal(next,done.now+950+3000)
  tick(r,next-1)
  assert.equal(r.hand,1)
  assert.equal(r.game.street,'done')
  tick(r,next)
  const second=see(r,next)
  assert.equal(second.hand,2)
  assert.deepEqual(second.lastResult,done.lastResult)
  assert.equal(second.game.street,'preflop')
  assert.equal(second.endsAt,first.endsAt)
  assert.ok(!second.nextAt)
  tick(r,next)
  tick(r,next+1)
  assert.equal(r.hand,2)
  assert.equal(r.turn,second.turn)
})

test('a session expiring during play settles the current hand before ending', () => {
  const r=headsUp({minutes:1},true)
  const first=start(r)
  const pending=move(r,T+1000,'call')
  tick(r,first.endsAt)
  const current=see(r,first.endsAt)
  assert.equal(current.ended,false)
  assert.equal(current.turn,pending.turn)
  const done=command(r,{op:'move',key:'guest',turn:current.turn,move:'fold'},first.endsAt+1)
  assert.equal(done.game.street,'done')
  assert.ok(done.game.payouts.length)
  assert.equal(done.ended,true)
  assert.ok(!done.nextAt)
  tick(r,first.endsAt+120_000)
  assert.equal(r.hand,1)
  assert.equal(see(r,first.endsAt+120_000).ended,true)
  assert.throws(()=>start(r,first.endsAt+120_001))
})

test('a delayed poll after expiry must not deal a scheduled hand', () => {
  const r=headsUp({minutes:1})
  start(r)
  const done=move(r,T+200,'fold')
  assert.equal(done.nextAt,done.now+950+3000)
  assert.ok(done.nextAt<done.endsAt)
  tick(r,done.endsAt)
  const final=see(r,done.endsAt)
  assert.equal(final.hand,1)
  assert.equal(final.ended,true)
  assert.ok(!final.nextAt)
})

test('bot delay stays in 1–30 seconds, with 90% no longer than 10 seconds', () => {
  // A deterministic grid avoids occasionally missing the threshold due to sampling noise.
  const n=10_000
  let quick=0
  const delays=new Set()
  for (let i=0;i<n;i++) {
    const delay=botDelay(()=>i/(n-1)*(1-Number.EPSILON))
    assert.ok(Number.isInteger(delay) && delay>=1000 && delay<=30000)
    if (delay<=10000) quick++
    delays.add(delay)
  }
  assert.equal(quick,n*.9)
  assert.equal(botDelay(()=>0),1000)
  assert.equal(botDelay(()=>1-Number.EPSILON),30000)
  assert.ok(delays.size>1)
})

test('an agent facing a raise has no deadline, but explicit leave releases the turn', () => {
  const r=headsUp({},true)
  start(r)
  const s=host(r,'move',T+100,{turn:r.turn,move:'raise',amount:100})
  assert.equal(s.until,0)
  assert.equal(s.game.actor,r.seats.find(p=>p.agent).id)
  const late=T+600_000
  tick(r,late)
  assert.equal(r.turn,s.turn)
  assert.equal(r.game.actor,s.game.actor)
  assert.equal(r.game.street,'preflop')
  command(r,{op:'leave',key:'guest'},late+1)
  tick(r,late+2)
  assert.equal(r.game.street,'done')
  assert.equal(r.game.payouts[0].id,r.host)
  assert.ok(!r.seats.some(p=>p.id===s.game.actor))
})

test('host controls the first clock and pauses; a guest can renew once without clearing results',()=>{
  const r=headsUp()
  assert.throws(()=>command(r,{op:'duration',key:'guest',minutes:10},T))
  host(r,'duration',T,{minutes:1})
  const first=start(r)
  assert.equal(first.endsAt,T+60000)
  assert.throws(()=>host(r,'duration',T,{minutes:5}))
  assert.throws(()=>command(r,{op:'pause',key:'guest',hand:1,enabled:true},T))
  host(r,'pause',T,{hand:1,enabled:true})
  assert.equal(move(r,T+100,'fold').nextAt,0)
  tick(r,T+10000)
  assert.equal(r.hand,1)
  const resume=host(r,'pause',T+11000,{hand:1,enabled:false})
  assert.equal(resume.hand,2)
  assert.equal(resume.game.street,'preflop')
  host(r,'pause',T+12000,{hand:2,enabled:true})
  const settled=command(r,{op:'move',key:'guest',turn:resume.turn,move:'fold'},T+13000)
  const request={op:'restart',key:'guest',hand:2,minutes:5}
  assert.throws(()=>command(r,request,T+59000),/尚未结束/)
  tick(r,T+60000)
  assert.equal(see(r,T+60000).ended,true)
  host(r,'sync',T+60000)
  const fresh=command(r,request,T+61000)
  assert.notEqual(fresh.host,fresh.me)
  assert.equal(fresh.matchId,first.matchId)
  assert.equal(fresh.startedAt,first.startedAt)
  assert.deepEqual(fresh.lastResult,settled.lastResult)
  assert.equal(fresh.round,3)
  assert.equal(fresh.hand,3)
  assert.equal(fresh.minutes,1)
  assert.equal(fresh.endsAt,T+121000)
  assert.equal(fresh.restartAt,0)
  for(const p of fresh.seats){
    const previous=settled.seats.find(x=>x.id===p.id)
    assert.equal(p.stack+fresh.game.players.find(x=>x.id===p.id).bet,previous.stack)
    for(const field of ['net','buyIn','wins','played'])assert.equal(p[field],previous[field])
  }
  assert.equal(fresh.paused,false)
  assert.ok(fresh.turn>first.turn)
  const duplicate=host(r,'restart',T+61500,{hand:2})
  assert.equal(duplicate.hand,3)
  assert.equal(duplicate.turn,fresh.turn)
  assert.equal(duplicate.endsAt,fresh.endsAt)
  assert.throws(()=>host(r,'move',T+62000,{turn:first.turn,move:'fold'}))
})

test('the last hand and late voluntary reveals keep the full display window before a renewal',()=>{
  const r=headsUp({minutes:1})
  const first=start(r)
  const end=first.endsAt
  const done=move(r,end+1,'fold')
  assert.ok(done.ended)
  assert.equal(done.restartAt,end+1+950+3000)
  const show=host(r,'showCards',done.restartAt-1,{hand:1,matchId:r.matchId,mask:3})
  assert.equal(show.restartAt,done.restartAt-1+6000)
  assert.throws(()=>host(r,'restart',show.restartAt-1,{hand:1}),/结算展示/)
  const resumed=host(r,'restart',show.restartAt,{hand:1})
  assert.equal(resumed.hand,2)
  assert.equal(resumed.endsAt,show.restartAt+60000)
  assert.deepEqual(resumed.seats.map(p=>p.net),[-10,10])
})

test('spectators stay out, short tables wait and agents cannot start a timed extension',()=>{
  const r=headsUp({minutes:1},true)
  const first=start(r)
  const done=move(r,T+100,'fold')
  const end=first.endsAt
  const request={op:'restart',hand:done.hand}
  assert.throws(()=>command(r,{...request,key:'guest'},end),/真人/)
  host(r,'observe',end,{enabled:true})
  assert.throws(()=>host(r,'restart',end,request),/至少需要/)
  assert.equal(r.hand,1)
  assert.equal(r.endsAt,end)
  assert.equal(r.restartedFrom,undefined)
  const late=command(r,{op:'join',key:'late',name:'迟到'},end+1)
  const resumed=command(r,{...request,key:'late'},end+2)
  assert.equal(resumed.game.players.length,2)
  assert.ok(resumed.game.players.some(p=>p.id===late.me))
  assert.ok(!resumed.game.players.some(p=>p.id===first.host))
  assert.ok(resumed.seats.find(p=>p.id===first.host).sittingOut)
})

test('an expired local game can choose a different duration and keeps its original ledger',()=>{
  const r=createRoom({...owner,minutes:1},T,true)
  host(r,'add',T)
  const first=start(r)
  const done=move(r,T+1,'fold')
  assert.throws(()=>host(r,'restart',first.endsAt,{hand:1,minutes:-1}))
  const resumed=host(r,'restart',first.endsAt,{hand:1,minutes:0})
  assert.equal(resumed.minutes,0)
  assert.equal(resumed.endsAt,0)
  assert.equal(resumed.matchId,done.matchId)
  assert.equal(resumed.ended,false)
  assert.deepEqual(resumed.seats.map(p=>p.net),[-10,10])
  assert.deepEqual(resumed.seats.map(p=>p.played),[1,1])
  assert.equal(resumed.game.players[0].stack+resumed.game.players[0].bet,1990)
})

test('explicit host action is required to remove a disconnected agent mid-hand',()=>{
  const r=headsUp({},true)
  start(r)
  const s=host(r,'move',T+100,{turn:r.turn,move:'raise',amount:100})
  const args={turn:s.turn,id:s.game.actor}
  assert.throws(()=>host(r,'disconnect',T+30000,args))
  tick(r,T+300000)
  assert.equal(r.turn,s.turn)
  const after=host(r,'disconnect',T+300001,args)
  assert.equal(after.game.street,'done')
  assert.equal(after.seats.length,1)
  assert.equal(after.nextAt,0)
  tick(r,T+340000)
  assert.equal(r.hand,1)
})

test('disconnect removes an offline agent cleanly and folds even when a free check exists',()=>{
  const r=headsUp({},true)
  const second=command(r,{op:'join',key:'guest2',name:'客二',agent:true},T)
  start(r)
  move(r,T+100,'call')
  const bbTurn=command(r,{op:'move',key:'guest',turn:r.turn,move:'call'},T+200)
  assert.equal(bbTurn.game.actor,second.me)
  assert.equal(legalCall(bbTurn),0)
  const after=host(r,'disconnect',T+41000,{turn:bbTurn.turn,id:second.me})
  assert.equal(after.game.street,'flop')
  assert.equal(after.game.players.find(p=>p.id===second.me).folded,true)
  assert.ok(after.game.log.some(e=>e.id===second.me && e.kind==='fold'))
  assert.ok(!after.seats.some(p=>p.id===second.me))
  assert.throws(()=>command(r,{op:'sync',key:'guest2'},T+42000),/未入座/)
})

test('steady online sync polls throttle seen updates within three seconds without masking offline recovery',()=>{
  const r=headsUp({},false)
  const initial=JSON.stringify(r)
  command(r,{op:'sync',key:'guest'},T+560)
  assert.equal(JSON.stringify(r),initial)
  command(r,{op:'sync',key:'guest'},T+2999)
  assert.equal(JSON.stringify(r),initial)
  command(r,{op:'sync',key:'guest'},T+3000)
  assert.equal(r.seats.find(p=>p.key==='guest').seen,T+3000)
  const offlineView=view(r,r.host,T+44000)
  assert.equal(offlineView.seats.find(p=>p.name==='客人').offline,true)
  command(r,{op:'sync',key:'guest'},T+44000)
  assert.equal(r.seats.find(p=>p.key==='guest').seen,T+44000)
  assert.equal(view(r,r.host,T+44000).seats.find(p=>p.name==='客人').offline,false)
})
function legalCall(s){return s.game.price-s.game.players.find(p=>p.id===s.game.actor).bet}
