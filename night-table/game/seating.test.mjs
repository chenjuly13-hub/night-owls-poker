import test from 'node:test'
import assert from 'node:assert/strict'
import {createRoom,command,tick,view} from './room.mjs'

const config={key:'A',name:'甲',bb:20,stack:2000,level:'normal'}
const member=(s,id=s.me)=>s.seats.find(m=>m.id===id)
const join=(r,key,seatIndex)=>command(r,{op:'join',name:key,key,seatIndex})
const stand=(r,key)=>command(r,{op:'observe',key,enabled:true})
const sit=(r,key,seatIndex)=>command(r,{op:'observe',key,enabled:false,seatIndex})
const start=r=>command(r,{op:'start',key:'A',hand:0})
const move=(r,key,move)=>command(r,{op:'move',key,turn:r.turn,move,amount:config.stack})

test('only eight fixed chairs, even when spectators race for the same space',()=>{
  const r=createRoom(config)
  for(const key of 'BCDEFGH')join(r,key)
  const seats=r.seats.map(m=>m.seatIndex)
  assert.deepEqual([...seats].sort(),[0,1,2,3,4,5,6,7])
  assert.throws(()=>sit(r,'A',seats[1]),/先站起/)
  const watching=stand(r,'A')
  assert.equal(member(watching).seatIndex,null)
  assert.equal(member(watching).lastSeatIndex,0)
  assert.equal(watching.host,watching.me)
  const arrival=join(r,'I')
  assert.equal(member(arrival).seatIndex,0)
  assert.equal(arrival.seats.length,9)
  assert.deepEqual(r.seats.slice(1,8).map(p=>p.seatIndex),seats.slice(1))
  assert.throws(()=>sit(r,'A',0),/已有人/)
  assert.throws(()=>sit(r,'A'),/已满/)
  stand(r,'D')
  for(const index of [-1,8,1.5,'2',false,null]){
    assert.throws(()=>sit(r,'A',index),/编号无效/)
    assert.equal(member(r,r.host).seatIndex,null)
  }
  const back=sit(r,'A',seats[3])
  assert.equal(back.me,watching.me)
  assert.equal(member(back).seatIndex,seats[3])
  assert.throws(()=>sit(r,'D',seats[3]),/已有人/)
  const dealt=start(r)
  assert.deepEqual(dealt.game.players.map(p=>member(dealt,p.id).seatIndex),[0,1,2,3,4,5,6,7])
})

test('a mid-hand seat change keeps the queued fold, balance and identity, never transferring cards',()=>{
  const r=createRoom(config)
  const b=join(r,'B',3).me
  join(r,'C',6)
  const old=start(r)
  const before=member(old,b)
  const watching=stand(r,'B')
  assert.equal(watching.game.actor,old.me)
  assert.equal(member(watching).seatIndex,null)
  const replacement=join(r,'D',3)
  assert.ok(replacement.game.players.every(p=>p.cards.length===0))
  assert.ok(!replacement.game.players.some(p=>p.id===replacement.me))
  const moved=sit(r,'B',5)
  assert.equal(moved.me,b)
  assert.equal(member(moved).waitingNext,true)
  assert.equal(member(moved).seatIndex,5)
  for(const field of ['name','stack','buyIn','played','net'])assert.equal(member(moved)[field],before[field])
  assert.equal(moved.legal,null)
  assert.equal(moved.until,old.until)
  assert.equal(moved.turn,old.turn)
  assert.ok(moved.game.players.every(p=>p.cards.length===0))
  assert.throws(()=>move(r,'B','call'))
  assert.throws(()=>command(r,{key:'B',op:'showCards',mask:3,hand:1,matchId:r.matchId}))
  const folded=move(r,'A','call')
  assert.equal(folded.game.players.find(p=>p.id===b).folded,true)
  const done=move(r,'C','fold')
  assert.equal(member(done,b).net,-10)
  assert.equal(member(done,b).played,1)
  assert.equal(member(done,replacement.me).net,0)
  tick(r,done.nextAt)
  const next=view(r,b,done.nextAt)
  assert.equal(next.hand,2)
  assert.equal(member(next).waitingNext,false)
  assert.equal(member(next).seatIndex,5)
  assert.equal(member(next).net,-10)
  assert.equal(next.game.players.filter(p=>p.id===b&&p.cards.length===2).length,1)
  assert.equal(next.game.players.length,4)
})

test('button moves clockwise from its former chair when the dealer changes seats',()=>{
  const r=createRoom(config,Date.now(),true)
  const dealer=join(r,'B',2).me
  const c=join(r,'C',4).me
  join(r,'D',6)
  assert.equal(start(r).game.button,dealer)
  stand(r,'A')
  sit(r,'A',7)
  stand(r,'B')
  sit(r,'B',5)
  const done=move(r,'C','fold')
  assert.equal(done.game.button,dealer)
  tick(r,done.nextAt)
  assert.equal(r.game.button,c)
  assert.deepEqual(r.game.players.map(p=>member(r,p.id).seatIndex),[4,5,6,7])
})

test('live all-in belongs to its original player despite chair changes, and rebuy is atomic',()=>{
  const r=createRoom(config)
  join(r,'B')
  start(r)
  r.game.players[0].cards=['As','Ad']
  r.game.players[1].cards=['Ks','Kh']
  r.game.deck=['9h','8d','5s','Tc','2d','3d','4s','6d']
  move(r,'A','raise')
  stand(r,'A')
  const guest=join(r,'C',0)
  assert.ok(guest.game.players.every(p=>p.cards.length===0))
  const reseated=sit(r,'A',1)
  assert.deepEqual(reseated.game.players.find(p=>p.id===r.host).cards,['As','Ad'])
  const done=move(r,'B','call')
  assert.equal(done.game.payouts[0].id,r.host)
  assert.equal(member(done,r.host).seatIndex,1)
  assert.equal(member(done,r.host).net,2000)
  assert.equal(member(done,guest.me).net,0)
  stand(r,'B')
  const rebuy={op:'rebuy',key:'B',matchId:r.matchId}
  assert.throws(()=>command(r,{...rebuy,seatIndex:1}),/已有人/)
  assert.equal(member(r,done.me).buyIn,member(done).buyIn)
  const funded=command(r,{...rebuy,seatIndex:6})
  assert.equal(member(funded).seatIndex,6)
  assert.equal(member(funded).net,-2000)
  assert.equal(member(funded).buyIn,4000)
})

test('pre-upgrade rooms gain fixed seats without changing the ongoing game',()=>{
  const r=createRoom(config)
  for(const key of 'BCD')join(r,key)
  stand(r,'D')
  start(r)
  delete r.shortDeck
  delete r.game.shortDeck
  delete r.buttonSeat
  for(const s of r.seats){delete s.seatIndex;delete s.lastSeatIndex}
  const clone=JSON.parse(JSON.stringify(r))
  const migrated=command(clone,{op:'sync',key:'A'})
  assert.equal(migrated.shortDeck,false)
  assert.equal(migrated.game.shortDeck,false)
  assert.equal(migrated.turn,r.turn)
  assert.equal(migrated.until,r.until)
  assert.deepEqual(clone.game,r.game)
  assert.deepEqual(migrated.seats.map(s=>s.seatIndex),[0,2,4,null])
  assert.equal(member(sit(clone,'D')).seatIndex,6)
})

for(const local of [false,true]){
  test((local?'local':'online')+' short deck survives result evaluation and redealing',()=>{
    const r=createRoom({...config,shortDeck:true},Date.now(),local)
    assert.equal(view(r,r.host).shortDeck,true)
    assert.equal(command(r,{op:'join',key:'B',name:'客人',shortDeck:false}).shortDeck,true)
    const s=start(r)
    assert.equal(s.game.shortDeck,true)
    assert.equal(r.game.deck.length,32)
    assert.ok([...r.game.deck,...r.game.players.flatMap(p=>p.cards)].every(c=>!'2345'.includes(c[0])))
    r.game.players[0].cards=['As','6h']
    r.game.players[1].cards=['Ks','Kc']
    r.game.deck=['Qh','8d','Js','Tc','9d','8s','7h','Qc']
    move(r,'A','raise')
    const done=move(r,'B','call')
    assert.equal(done.lastResult.shortDeck,true)
    assert.equal(done.lastResult.players[0].handName,'顺子')
    assert.equal(done.lastResult.players[0].won,4000)
    const funded=command(r,{op:'rebuy',key:'B',matchId:r.matchId})
    tick(r,funded.nextAt)
    assert.equal(r.hand,2)
    assert.equal(r.game.shortDeck,true)
    assert.equal(r.game.deck.length,32)
  })
}

test('changing seats during settlement keeps the participant’s hole cards and reveal permission',()=>{
  const r=createRoom(config)
  const b=join(r,'B',3).me
  start(r)
  const late=join(r,'C',6)
  assert.equal(member(late).waitingNext,true)
  const done=move(r,'A','fold')
  assert.equal(done.game.street,'done')
  stand(r,'B')
  const moved=sit(r,'B',5)
  assert.equal(member(moved,b).waitingNext,false)
  assert.equal(moved.game.players.find(p=>p.id===b).cards.length,2)
  const shown=command(r,{op:'showCards',key:'B',hand:1,matchId:r.matchId,mask:1})
  assert.equal(shown.game.players.find(p=>p.id===b).shownCards.length,1)
  stand(r,'C')
  assert.equal(member(sit(r,'C',7),late.me).waitingNext,true)
})

test('leaving on your own turn settles the current hand and updates lastResult',()=>{
  const r=createRoom(config)
  const bId=join(r,'B').me
  r.seats.find(p=>p.id===bId).owner='b-owner'
  start(r)
  const first=move(r,'A','fold')
  tick(r,first.nextAt)
  assert.equal(r.hand,2)
  assert.equal(r.game.actor,bId)
  const left=command(r,{op:'leave',key:'B'},first.nextAt+10)
  assert.equal(left.left,true)
  assert.equal(r.game.street,'done')
  assert.equal(r.lastResult.hand,2)
  assert.equal(r.lastResult.players.find(p=>p.id===bId).folded,true)
  assert.equal(r.lastResult.players.find(p=>p.id===bId).net,-10)
  assert.equal(r.departed.find(p=>p.id===bId).played,2)
  assert.equal(r.departed.find(p=>p.id===bId).net,0)
  assert.equal(view(r,r.host,first.nextAt+10).seats[0].net,0)
  assert.equal(view(r,r.host,first.nextAt+10).seats[0].wins,1)
})
