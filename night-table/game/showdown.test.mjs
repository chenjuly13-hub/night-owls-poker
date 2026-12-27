import {test} from 'node:test'
import assert from 'node:assert/strict'
import {bestFive} from './best-five.mjs'
import {evaluate,deal} from './rules.mjs'
import {command,createRoom,view,tick} from './room.mjs'
import {showdownClock,revealView} from './showdown.mjs'
import {motionPlan} from './motion.mjs'

function table(n){
  const r=createRoom({name:'A',key:'A',bb:20,level:'normal',stack:2000},0)
  for(const key of 'BCDEFGH'.slice(0,n-1))command(r,{op:'join',name:key,key},0)
  command(r,{op:'start',key:'A',hand:0},100)
  const step=(move,amount)=>{
    const key=r.seats.find(x=>x.id===r.game.actor).key
    command(r,{key,op:'move',turn:r.turn,move,amount},1000)
    return view(r,r.host,1000)
  }
  return {r,step}
}

for(const from of [0,3,4]){
  for(const seats of [2,3,8])test('all-in from '+from+' public cards, '+seats+' seats: no premature winners, late polls or early redeals',()=>{
    const {r,step}=table(seats)
    while(r.game.board.length<from){
      const s=view(r,r.game.actor,900)
      step(s.legal.call?'call':'check')
    }
    let before
    let s=step('raise',view(r,r.game.actor,1000).legal.max)
    while(s.game.actor){before=s;s=step('call')}
    const {flips,lead,award,land,still,deal:next}=showdownClock(s.game)
    assert.equal(flips.length,5-from)
    assert.ok(flips[0]>=1000)
    assert.ok(lead-flips.at(-1)>=1000&&award-lead>=750)
    assert.equal(next-still,3000)
    const track=motionPlan(before,s)
    assert.deepEqual(track.cues.filter(e=>e.kind==='flip').map(e=>e.time),flips)
    assert.ok(track.flights.filter(e=>e.kind==='award').every(e=>e.time>=award&&e.time+e.duration<=still))
    assert.equal(track.cues.filter(e=>e.kind==='allin').length,1)
    for(const [i,ms] of flips.entries()){
      const old=revealView(s,ms-1), v=revealView(s,ms)
      assert.equal(old.game.board.length,from+i)
      assert.equal(v.game.board.length,from+i+1)
      assert.equal(v.runout,true)
      assert.equal(v.lastResult,null)
      assert.deepEqual(v.game.payouts,[])
      assert.ok(v.seats.every(p=>p.net===0&&!p.canRebuy&&p.stack===0))
      assert.ok(v.game.players.every(p=>p.cards.length===2))
      assert.ok(v.game.log.every(e=>e.kind!=='payout'&&(e.kind!=='street'||e.count<=v.game.board.length)))
      const five=bestFive([...v.game.players[0].cards,...v.game.board])
      assert.equal(five.length,v.game.board.length>=3?5:0)
    }
    assert.equal(revealView(s,award-1).game.payouts.length,0)
    assert.equal(revealView(s,lead-1).leaders,null)
    assert.ok(revealView(s,lead).leaders.length>0)
    assert.equal(revealView(s,land-1).game.payouts.length,0)
    assert.equal(revealView(s,land),s)
    assert.equal(motionPlan(before,{...s,now:s.now+still}),null)
    for(const seat of r.seats)if(!seat.stack)command(r,{op:'rebuy',key:seat.key,matchId:r.matchId},s.now+still)
    const deadline=s.now+next
    command(r,{op:'pause',hand:1,key:'A',enabled:true},s.now+still)
    command(r,{op:'pause',hand:1,key:'A',enabled:false},s.now+still+1)
    assert.equal(r.nextAt,deadline)
    assert.throws(()=>command(r,{op:'start',key:'A',hand:1},deadline-1))
    tick(r,deadline-1)
    assert.equal(r.hand,1)
    tick(r,deadline)
    assert.equal(r.hand,2)
  })
}

for(const n of [2,3,8])test('checked river shows hands, highlights the best, then moves chips for '+n+' players',()=>{
  const {r,step}=table(n)
  let s=view(r,r.host,1000),before
  while(s.game.actor){
    before=s
    s=step(view(r,r.game.actor,1000).legal.call?'call':'check')
  }
  const {flips,lead,award,land}=showdownClock(s.game)
  assert.deepEqual(flips,[])
  assert.ok(lead>=1000&&award<=2000&&lead<award)
  const reveal=revealView(s,0)
  assert.equal(reveal.game.board.length,5)
  assert.ok(reveal.game.players.every(p=>p.cards.length===2))
  assert.equal(reveal.lastResult,null)
  assert.equal(revealView(s,lead-1).leaders,null)
  assert.deepEqual(revealView(s,lead).leaders.map(p=>p.id).sort(),s.game.payouts.map(p=>p.id).sort())
  const plan=motionPlan(before,s)
  const flights=plan.flights.filter(x=>x.kind==='award')
  assert.equal(flights[0].time*plan.scale,award)
  assert.equal(flights.at(-1).time+flights.at(-1).duration,land)
  assert.ok(revealView(s,land-1).seats.every(p=>p.stack===1980&&p.net===0))
  assert.equal(revealView(s,land),s)
})

test('a tie highlights both players without exposing a folded volunteer until the result',()=>{
  const {r,step}=table(3)
  const id=r.game.actor,key=r.seats.find(p=>p.id===id).key
  r.game.players.forEach((p,i)=>{p.cards=[(i+2)+'d',(i+2)+'s']})
  r.game.deck=['6c','Th','Jh','Qh','7c','Kh','8c','Ah'].reverse()
  command(r,{key,op:'showCards',hand:r.hand,matchId:r.matchId,mask:1},500)
  step('fold')
  let s=step('raise',2000)
  s=step('call')
  assert.deepEqual(s.game.board,['Th','Jh','Qh','Kh','Ah'])
  const {lead,land}=showdownClock(s.game)
  const preview=revealView(s,lead)
  assert.equal(preview.leaders.length,2)
  assert.ok(preview.leaders.every(x=>x.id!==id))
  const folded=v=>v.game.players.find(p=>p.id===id)
  assert.equal(folded(preview).shownCards,undefined)
  assert.equal(folded(revealView(s,land)).shownCards.length,1)
})

test('the best five are recalculated on every street, including a board-only royal flush',()=>{
  const cards=['9d','9c','Ts','Js','Qs','Ks','As']
  assert.deepEqual(bestFive(cards.slice(0,4)),[])
  assert.deepEqual(bestFive(cards.slice(0,5)).slice(0,2),['9d','9c'])
  assert.equal(evaluate(bestFive(cards.slice(0,6))).hand,'顺子')
  assert.deepEqual(bestFive(cards),['As','Ks','Qs','Js','Ts'])
  for(let i=0;i<80;i++){
    const g=deal([{id:'A',stack:150},{id:'B',stack:150}],'A',20)
    for(const count of [3,4,5]){
      const visible=[...g.players[0].cards,...g.deck.slice(0,count)]
      const picked=bestFive(visible)
      assert.equal(new Set(picked).size,5)
      assert.ok(picked.every(c=>visible.includes(c)))
      assert.equal(evaluate(picked).score,evaluate(visible).score)
    }
  }
})

test('chip and all-in cues carry only the actual incremental payment',()=>{
  const {r,step}=table(2)
  const start=view(r,r.host,100)
  const bet=step('raise',100)
  assert.equal(motionPlan(start,bet).cues.find(c=>c.kind==='bet').amount,90)
  const push=step('raise',2000)
  assert.equal(motionPlan(bet,push).cues.find(c=>c.kind==='allin').amount,1980)
  const done=step('call')
  assert.equal(motionPlan(push,done).cues.find(c=>c.kind==='allin').amount,1900)
})
