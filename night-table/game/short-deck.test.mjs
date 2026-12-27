import test from 'node:test'
import assert from 'node:assert/strict'
import {act, deal, evaluate, legal} from './rules.mjs'
import {bestFive} from './best-five.mjs'
import {decide} from './bot.mjs'
import {revealView, showdownClock} from './showdown.mjs'

const deck = [...'6789TJQKA'].flatMap(r => [...'shdc'].map(s => r+s))
const seats = n => Array.from({length:n}, (_,i) => ({id:String(i),stack:2000}))
const short = cards => evaluate(cards.split(' '), true)

test('short deck has 36 unique cards, including enough for eight players, three burns and a full board', () => {
  for(let n=2; n<=8; n++){
    const game = deal(seats(n),'0',20,true)
    assert.equal(game.shortDeck,true)
    assert.deepEqual([...game.deck,...game.players.flatMap(p=>p.cards)].sort(),[...deck].sort())
    assert.deepEqual([game.sb,game.bb,game.pot],n===2?['0','1',30]:['1','2',30])
    const before = game.deck.slice().reverse()
    while(game.actor)act(game,game.actor,legal(game).call?'call':'check')
    assert.deepEqual(game.board,[1,2,3,5,7].map(i=>before[i]))
    assert.equal(game.deck.length,36-2*n-8)
  }
  assert.equal(deal(seats(2),'0',20).deck.length,48)
  assert.throws(()=>deal(seats(2),'0',20,'false'))
  assert.throws(()=>short('As 5h 6h 7h 8c'))
})

test('A-6-7-8-9 and suited counterpart are nine high, with appropriate five-card highlights', () => {
  const cards = ['7d','8d','Ah','6s','9d','Ac','Ks']
  assert.equal(evaluate(cards,true).hand,'顺子')
  assert.equal(evaluate(cards).hand,'一对')
  assert.equal(bestFive(cards,true).map(c=>c[0]).join(''),'9876A')
  assert.equal(bestFive('As 6s 7s 8s 9s Kh Qh'.split(' '),true).join(' '),'9s 8s 7s 6s As')
  assert.ok(short('Ah 6s 7d 8d 9d').score>short('As Ah Ad Kh Qs').score)
  assert.ok(short('Ah 6s 7d 8d 9d').score<short('6d 7d 8d 9d Ts').score)
  assert.equal(short('As 6s 7s 8s 9s Ts Ks').score,short('6s 7s 8s 9s Ts').score)
  assert.equal(short('Ts Js Qs Ks As').hand,'皇家同花顺')
  assert.equal(short('Qs Kh As 6s 7s').hand,'高牌')
})

test('all 376,992 short-deck five-card combinations match expected frequencies by strength',()=>{
  const histogram=Array(9).fill(0)
  let royals=0
  for(let a=0;a<32;a++)
    for(let b=a+1;b<33;b++)
      for(let c=b+1;c<34;c++)
        for(let d=c+1;d<35;d++)
          for(let e=d+1;e<36;e++){
            const result=evaluate([deck[a],deck[b],deck[c],deck[d],deck[e]],true)
            histogram[result.score>>>20]++
            if(result.hand==='皇家同花顺')royals++
          }
  assert.equal(royals,4)
  assert.deepEqual(histogram,[122400,193536,36288,16128,6120,1728,480,288,24])
})

test('short-deck flush wins over a full house in all-in payouts and in the pre-award reveal', () => {
  for(const shortDeck of [false,true]){
    const game=deal(seats(2),'0',20,shortDeck)
    game.players[0].cards=['As','Ks']
    game.players[1].cards=['9d','Ac']
    game.deck=['7d','6s','8s','9s','7h','9h','Js','6d'].reverse()
    act(game,'0','raise',2000)
    act(game,'1','call')
    const expected=shortDeck?{id:'0',hand:'同花'}:{id:'1',hand:'葫芦'}
    assert.deepEqual(game.payouts,[{...expected,amount:4000}])
    const s={game,seats:[],lastResult:{players:[]}}
    const {lead}=showdownClock(game)
    assert.deepEqual(revealView(s,lead).leaders,[expected])
  }
})

test('short-deck bots at every difficulty can play the flop to showdown with hidden opponent cards',()=>{
  for(const level of ['easy','normal','hard']){
    const g=deal(seats(8),'0',20,true)
    for(const street of ['preflop','flop','turn','river']){
      while(g.street!==street)act(g,g.actor,legal(g).call?'call':'check')
      const visible=structuredClone(g)
      const hidden={get(){assert.fail('looked at private cards')}}
      Object.defineProperty(visible,'deck',hidden)
      for(const p of visible.players)if(p.id!==visible.actor)Object.defineProperty(p,'cards',hidden)
      const choice=decide(visible,level)
      const copy=structuredClone(g)
      act(copy,copy.actor,choice.move,choice.amount)
    }
    while(g.actor)act(g,g.actor,'check')
    assert.equal(g.street,'done')
  }
})
