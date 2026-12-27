// Start the preview with its local D1 migration applied, then run e.g.
// $env:BASE = 'http://127.0.0.1:8787'; node --test online.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

const url = process.env.BASE && new URL('/api/table', process.env.BASE)
if (url) {
  assert.equal(url.protocol, 'http:')
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), 'Only test a local preview')
}
const scenario = (name, run) => test(name, { skip: url ? false : 'Set BASE to a local preview URL' }, run)
const options = { bb: 20, stack: 2000, level: 'normal' }
const player = i => ({ name: '玩家' + i, avatar: i % 9, key: randomUUID() })

// Validate the wire format, including rejected requests. Never follow redirects
// to production, or count server failures as passing negative tests.
async function request(fields) {
  const res = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields), signal: AbortSignal.timeout(15000), redirect: 'error'
  })
  const text = await res.text()
  assert.ok(!text.includes(fields.key), 'The response leaked a private key')
  assert.ok(res.status<500, fields.op+' '+res.status+' '+text.slice(0,350))
  const body = JSON.parse(text)
  const context = fields.op + ' HTTP ' + res.status + ' ' + (body.error ?? '')
  if (!res.ok) {
    assert.ok(res.status >= 400 && res.status < 500, context)
    assert.ok(typeof body.error === 'string' && body.error.length, context)
  }
  return { ok: res.ok, body, context }
}

function expect(result, ok = true) {
  assert.equal(result.ok, ok, result.context)
  return result.body
}

async function lobby(size = 2) {
  const owner = player(0)
  const initial = expect(await request({ op: 'create', ...owner, ...options }))
  const { room, host } = initial
  assert.ok(typeof room === 'string' && room.length > 0)
  assert.equal(initial.me, host)
  assert.equal(initial.game, null)
  assert.equal(initial.seats.length, 1)
  assert.equal(initial.seats[0].stack, options.stack)
  const members = new Map([[host, owner.key]])
  const send = (id, op = 'sync', data = {}) => request({ room, key: members.get(id), op, ...data })
  const act = async (...args) => expect(await send(...args))
  const reject = async (...args) => expect(await send(...args), false)
  async function join(i) {
    const person = player(i)
    const result = await request({ op: 'join', room, ...person })
    if (result.ok) {
      const state = result.body
      assert.equal(state.room, room)
      assert.equal(state.host, host)
      assert.ok(!members.has(state.me), 'Two clients got the same seat')
      assert.equal(state.seats.find(p => p.id === state.me)?.name, person.name)
      members.set(state.me, person.key)
    }
    return result
  }
  for (let i = 1; i < size; i++) expect(await join(i))
  const start = (hand = initial.hand) => act(host, 'start', { hand })
  return { room, host, members, send, act, reject, join, start, initial }
}

function checkCards({ game, me }) {
  assert.ok(!game.deck?.length, 'Server must keep the deck private')
  const visible = [...game.board]
  for (const p of game.players) {
    const reveal = p.id === me || (game.showdown && !p.folded)
    assert.equal(p.cards.length, reveal ? 2 : 0, 'Incorrect hole-card visibility')
    visible.push(...p.cards)
  }
  for (const c of visible) assert.match(c, /^[2-9TJQKA][shdc]$/)
  assert.equal(new Set(visible).size, visible.length, 'Duplicate card')
}

function checkSettlement(state, pot) {
  const g = state.game
  assert.equal(g.street, 'done')
  assert.equal(g.actor, null)
  assert.equal(g.pot, pot)
  assert.equal(g.payouts.reduce((sum, p) => sum + p.amount, 0), pot)
  assert.equal(g.players.reduce((sum, p) => sum + p.stack, 0), options.stack * g.players.length)
  for (const p of g.players) {
    const seat = state.seats.find(s => s.id === p.id)
    assert.equal(seat.buyIn, options.stack)
    assert.equal(seat.net, p.stack - seat.buyIn)
  }
  checkCards(state)
}

async function waitForDeal(done) {
  assert.equal(done.nextAt, done.now + (done.game.showdown?1950:0) + 950 + 3000)
  await delay(done.nextAt - done.now + 30)
}

scenario('Invite and re-sync, room isolation, host controls, AI seats and host transfer', async () => {
  const { host, room, members, act, reject, initial } = await lobby()
  const [, guest] = members.keys()
  const other = await lobby(1)
  assert.notEqual(room, other.room)
  await reject(guest, 'sync', { room: other.room })
  await reject(guest, 'sync', { key: randomUUID() })
  await reject(guest, 'start', { hand: initial.hand })
  await reject(guest, 'add')
  const added = await act(host, 'add')
  assert.equal(added.seats.length, 3)
  const bot = added.seats.find(p => p.bot)
  assert.ok(bot)
  await reject(guest, 'remove', { id: bot.id })
  const view = await act(guest)
  assert.equal(view.me, guest)
  assert.equal(view.seats.length, 3)
  assert.ok(!JSON.stringify(view).includes(members.get(host)))
  const removed = await act(host, 'remove', { id: bot.id })
  assert.equal(removed.seats.length, 2)
  assert.ok(!removed.seats.some(p => p.bot))
  await act(host, 'leave')
  const after = await act(guest)
  assert.equal(after.host, guest)
  assert.equal(after.seats.length, 1)
})

scenario('Concurrent joins preserve both seats, only one client can take the eighth seat', async () => {
  const { host, members, join, act, reject } = await lobby(5)
  for (const result of await Promise.all([join(5), join(6)])) expect(result)
  const race = await Promise.all([join(7), join(8)])
  assert.equal(race.filter(r => r.ok).length, 1)
  expect(await join(9), false)
  await reject(host, 'add')
  const state = await act(host)
  assert.equal(state.seats.length, 8)
  assert.deepEqual(new Set(state.seats.map(p => p.id)), new Set(members.keys()))
})

scenario('Eight humans play through all streets, see only allowed cards and agree on settlement', async () => {
  const { start, act, members } = await lobby(8)
  let state = await start()
  const firstHoleCards = new Map()
  for (const [street, count] of [['preflop', 0], ['flop', 3], ['turn', 4], ['river', 5]]) {
    const acted = new Set()
    for (let i = 0; i < 8; i++) {
      assert.equal(state.game.street, street)
      assert.equal(state.game.board.length, count)
      const id = state.game.actor
      assert.ok(members.has(id) && !acted.has(id))
      acted.add(id)
      const view = await act(id)
      assert.equal(view.me, id)
      assert.equal(view.turn, state.turn)
      checkCards(view)
      const cards = view.game.players.find(p => p.id === id).cards
      if (street === 'preflop') firstHoleCards.set(id, cards)
      else assert.deepEqual(cards, firstHoleCards.get(id))
      const move = view.legal.call ? 'call' : 'check'
      state = await act(id, 'move', { turn: view.turn, move })
      checkCards(state)
    }
  }
  assert.equal(state.game.showdown, true)
  checkSettlement(state, 8 * options.bb)
  for (const p of state.game.players) assert.deepEqual(p.cards, firstHoleCards.get(p.id))
  await waitForDeal(state)
  for (const id of members.keys()) {
    const synced = await act(id)
    assert.equal(synced.hand,2)
    assert.deepEqual(synced.lastResult.payouts, state.game.payouts)
    assert.deepEqual(synced.lastResult.board, state.game.board)
    assert.equal(synced.lastResult.players.length,8)
    assert.ok(synced.lastResult.players.every(p=>p.cards.length===2&&p.handName))
    assert.equal(synced.lastResult.players.reduce((sum,p)=>sum+p.net,0),0)
  }
})

scenario('Invalid moves do not change the turn, concurrent duplicates apply once, all-in runs out', async () => {
  const { start, members, send, reject, act } = await lobby()
  const { game, turn } = await start()
  const a = game.actor
  const b = [...members.keys()].find(id => id !== a)
  const allIn = { move: 'raise', turn, amount: options.stack }
  await reject(b, 'move', allIn)
  await reject(a, 'move', { turn, move: 'check' })
  for (const amount of [21, 80.5, options.stack + 1]) await reject(a, 'move', { ...allIn, amount })
  const shots = await Promise.all([send(a, 'move', allIn), send(a, 'move', allIn)])
  assert.equal(shots.filter(r => r.ok).length, 1)
  const reply = await act(b)
  assert.equal(reply.game.actor, b)
  assert.equal(reply.legal.call, options.stack - options.bb)
  assert.equal(reply.legal.canRaise, false)
  checkCards(reply)
  const result = await act(b, 'move', { turn: reply.turn, move: 'call' })
  assert.equal(result.game.board.length, 5)
  checkSettlement(result, 2 * options.stack)
})

scenario('Stale action rejected even on the same actor, fold win keeps cards private and next hand starts once', async () => {
  const { host, start, act, reject } = await lobby()
  const first = await start()
  const a = first.game.actor
  const called = await act(a, 'move', { turn: first.turn, move: 'call' })
  const b = called.game.actor
  const raised = await act(b, 'move', { turn: called.turn, move: 'raise', amount: 60 })
  assert.equal(raised.game.actor, a)
  await reject(a, 'move', { turn: first.turn, move: 'fold' })
  const folded = await act(a, 'move', { turn: raised.turn, move: 'fold' })
  assert.equal(folded.game.showdown, false)
  checkSettlement(folded, 2 * options.bb)
  await waitForDeal(folded)
  const next = await act(b)
  checkCards(next)
  assert.equal(next.hand, folded.hand + 1)
  assert.equal(next.game.actor, b)
  await reject(host, 'start', { hand: folded.hand })
})

scenario('simultaneous polls deal once three seconds after payout, and the private room replays each public hand once', async () => {
  const { host, start, act, reject, members } = await lobby()
  const guest = [...members.keys()].find(id => id !== host)
  await reject(guest, 'duration', { minutes: 15 })
  await act(host, 'duration', { minutes: 5 })
  const first = await start()
  assert.equal(first.endsAt - first.now, 300000)
  const done = await act(first.game.actor, 'move', { turn:first.turn, move:'fold' })
  await waitForDeal(done)
  const polls = await Promise.all([host,guest,host,guest].map(id => act(id)))
  for (const state of polls) {
    assert.equal(state.hand, 2)
    assert.equal(state.turn, done.turn + 1)
    assert.equal(state.endsAt, first.endsAt)
    assert.equal(state.game.actor, guest)
    checkCards(state)
    assert.deepEqual(state.game, polls.find(x => x.me === state.me).game)
  }
  const after=await act(guest,'move',{turn:polls[0].turn,move:'fold'})
  assert.equal(after.lastResult.round,2)
  const query={matchId:first.matchId,after:0}
  await reject(host,'history',{...query,key:randomUUID()})
  await reject(host,'history',{...query,matchId:'wrong'})
  const {hands}=await act(host,'history',query)
  assert.deepEqual(hands.map(h=>h.round),[1,2])
  assert.deepEqual(hands, [done.lastResult,after.lastResult])
  assert.ok(hands.every(h=>h.players.every(p=>!p.cards.length&&p.handName===(p.folded?'弃牌':'未摊牌'))))
  assert.deepEqual((await act(guest,'history',{...query,after:1})).hands,[after.lastResult])
})
