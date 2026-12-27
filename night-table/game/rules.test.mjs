import test from 'node:test'
import assert from 'node:assert/strict'
import { deal, legal, act, evaluate } from './rules.mjs'

const deck = [...'shdc'].flatMap(s => [...'23456789TJQKA'].map(r => r + s))
const seats = stacks => stacks.map((stack, i) => ({ id: 'ABCDEFGH'[i], stack }))
const table = (...stacks) => deal(seats(stacks), 'A', 10)
const play = (g, move, amount) => act(g, g.actor, move, amount)
const checkCall = g => play(g, legal(g).call ? 'call' : 'check')
const sum = (array, field) => array.reduce((n, p) => n + p[field], 0)
const score = s => evaluate(s.split(' ')).score

function setRunout(g, pockets, board) {
  g.players.forEach((p, i) => { p.cards = pockets[i].split(' ') })
  const [a, b, c, d, e] = board.split(' ')
  const known = [...g.players.flatMap(p => p.cards), a, b, c, d, e]
  assert.equal(known.length, new Set(known).size)
  g.deck = deck.filter(c => !known.includes(c))
  const burns = g.deck.splice(0, 3)
  g.deck.push(e, burns[2], d, burns[1], c, b, a, burns[0])
}

function rejected(g, ...args) {
  const before = JSON.stringify(g)
  assert.throws(() => act(g, ...args))
  assert.equal(JSON.stringify(g), before)
}

test('all 2,598,960 five-card hands have expected frequencies and 7,462 equivalence classes', () => {
  const classes = new Set()
  const counts = Array(9).fill(0)
  let royals = 0
  for (let a = 0; a < 48; a++)
    for (let b = a + 1; b < 49; b++)
      for (let c = b + 1; c < 50; c++)
        for (let d = c + 1; d < 51; d++)
          for (let e = d + 1; e < 52; e++) {
            const hand = evaluate([deck[a], deck[b], deck[c], deck[d], deck[e]])
            counts[hand.score >>> 20]++
            classes.add(hand.score)
            if (hand.hand === '皇家同花顺') royals++
          }
  assert.equal(royals, 4)
  assert.equal(classes.size, 7462)
  assert.deepEqual(counts, [1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40])
})

function randomSource(seed) {
  return bound => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor(seed * bound / 2 ** 32)
  }
}

test('direct six and seven-card evaluation matches exhaustive best-five selection', () => {
  const random = randomSource(722)
  for (let i = 0; i < 10000; i++) {
    const rest = deck.slice()
    const cards = Array.from({ length: 6 + (i % 2) }, () => rest.splice(random(rest.length), 1)[0])
    let best = -1
    for (let a = 0; a < cards.length; a++) {
      for (let b = a + 1; b <= 6; b++) {
        if (cards.length === 6 && b < 6) continue
        const five = cards.filter((_, j) => j !== a && j !== b)
        best = Math.max(best, evaluate(five).score)
      }
    }
    assert.equal(evaluate(cards).score, best, cards.join(' '))
  }
})

test('kickers, wheel, multiple trips, three pairs and board-only ties', () => {
  assert.ok(score('2s 3s 4s 5s 6s') > score('As 2s 3s 4s 5s'))
  assert.ok(score('Ah 2s 3s 4s 5s') > score('As Ad Ac 3h 9c'))
  assert.ok(score('Ac Ad Ah Kc Kd Kh Qc') > score('Kc Kd Kh Ac Ad Qh Qc'))
  assert.ok(score('Ac Ad Kh Kc Qs Qh 4c') > score('Ac Ad Kh Kc Js Jh 4c'))
  assert.ok(score('Ac Kc Tc 8c 7c 6c 5c') > score('Ac Kc Tc 8c 6c 5c 4c'))
  assert.ok(score('As Ac Ad Ah Kc 8c 6c') > score('As Ac Ad Ah Qc 8c 6c'))
  assert.equal(score('As Ks Qs Js Ts Qc Kh'), score('As Ks Qs Js Ts 3c 2h'))
  for (const s of ['2s 3s 4s 5s', 'As As Kd 9d 4c', 'as 3s 4s 5s 6s', 'Xx 3s 4s 5s 6s']) {
    assert.throws(() => score(s))
  }
})

test('invalid seats, turns and wager amounts are rejected atomically', () => {
  for (const stacks of [[10], [10, 0], [10, -5], [5.5, 10], Array(9).fill(100)]) {
    assert.throws(() => table(...stacks))
  }
  assert.throws(() => deal([{ id: 'A', stack: 30 }, { id: 'A', stack: 20 }], 'A', 10))
  assert.throws(() => deal(seats([10, 30]), 'C', 10))
  assert.throws(() => deal(seats([10, 30]), 'A', -10))
  const g = table(100, 200, 300)
  rejected(g, 'B', 'fold')
  rejected(g, 'A', 'check')
  rejected(g, 'A', 'allIn')
  for (const amount of [undefined, null, NaN, '20', -1, 19, 21.5, 101, Infinity]) {
    rejected(g, 'A', 'raise', amount)
  }
  play(g, 'call')
  play(g, 'call')
  rejected(g, 'C', 'call')
  play(g, 'check')
  assert.equal(g.street, 'flop')
  play(g, 'fold')
  play(g, 'fold')
  assert.equal(g.street, 'done')
  assert.equal(legal(g), null)
  rejected(g, null, 'raise', 50)
})

test('heads-up button is small blind, BB has option and acts first after flop', () => {
  const g = deal(seats([100, 200]), 'B', 10)
  assert.deepEqual([g.button, g.sb, g.bb, g.actor, g.pot], ['B', 'B', 'A', 'B', 15])
  assert.deepEqual(legal(g), { call: 5, min: 20, max: 200, canRaise: true })
  play(g, 'call')
  assert.equal(g.actor, 'A')
  assert.deepEqual(legal(g), { call: 0, min: 20, max: 100, canRaise: true })
  play(g, 'raise', 30)
  assert.equal(legal(g).min, 50)
  assert.equal(legal(g).call, 20)
  play(g, 'call')
  for (const [street, length] of [['flop', 3], ['turn', 4], ['river', 5]]) {
    assert.deepEqual([g.street, g.board.length, g.pot, g.actor], [street, length, 60, 'A'])
    assert.deepEqual(legal(g), { call: 0, min: 10, max: 70, canRaise: true })
    play(g, 'check')
    assert.equal(g.actor, 'B')
    play(g, 'check')
  }
  assert.equal(g.street, 'done')
  assert.equal(g.showdown, true)
  assert.equal(sum(g.players, 'stack'), 300)
})

test('single winner gets matched pot, excess returned, no showdown', () => {
  const g = table(100, 100)
  play(g, 'raise', 60)
  play(g, 'fold')
  assert.deepEqual(g.players.map(p => p.stack), [110, 90])
  assert.deepEqual(g.payouts, [{ id: 'A', amount: 20, hand: '其他玩家弃牌' }])
  assert.equal(g.showdown, false)
  assert.equal(g.board.length, 0)
  assert.equal(g.pot, 20)
})

test('short blinds, dry side pot and forced runout', () => {
  const short = table(100, 3)
  assert.equal(short.street, 'done')
  assert.equal(short.pot, 6)
  assert.equal(short.board.length, 5)
  const dry = table(100, 8)
  assert.equal(legal(dry).call, 3)
  assert.equal(legal(dry).canRaise, false)
  rejected(dry, 'A', 'raise', 30)
  play(dry, 'call')
  assert.equal(dry.pot, 16)
  assert.equal(dry.street, 'done')
  const multi = table(100, 100, 3)
  assert.deepEqual(legal(multi), { call: 10, min: 20, max: 100, canRaise: true })
  play(multi, 'call')
  play(multi, 'fold')
  assert.equal(multi.pot, 13)
  assert.equal(multi.showdown, true)
})

test('multiple short all-ins cumulatively reopen action for an earlier bettor only', () => {
  const g = table(30, 200, 200, 200, 25, 200)
  play(g, 'raise', 20) // D
  assert.deepEqual(legal(g), { call: 20, min: 25, max: 25, canRaise: true })
  play(g, 'raise', 25) // E
  assert.equal(legal(g).min, 35)
  play(g, 'call') // F
  play(g, 'raise', 30) // A
  play(g, 'fold')
  play(g, 'fold')
  assert.equal(g.actor, 'D')
  assert.deepEqual(legal(g), { call: 10, min: 40, max: 200, canRaise: true })
  play(g, 'call')
  assert.equal(g.actor, 'F')
  assert.equal(legal(g).canRaise, false)
  rejected(g, 'F', 'raise', 40)
  play(g, 'call')
  assert.equal(g.actor, 'D')
  assert.equal(g.street, 'flop')
})

test('full raise size survives a short all-in and full subsequent raise reopens action', () => {
  const g = table(300, 100, 300)
  play(g, 'raise', 80)
  play(g, 'raise', 100)
  assert.deepEqual(legal(g), { call: 90, min: 170, max: 300, canRaise: true })
  rejected(g, 'C', 'raise', 169)
  play(g, 'raise', 170)
  assert.deepEqual(legal(g), { call: 90, min: 240, max: 300, canRaise: true })
})

test('main pot and two side pots go to separate winners, uncalled excess refunded', () => {
  const g = table(10, 30, 50, 90)
  setRunout(g, ['As Ah', 'Ks Kh', 'Qs Qh', 'Tc Th'], '2c 4d 7s 9h Jc')
  play(g, 'raise', 90)
  while (g.actor) play(g, 'call')
  assert.equal(g.pot, 140)
  assert.deepEqual(g.players.map(p => p.stack), [40, 60, 40, 40])
  assert.deepEqual(g.payouts.map(p => p.id), ['B', 'C', 'A'])
  assert.ok(g.payouts.every(p => p.hand === '一对'))
})

test('ties include folded chips and award the odd chip clockwise after the button', () => {
  const g = table(100, 100, 100)
  setRunout(g, ['2s 3s', 'As Ah', '7s 8s'], 'Tc Jc Qc Kc Ac')
  play(g, 'call')
  play(g, 'fold')
  while (g.actor) play(g, 'check')
  assert.equal(g.pot, 25)
  assert.deepEqual(g.players.map(p => p.stack), [102, 95, 103])
  assert.deepEqual(g.payouts.map(p => p.id), ['C', 'A'])
})

test('4,000 serializable hands with 2–8 varied stacks preserve chips and turn invariants', () => {
  const random = randomSource(4444)
  for (let i = 0; i < 4000; i++) {
    const stacks = Array.from({ length: 2 + (i % 7) }, () => random(150) + 1)
    const total = stacks.reduce((a, b) => a + b)
    let g = deal(seats(stacks), 'ABCDEFGH'[random(stacks.length)], random(20) + 1)
    const initial = [...g.players.flatMap(p => p.cards), ...g.deck, ...g.board]
    assert.equal(new Set(initial).size, initial.length)
    let moves = 0
    while (g.actor) {
      if (moves++ === 2) g = JSON.parse(JSON.stringify(g))
      assert.ok(moves < 250)
      assert.equal(sum(g.players, 'stack') + g.pot, total)
      const p = g.players.find(p => p.id === g.actor)
      assert.ok(!p.folded && p.stack > 0)
      const { min, max, call, canRaise } = legal(g)
      assert.ok(call >= 0 && call <= p.stack)
      const roll = random(10)
      if (roll < 2) play(g, 'fold')
      else if (roll < 6 && canRaise) {
        const amount = roll === 2 ? max : roll === 3 ? min : min + random(max - min + 1)
        play(g, 'raise', amount)
      } else checkCall(g)
    }
    assert.equal(g.street, 'done')
    assert.equal(sum(g.players, 'total'), g.pot)
    assert.equal(sum(g.payouts, 'amount'), g.pot)
    assert.equal(sum(g.players, 'stack'), total)
    assert.ok(g.players.every(p => p.stack >= 0))
    assert.equal(g.showdown, g.players.filter(p => !p.folded).length > 1)
    if (g.showdown) assert.equal(g.board.length, 5)
    for (const p of g.players) {
      if (p.folded) assert.ok(!g.payouts.some(w => w.id === p.id))
    }
  }
})
