// Shared, serializable no-limit Hold'em rules. Keep deck and hole cards private.
const RANKS = '23456789TJQKA'
const SUITS = 'shdc'
const DECK = Object.freeze([...SUITS].flatMap(s => [...RANKS].map(r => r + s)))
const SHORT_DECK = Object.freeze(DECK.filter(c => !'2345'.includes(c[0])))

// The bot samples from this same list of possible cards, never the actual deal.
export function deckFor(shortDeck = false) {
  return shortDeck ? SHORT_DECK : DECK
}
const HANDS = ['高牌', '一对', '两对', '三条', '顺子', '同花', '葫芦', '四条', '同花顺']
const rankCode = new Uint8Array(128)
const suitCode = new Uint8Array(128)
for (let i = 0; i < RANKS.length; i++) rankCode[RANKS.charCodeAt(i)] = i + 2
for (let i = 0; i < SUITS.length; i++) suitCode[SUITS.charCodeAt(i)] = i + 1

function straight(mask, shortDeck) {
  // An ace also plays immediately below the lowest rank: A2345 or A6789.
  mask |= (mask & (1 << 14)) >> (shortDeck ? 9 : 13)
  const pairs = mask & (mask << 1)
  return 31 - Math.clz32(pairs & (pairs << 2) & (mask << 4))
}

// Pack the highest distinct ranks into consecutive nibbles, best first.
function top(mask, n) {
  let value = 0
  while (n-- > 0) {
    const rank = 31 - Math.clz32(mask)
    value = (value << 4) | rank
    mask ^= 1 << rank
  }
  return value
}

function result(category, value, shortDeck = false) {
  const royal = category === 8 && value === 14
  // Only flush and full house exchange positions in the short-deck ranking.
  const strength = shortDeck && (category === 5 || category === 6) ? 11 - category : category
  return { score: (strength << 20) | value, hand: royal ? '皇家同花顺' : HANDS[category] }
}

/** Best five of five, six or seven cards. Higher score wins; equal scores split. */
export function evaluate(cards, shortDeck = false) {
  if (!Array.isArray(cards) || cards.length < 5 || cards.length > 7) throw Error('需要 5 到 7 张牌')
  const counts = new Uint8Array(15)
  const masks = new Uint16Array(5)
  const sizes = new Uint8Array(5)
  let mask = 0, flush = 0
  for (const card of cards) {
    if (typeof card !== 'string' || card.length !== 2) throw Error('牌面无效')
    const rank = rankCode[card.charCodeAt(0)]
    const suit = suitCode[card.charCodeAt(1)]
    const bit = 1 << rank
    if (!rank || !suit || (shortDeck && rank < 6) || (masks[suit] & bit)) throw Error('牌面无效或重复')
    mask |= bit
    masks[suit] |= bit
    if (++sizes[suit] === 5) flush = suit
    counts[rank]++
  }
  // With seven cards or fewer a flush cannot coexist with a full house or quads.
  if (flush) {
    const high = straight(masks[flush], shortDeck)
    return high > 0 ? result(8, high) : result(5, top(masks[flush], 5), shortDeck)
  }
  let trip = 0, pair = 0, second = 0
  for (let r = 14; r >= 2; r--) {
    if (counts[r] === 4) return result(7, (r << 4) | top(mask ^ (1 << r), 1))
    if (counts[r] === 3 && !trip) trip = r
    else if (counts[r] >= 2) {
      if (!pair) pair = r
      else if (!second) second = r
    }
  }
  if (trip && pair) return result(6, (trip << 4) | pair, shortDeck)
  const high = straight(mask, shortDeck)
  if (high > 0) return result(4, high)
  if (trip) return result(3, (trip << 8) | top(mask ^ (1 << trip), 2))
  if (second) return result(2, (pair << 8) | (second << 4) | top(mask ^ (1 << pair) ^ (1 << second), 1))
  if (pair) return result(1, (pair << 12) | top(mask ^ (1 << pair), 3))
  return result(0, top(mask, 5))
}

function shuffle(shortDeck) {
  const deck = deckFor(shortDeck).slice()
  const pool = new Uint8Array(96)
  let pos = pool.length
  for (let i = deck.length; i > 1; i--) {
    // Reject incomplete intervals to avoid bias from taking a remainder.
    let x
    do {
      if (pos === pool.length) {
        globalThis.crypto.getRandomValues(pool)
        pos = 0
      }
      x = pool[pos++]
    } while (x >= 256 - 256 % i)
    const j = x % i
    const card = deck[i - 1]
    deck[i - 1] = deck[j]
    deck[j] = card
  }
  return deck
}

function clockwise(g, after) {
  const offset = g.players.findIndex(p => p.id === after) + 1
  return g.players.slice(offset).concat(g.players.slice(0, offset))
}

function pay(g, p, chips) {
  p.bet += chips
  p.total += chips
  p.stack -= chips
  g.pot += chips
}

function blind(g, p, label, amount) {
  pay(g, p, Math.min(p.stack, amount))
  p.action = p.stack > 0 ? label : '全下'
  g.log.push({ id: p.id, kind:'blind', paid:p.bet, bet:p.bet, allIn:p.stack===0, text: label + ' ' + p.bet + (p.stack ? '' : '（全下）') })
}

/** Deal in clockwise seating order, with the designated button. */
export function deal(seats, button, bigBlind, shortDeck = false) {
  if (!Array.isArray(seats) || seats.length < 2 || seats.length > 8) throw Error('每桌需要 2 到 8 人')
  if (!Number.isSafeInteger(bigBlind) || bigBlind < 1) throw Error('大盲无效')
  if (typeof shortDeck !== 'boolean') throw Error('牌桌玩法无效')
  const ids = new Set()
  let sum = 0
  const players = seats.map(({ id, stack }) => {
    if (typeof id !== 'string' || !id || ids.has(id)) throw Error('座位无效或重复')
    if (!Number.isSafeInteger(stack) || stack < 1) throw Error('筹码无效')
    sum += stack
    ids.add(id)
    return { id, stack, cards: [], bet: 0, total: 0, folded: false, action: '', last: null }
  })
  if (!Number.isSafeInteger(sum)) throw Error('筹码总数过大')
  if (!ids.has(button)) throw Error('庄位无效')
  const g = {
    players, button, bigBlind, shortDeck, board: [], deck: shuffle(shortDeck), street: 'preflop', actor: null,
    pot: 0, price: bigBlind, step: bigBlind, showdown: false, payouts: [], log: []
  }
  const order = clockwise(g, button)
  for (let i = 0; i < 2; i++) {
    for (const p of order) p.cards.push(g.deck.pop())
  }
  // Heads-up: the button posts the small blind and acts first before the flop.
  const [small, big] = players.length === 2 ? [order[1], order[0]] : order
  g.sb = small.id
  g.bb = big.id
  blind(g, small, '小盲', Math.max(1, Math.floor(bigBlind / 2)))
  blind(g, big, '大盲', bigBlind)
  advance(g, big.id)
  return g
}

/** Price and stack bounds for the current actor. Raises are total street bets. */
export function legal(g) {
  if (g.actor === null) return null
  const player = g.players.find(p => p.id === g.actor)
  const call = Math.min(player.stack, g.price - player.bet)
  const max = player.bet + player.stack
  const min = Math.min(max, g.price + g.step)
  // Several small all-ins may cumulatively reopen the betting for one player
  // but not a later caller. Blinds have yet to act (last === null).
  const reopened = player.last === null || g.price - player.last >= g.step
  const canRaise = max > g.price && reopened &&
    g.players.some(p => p !== player && !p.folded && p.stack > 0)
  return { call, min, max, canRaise }
}

/** Validate before mutation. Return the same game for convenience. */
export function act(g, id, move, amount) {
  if (g.actor === null || g.actor !== id) throw Error('尚未轮到你行动')
  const p = g.players.find(p => p.id === id)
  const limits = legal(g)
  const before = p.bet
  let text
  if (move === 'fold') {
    p.folded = true
    p.action = text = '弃牌'
  } else if (move === 'check') {
    if (limits.call !== 0) throw Error('当前不能过牌')
    p.action = text = '过牌'
  } else if (move === 'call') {
    if (limits.call <= 0) throw Error('当前无需跟注')
    pay(g, p, limits.call)
    p.action = p.stack ? '跟注' : '全下'
    text = (p.stack ? '跟注 ' : '全下跟注 ') + limits.call
  } else if (move === 'raise') {
    if (!limits.canRaise || !Number.isSafeInteger(amount) || amount < limits.min || amount > limits.max) {
      throw Error('加注金额无效')
    }
    pay(g, p, amount - p.bet)
    p.action = p.stack ? (g.price ? '加注' : '下注') : '全下'
    text = p.action + '至 ' + amount
    g.step = Math.max(g.step, amount - g.price)
    g.price = amount
  } else {
    throw Error('行动无效')
  }
  p.last = p.bet
  g.log.push({ id, text, kind:move, paid:p.bet-before, bet:p.bet, allIn:p.stack===0&&p.bet>before })
  advance(g, id)
  return g
}

function reveal(g) {
  const [street, label, n] = {
    preflop: ['flop', '翻牌', 3], flop: ['turn', '转牌', 1], turn: ['river', '河牌', 1]
  }[g.street]
  g.deck.pop() // Burn before each street.
  const cards = []
  for (let i = 0; i < n; i++) cards.push(g.deck.pop())
  g.board.push(...cards)
  g.street = street
  g.price = 0
  g.step = g.bigBlind
  for (const p of g.players) {
    p.bet = 0
    p.last = null
    if (!p.folded && p.stack > 0) p.action = ''
  }
  const faces = cards.map(c => '♠♥♦♣'[SUITS.indexOf(c[1])] + (c[0] === 'T' ? '10' : c[0]))
  g.log.push({ id: null, kind:'street', count:g.board.length, text: label + ' · ' + faces.join(' ') })
}

function advance(g, after) {
  const live = g.players.filter(p => !p.folded)
  if (live.length === 1) return settle(g, live)
  const active = live.filter(p => p.stack > 0)
  if (active.length <= 1) {
    // A lone player with chips may face a call, but cannot bet a dry side pot.
    // When a blind is short only an actually posted amount must be matched here.
    g.price = Math.max(...live.map(p => p.bet))
    if (active.length && active[0].bet < g.price) {
      g.actor = active[0].id
      return
    }
    if(g.street!=='river')g.runoutFrom=g.board.length
    while (g.street !== 'river') reveal(g)
    return settle(g, live)
  }
  const next = clockwise(g, after).find(p =>
    !p.folded && p.stack > 0 && (p.last === null || p.bet < g.price))
  if (next) {
    g.actor = next.id
  } else if (g.street === 'river') {
    settle(g, live)
  } else {
    reveal(g)
    g.actor = clockwise(g, g.button).find(p => !p.folded && p.stack > 0).id
  }
}

function settle(g, live) {
  g.showdown = live.length > 1
  g.street = 'done'
  g.actor = null
  g.price = 0
  for (const p of g.players) p.bet = 0

  // Uncalled chips were never at risk. They are not a pot or a win.
  const [first, second] = [...g.players].sort((a, b) => b.total - a.total)
  const refund = first.total - second.total
  if (refund > 0) {
    first.stack += refund
    first.total -= refund
    g.pot -= refund
    g.log.push({ id: first.id, kind:'refund', amount:refund, text: '收回未跟注筹码 ' + refund })
  }

  const order = clockwise(g, g.button).filter(p => !p.folded)
  const results = order.map(p => ({
    p, amount: 0, ...(g.showdown ? evaluate([...p.cards, ...g.board], g.shortDeck) : { score: 0, hand: '其他玩家弃牌' })
  }))
  // Only live commitments form pot boundaries. Folded chips count towards the
  // pot, without introducing extra rounding when tied hands split it.
  const levels = [...new Set(live.map(p => p.total))].sort((a, b) => a - b)
  let low = 0
  for (const high of levels) {
    const value = g.players.reduce((sum, p) => sum + Math.max(0, Math.min(p.total, high) - low), 0)
    const eligible = results.filter(r => r.p.total >= high)
    const best = Math.max(...eligible.map(r => r.score))
    const winners = eligible.filter(r => r.score === best)
    const share = Math.floor(value / winners.length)
    const extra = value % winners.length
    // Award odd chips clockwise starting immediately left of the button.
    winners.forEach((r, i) => { r.amount += share + (i < extra ? 1 : 0) })
    low = high
  }
  for (const { p, amount, hand } of results) {
    if (!amount) continue
    p.stack += amount
    g.payouts.push({ id: p.id, amount, hand })
    g.log.push({ id: p.id, kind:'payout', amount, text: '赢得 ' + amount + ' · ' + hand })
  }
}
