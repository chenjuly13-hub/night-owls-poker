import test from 'node:test'
import assert from 'node:assert/strict'
import { act, deal, legal } from './rules.mjs'
import { money, wagerOptions } from './wagers.mjs'

function state(game={}, legal={}, bb=20) {
  return {
    bb, me:'hero',
    game:{actor:'hero', bb:'seat-id', street:'preflop', pot:30, price:bb, ...game},
    legal:{canRaise:true, call:bb, min:bb*2, max:2000, ...legal}
  }
}
const labels = ['半池', '2/3 池', '满池', '全下']
const amounts = s => wagerOptions(s).map(o => o.amount)

test('preflop sizes include the call still owed, including in the blinds and after raises', () => {
  assert.deepEqual(amounts(state()), [45,53,70,2000])
  assert.deepEqual(amounts(state({}, {call:10})), [40,47,60,2000])
  assert.deepEqual(amounts(state({pot:100}, {call:0}, 50)), [100,117,150,2000])
  assert.deepEqual(amounts(state({price:65,pot:135},{call:45,min:110})), [155,185,245,2000])
})

test('postflop bets size off pot, raises add the current price after calling', () => {
  assert.deepEqual(amounts(state({street:'flop',pot:101,price:0},{call:0,min:20})), [51,67,101,2000])
  assert.deepEqual(amounts(state({street:'turn',pot:170,price:60},{call:40,min:100})), [165,200,270,2000])
})

test('unavailable sizes stay in their slots with the real total and a reason', () => {
  const s=state({street:'river',pot:30,price:0},{min:20,max:30,call:0})
  assert.deepEqual(wagerOptions(s), [
    {label:'半池',amount:15,reason:'低于下限'},
    {label:'2/3 池',amount:20},
    {label:'满池',amount:30,reason:'等同全下'},
    {label:'全下',amount:30}
  ])
  assert.deepEqual(wagerOptions(state({}, {min:35,max:35})).map(o=>o.reason),
    ['筹码不足','筹码不足','筹码不足',undefined])
})

test('no quick raises out of turn or when only call/fold is allowed', () => {
  for (const s of [null, {game:null}, {...state(),legal:null}, state({street:'done'}), state({}, {canRaise:false}), state({}, {min:10,max:10})]) {
    assert.deepEqual(wagerOptions(s), [])
  }
  assert.equal(money(0),'0')
  assert.equal(money(1234567),'1,234,567')
})

test('all streets preserve the four labels and only enable sizes from min to strictly below max', () => {
  for (const street of ['preflop','flop','turn','river']) for (const price of [0,1,7,20,41]) {
    for (let max=price+1;max<=180;max++) for (const pot of [1,3,43,129]) {
      const min=Math.min(max,price+20)
      const options=wagerOptions(state({street,price,pot},{min,max,call:price}))
      assert.deepEqual(options.map(o=>o.label), labels)
      assert.deepEqual(options.at(-1), {label:'全下',amount:max})
      const called=pot+price
      const sizes=[Math.round(called/2),Math.round(2*called/3),called]
      for (const [index,{amount,reason}] of options.slice(0,3).entries()) {
        assert.equal(amount, price+sizes[index])
        assert.equal(Boolean(reason), amount<min || amount>=max)
      }
    }
  }
})

test('enabled amounts are accepted by the rules throughout heads-up to eight-way play', () => {
  for (let count=2;count<=8;count++) {
    const seats=Array.from({length:count},(_,i)=>({id:String(i),stack:35+100*i}))
    const game=deal(seats,'0',20)
    while(game.actor!==null) {
      const limits=legal(game)
      const options=wagerOptions({game,legal:limits})
      assert.equal(options.length,limits.canRaise?4:0)
      for (const {amount,reason} of options) {
        if (reason) continue
        const copy=structuredClone(game)
        act(copy,game.actor,'raise',amount)
        const move=copy.log.findLast(e=>e.kind==='raise')
        assert.equal(move.bet,amount)
        assert.equal(move.paid,amount-game.players.find(p=>p.id===game.actor).bet)
      }
      act(game,game.actor,limits.call?'call':'check')
    }
    assert.deepEqual(wagerOptions({game,legal:legal(game)}),[])
  }
})
