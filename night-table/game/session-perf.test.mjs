import test from 'node:test'
import assert from 'node:assert/strict'
import {command,createRoom} from './room.mjs'
import {unchangedPoll,pollDelay,retryDelay} from '../app/session.js'
import {storeChanges} from '../app/journal.js'

test('idle online polls skip paints, but chat, seats, pauses and clock corrections still reach the table',()=>{
  const room=createRoom({key:'host',name:'庄',bb:20,stack:2000,level:'hard'},1000)
  command(room,{op:'add',key:'host'},1000)
  const s=command(room,{op:'start',key:'host',hand:0},1000)
  s.received=1090
  const next=JSON.parse(JSON.stringify(command(room,{op:'sync',key:'host'},1560)))
  assert.equal(unchangedPoll(s,next,1660),true)
  assert.equal(unchangedPoll(s,next,3100),false)
  const reordered={...Object.fromEntries(Object.entries(next).reverse()),now:next.now+120}
  assert.equal(unchangedPoll(s,reordered,1780),true)
  for(const patch of [{turn:s.turn+1},{paused:true},{host:'other'},{agentView:true},{ended:true},
    {game:{...next.game,board:['Ah','Ks','Qc']}},{seats:next.seats.map(p=>({...p,offline:true}))},{extra:undefined}]){
    if('extra' in patch) assert.equal(unchangedPoll(s,{...next,...patch},1660),true)
    else assert.equal(unchangedPoll(s,{...next,...patch},1660),false)
  }
  assert.equal(unchangedPoll(s,{...next,sig:'different'},1660),true)
  assert.equal(unchangedPoll(s,{...next,extra:1},1660),false)
  const chat=command(room,{op:'chat',text:'👍',key:'host'},1650)
  assert.equal(unchangedPoll(s,chat,1740),false)
})

test('network failure polling backs off exponentially up to 15 seconds',()=>{
  assert.deepEqual([0,1,2,3,4,5,9].map(retryDelay),[1200,2400,4800,9600,15000,15000,15000])
})

test('a skipped paint keeps polling at normal speed or just after the next deadline',()=>{
  const active={game:{actor:'a'},now:1000}
  assert.equal(pollDelay({...active,until:0}),560)
  assert.equal(pollDelay({...active,until:1460}),468)
  assert.equal(pollDelay({...active,until:1010}),60)
  assert.equal(pollDelay({now:1000,nextAt:1500}),508)
  assert.equal(pollDelay({now:1500,nextAt:1500}),0)
  assert.equal(pollDelay({now:2000,endsAt:1800,ended:true}),1400)
})

test('journal sends only new hands, retries failed writes and retains corrections and closing metadata',async()=>{
  const entry={account:{owner:'a'}},writes=[]
  const save=(hands,extra={})=>storeChanges(entry,{hands,...extra},(row,account)=>{
    assert.equal(account.owner,'a')
    writes.push(row)
  })
  const a={hand:1},b={hand:2},c={hand:3},fixed={hand:2,net:20}
  await save([b])
  await assert.rejects(storeChanges(entry,{hands:[b,c]},async()=>{throw Error('storage failed')}))
  await save([a,b,c])
  await save([a,fixed,c])
  await save([a,fixed,c],{left:true})
  assert.deepEqual(writes,[{hands:[b]},{hands:[a,c]},{hands:[fixed]},{hands:[],left:true}])
})
