import test from 'node:test'
import assert from 'node:assert/strict'
import { command, createRoom, tick, view } from './room.mjs'

const options={key:'A',name:'甲',bb:20,stack:2000,level:'normal'}
const join=(r,key)=>command(r,{op:'join',key,name:key},1000)
const start=r=>command(r,{op:'start',key:'A',hand:r.hand},1000)
const show=(r,key,mask,extra={})=>command(r,{op:'showCards',key,matchId:r.matchId,hand:r.hand,mask,...extra},1200)
const read=(r,id)=>view(r,id,1200)
const player=(state,id)=>state.game.players.find(p=>p.id===id)
function act(r,move){
  const {key}=r.seats.find(s=>s.id===r.game.actor)
  return command(r,{op:'move',key,move,turn:r.turn},1200)
}
function table(){
  const r=createRoom(options,1000)
  const b=join(r,'B').me, c=join(r,'C').me
  start(r)
  const watcher=join(r,'D').me
  return {r,a:r.host,b,c,watcher}
}

test('private choices can change before and after folding, without changing actions or deadlines',()=>{
  const {r,a,b,c,watcher}=table()
  const initial=read(r,a)
  const others=[b,c,watcher].map(id=>read(r,id))
  const selected=show(r,'A',1)
  assert.equal(player(selected,a).showMask,1)
  assert.equal(player(selected,a).shownCards,undefined)
  assert.deepEqual(selected.legal,initial.legal)
  assert.equal(player(show(r,'A',3),a).showMask,3)
  assert.deepEqual([b,c,watcher].map(id=>read(r,id)),others)
  assert.deepEqual(show(r,'A',0),initial)
  act(r,'fold')
  const afterFold=read(r,b)
  const chosen=show(r,'A',2)
  assert.equal(player(chosen,a).folded,true)
  assert.equal(player(chosen,a).showMask,2)
  assert.deepEqual(read(r,b),afterFold)
  // Simulate the persisted room read by the next online request.
  const saved=JSON.parse(JSON.stringify(r))
  assert.deepEqual(read(saved,a),chosen)
  const [left,right]=player(chosen,a).cards
  const done=act(saved,'fold')
  assert.equal(done.game.showdown,false)
  for(const id of [b,c,watcher]){
    const state=read(saved,id)
    const p=player(state,a)
    assert.deepEqual(p.cards,[])
    assert.equal(p.showMask,2)
    assert.deepEqual(p.shownCards,[{index:1,card:right}])
    assert.ok(!JSON.stringify(state).includes(JSON.stringify(left)))
  }
  assert.ok(done.lastResult.players.every(p=>!p.cards.length&&!p.showMask&&!p.shownCards))
})

test('winner can reveal after an uncontested hand, but cannot hide public cards or alter the result',()=>{
  const {r,a,c,watcher}=table()
  act(r,'fold')
  act(r,'fold')
  const original=structuredClone(r)
  const [left,right]=player(read(r,c),c).cards
  show(r,'C',1)
  assert.deepEqual(player(read(r,a),c).shownCards,[{index:0,card:left}])
  for(const mask of [0,2])assert.throws(()=>show(r,'C',mask),/不能收回/)
  show(r,'C',1)
  show(r,'C',3)
  assert.throws(()=>show(r,'C',1),/不能收回/)
  const p=player(read(r,watcher),c)
  assert.deepEqual(p.cards,[])
  assert.deepEqual(p.shownCards,[{index:0,card:left},{index:1,card:right}])
  original.game.players.find(p=>p.id===c).showMask=3
  original.game.showUntil=1200+6000
  original.nextAt=original.lastResult.at+950+6000
  assert.deepEqual(r,original)
  tick(r,r.nextAt)
  assert.equal(r.hand,2)
  assert.deepEqual(r.lastResult,original.lastResult)
  assert.throws(()=>show(r,'C',3,{hand:1}),/牌局已变化/)
  assert.ok(read(r,c).game.players.every(p=>!p.showMask&&!p.shownCards))
})

test('a late second reveal survives pause and resume without moving settlement or resetting for retries',()=>{
  const {r}=table()
  show(r,'A',1)
  act(r,'fold')
  const done=act(r,'fold')
  const base=done.lastResult.at
  assert.equal(done.nextAt,base+950+6000)
  const at=(op,ms,details)=>command(r,{op,key:'A',hand:1,matchId:r.matchId,...details},base+ms)
  at('pause',4000,{enabled:true})
  assert.equal(at('showCards',6000,{mask:3}).nextAt,0)
  assert.equal(at('pause',7000,{enabled:false}).nextAt,base+12000)
  const same=at('showCards',10000,{mask:3})
  assert.equal(same.nextAt,base+12000)
  assert.deepEqual(same.lastResult,done.lastResult)
  assert.throws(()=>at('start',11999),/结算展示/)
  tick(r,base+11999)
  assert.equal(r.hand,1)
  tick(r,base+12000)
  assert.equal(r.hand,2)
  assert.equal(r.game.showUntil,undefined)
})

test('cancelled choices and automatic showdowns do not delay the next deal',()=>{
  const {r}=table()
  show(r,'A',3)
  show(r,'A',0)
  act(r,'fold')
  show(r,'B',1)
  while(r.game.actor)act(r,read(r,r.game.actor).legal.call?'call':'check')
  assert.equal(r.nextAt,r.lastResult.at+1950+950+3000)
})

test('automatic showdown still exposes both live hands and only the chosen folded card',()=>{
  const {r,a,b,c,watcher}=table()
  const [left,right]=player(read(r,a),a).cards
  act(r,'fold')
  show(r,'A',1)
  show(r,'B',2)
  while(r.game.actor)act(r,read(r,r.game.actor).legal.call?'call':'check')
  const state=read(r,watcher)
  assert.equal(state.game.showdown,true)
  assert.equal(state.nextAt,state.lastResult.at+1950+950+6000)
  assert.deepEqual(player(state,a).cards,[])
  assert.deepEqual(player(state,a).shownCards,[{index:0,card:left}])
  assert.ok(!JSON.stringify(state).includes(JSON.stringify(right)))
  assert.deepEqual(state.lastResult.players.find(p=>p.id===a).cards,[])
  for(const id of [b,c]){
    const p=player(state,id)
    assert.equal(p.cards.length,2)
    assert.deepEqual(p.cards,state.lastResult.players.find(x=>x.id===id).cards)
    assert.equal(p.shownCards,undefined)
  }
  assert.throws(()=>show(r,'B',0),/自动摊牌/)
  show(r,'A',3)
  assert.equal(player(read(r,b),a).shownCards.length,2)
  assert.deepEqual(read(r,b).lastResult,state.lastResult)
})

test('local play accepts a voluntary reveal but never allows the bot to be targeted',()=>{
  const r=createRoom(options,1000,true)
  const bot=command(r,{op:'add',key:'A'},1000).seats.find(s=>s.bot).id
  start(r)
  assert.throws(()=>show(r,null,3),/未入座/)
  const chosen=show(r,'A',1,{id:bot})
  assert.equal(player(chosen,bot).showMask,undefined)
  assert.equal(player(chosen,r.host).showMask,1)
  const first=player(chosen,r.host).cards[0]
  const done=act(r,'fold')
  assert.deepEqual(player(done,r.host).shownCards,[{index:0,card:first}])
  assert.deepEqual(player(done,bot).cards,[])
  assert.deepEqual(player(read(r,bot),r.host).cards,[])
  assert.equal(player(show(r,'A',3),r.host).shownCards.length,2)
  tick(r,done.nextAt)
  assert.equal(player(read(r,r.host),r.host).showMask,undefined)
})

test('invalid masks, stale hands, undealt seats and former occupants cannot change selections',()=>{
  assert.throws(()=>show(createRoom(options,1000),'A',1),/牌局已变化/)
  const {r,a,b}=table()
  const before=structuredClone(r)
  for(const mask of [null,false,undefined,{},'1',1.5,-1,4,NaN,Infinity]){
    assert.throws(()=>show(r,'A',mask),/请选择/)
  }
  for(const stale of [{matchId:'old'},{matchId:undefined},{hand:0},{hand:'1'}]){
    assert.throws(()=>show(r,'A',3,stale),/牌局已变化/)
  }
  assert.throws(()=>show(r,'D',3,{id:a}),/没有你的底牌/)
  assert.throws(()=>show(r,'unknown',3,{id:a}),/未入座/)
  assert.deepEqual(r,before)
  const state=show(r,'B',2,{id:a})
  assert.equal(player(state,b).showMask,2)
  assert.equal(player(read(r,a),a).showMask,undefined)
  command(r,{op:'leave',key:'B'},1250)
  assert.throws(()=>show(r,'B',3),/已离开/)
})
