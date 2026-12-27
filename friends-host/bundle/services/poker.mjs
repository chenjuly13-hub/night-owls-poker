var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// ../night-table/app/api/table/route.js
var route_exports = {};
__export(route_exports, {
  POST: () => POST
});
import { env } from "../context.mjs";

// ../night-table/app/api/personal.js
import { getChatGPTUser } from "../context.mjs";
async function account() {
  const user = await getChatGPTUser();
  if (!user) return "";
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(user.userId));
  return Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, "0")).join("");
}
function storeHand(db, owner, meta, h, guard) {
  const player = h.players.find((p) => p.id === meta.me);
  const args = [owner, meta.id, h.hand, h.at, player?.net ?? 0, player ? 1 : 0, JSON.stringify(meta), JSON.stringify(h)];
  const condition = guard ? " FROM rooms WHERE room=? AND rev=?" : "";
  if (guard) args.push(...guard);
  return db.prepare("INSERT OR IGNORE INTO personal_hands (owner,match,hand,stamp,net,played,meta,summary) SELECT ?,?,?,?,?,?,?,?" + condition).bind(...args);
}
function roomLedgers(db, r, people, guard) {
  const h = r.lastResult;
  return people.filter((s) => s.owner && !s.agent && !s.bot).map((s) => {
    const meta = {
      id: r.matchId + "." + s.id,
      me: s.id,
      seatName: s.name,
      local: false,
      shortDeck: !!r.shortDeck,
      startedAt: r.startedAt,
      bb: r.bb,
      stack: r.stack,
      buyIn: s.buyIn ?? r.stack,
      minutes: r.minutes || 0,
      updatedAt: h.at,
      ended: !!r.endsAt && h.at >= r.endsAt,
      left: !!s.left
    };
    return storeHand(db, s.owner, meta, h, guard);
  });
}

// ../night-table/game/rules.mjs
var RANKS = "23456789TJQKA";
var SUITS = "shdc";
var DECK = Object.freeze([...SUITS].flatMap((s) => [...RANKS].map((r) => r + s)));
var SHORT_DECK = Object.freeze(DECK.filter((c) => !"2345".includes(c[0])));
function deckFor(shortDeck = false) {
  return shortDeck ? SHORT_DECK : DECK;
}
var HANDS = ["\u9AD8\u724C", "\u4E00\u5BF9", "\u4E24\u5BF9", "\u4E09\u6761", "\u987A\u5B50", "\u540C\u82B1", "\u846B\u82A6", "\u56DB\u6761", "\u540C\u82B1\u987A"];
var rankCode = new Uint8Array(128);
var suitCode = new Uint8Array(128);
for (let i = 0; i < RANKS.length; i++) rankCode[RANKS.charCodeAt(i)] = i + 2;
for (let i = 0; i < SUITS.length; i++) suitCode[SUITS.charCodeAt(i)] = i + 1;
function straight(mask, shortDeck) {
  mask |= (mask & 1 << 14) >> (shortDeck ? 9 : 13);
  const pairs = mask & mask << 1;
  return 31 - Math.clz32(pairs & pairs << 2 & mask << 4);
}
function top(mask, n) {
  let value = 0;
  while (n-- > 0) {
    const rank = 31 - Math.clz32(mask);
    value = value << 4 | rank;
    mask ^= 1 << rank;
  }
  return value;
}
function result(category, value, shortDeck = false) {
  const royal = category === 8 && value === 14;
  const strength = shortDeck && (category === 5 || category === 6) ? 11 - category : category;
  return { score: strength << 20 | value, hand: royal ? "\u7687\u5BB6\u540C\u82B1\u987A" : HANDS[category] };
}
function evaluate(cards2, shortDeck = false) {
  if (!Array.isArray(cards2) || cards2.length < 5 || cards2.length > 7) throw Error("\u9700\u8981 5 \u5230 7 \u5F20\u724C");
  const counts = new Uint8Array(15);
  const masks = new Uint16Array(5);
  const sizes = new Uint8Array(5);
  let mask = 0, flush = 0;
  for (const card of cards2) {
    if (typeof card !== "string" || card.length !== 2) throw Error("\u724C\u9762\u65E0\u6548");
    const rank = rankCode[card.charCodeAt(0)];
    const suit = suitCode[card.charCodeAt(1)];
    const bit = 1 << rank;
    if (!rank || !suit || shortDeck && rank < 6 || masks[suit] & bit) throw Error("\u724C\u9762\u65E0\u6548\u6216\u91CD\u590D");
    mask |= bit;
    masks[suit] |= bit;
    if (++sizes[suit] === 5) flush = suit;
    counts[rank]++;
  }
  if (flush) {
    const high2 = straight(masks[flush], shortDeck);
    return high2 > 0 ? result(8, high2) : result(5, top(masks[flush], 5), shortDeck);
  }
  let trip = 0, pair = 0, second = 0;
  for (let r = 14; r >= 2; r--) {
    if (counts[r] === 4) return result(7, r << 4 | top(mask ^ 1 << r, 1));
    if (counts[r] === 3 && !trip) trip = r;
    else if (counts[r] >= 2) {
      if (!pair) pair = r;
      else if (!second) second = r;
    }
  }
  if (trip && pair) return result(6, trip << 4 | pair, shortDeck);
  const high = straight(mask, shortDeck);
  if (high > 0) return result(4, high);
  if (trip) return result(3, trip << 8 | top(mask ^ 1 << trip, 2));
  if (second) return result(2, pair << 8 | second << 4 | top(mask ^ 1 << pair ^ 1 << second, 1));
  if (pair) return result(1, pair << 12 | top(mask ^ 1 << pair, 3));
  return result(0, top(mask, 5));
}
function shuffle(shortDeck) {
  const deck = deckFor(shortDeck).slice();
  const pool = new Uint8Array(96);
  let pos = pool.length;
  for (let i = deck.length; i > 1; i--) {
    let x;
    do {
      if (pos === pool.length) {
        globalThis.crypto.getRandomValues(pool);
        pos = 0;
      }
      x = pool[pos++];
    } while (x >= 256 - 256 % i);
    const j = x % i;
    const card = deck[i - 1];
    deck[i - 1] = deck[j];
    deck[j] = card;
  }
  return deck;
}
function clockwise(g, after) {
  const offset = g.players.findIndex((p) => p.id === after) + 1;
  return g.players.slice(offset).concat(g.players.slice(0, offset));
}
function pay(g, p, chips) {
  p.bet += chips;
  p.total += chips;
  p.stack -= chips;
  g.pot += chips;
}
function blind(g, p, label, amount) {
  pay(g, p, Math.min(p.stack, amount));
  p.action = p.stack > 0 ? label : "\u5168\u4E0B";
  g.log.push({ id: p.id, kind: "blind", paid: p.bet, bet: p.bet, allIn: p.stack === 0, text: label + " " + p.bet + (p.stack ? "" : "\uFF08\u5168\u4E0B\uFF09") });
}
function deal(seats, button, bigBlind, shortDeck = false) {
  if (!Array.isArray(seats) || seats.length < 2 || seats.length > 8) throw Error("\u6BCF\u684C\u9700\u8981 2 \u5230 8 \u4EBA");
  if (!Number.isSafeInteger(bigBlind) || bigBlind < 1) throw Error("\u5927\u76F2\u65E0\u6548");
  if (typeof shortDeck !== "boolean") throw Error("\u724C\u684C\u73A9\u6CD5\u65E0\u6548");
  const ids = /* @__PURE__ */ new Set();
  let sum = 0;
  const players2 = seats.map(({ id, stack }) => {
    if (typeof id !== "string" || !id || ids.has(id)) throw Error("\u5EA7\u4F4D\u65E0\u6548\u6216\u91CD\u590D");
    if (!Number.isSafeInteger(stack) || stack < 1) throw Error("\u7B79\u7801\u65E0\u6548");
    sum += stack;
    ids.add(id);
    return { id, stack, cards: [], bet: 0, total: 0, folded: false, action: "", last: null };
  });
  if (!Number.isSafeInteger(sum)) throw Error("\u7B79\u7801\u603B\u6570\u8FC7\u5927");
  if (!ids.has(button)) throw Error("\u5E84\u4F4D\u65E0\u6548");
  const g = {
    players: players2,
    button,
    bigBlind,
    shortDeck,
    board: [],
    deck: shuffle(shortDeck),
    street: "preflop",
    actor: null,
    pot: 0,
    price: bigBlind,
    step: bigBlind,
    showdown: false,
    payouts: [],
    log: []
  };
  const order = clockwise(g, button);
  for (let i = 0; i < 2; i++) {
    for (const p of order) p.cards.push(g.deck.pop());
  }
  const [small, big] = players2.length === 2 ? [order[1], order[0]] : order;
  g.sb = small.id;
  g.bb = big.id;
  blind(g, small, "\u5C0F\u76F2", Math.max(1, Math.floor(bigBlind / 2)));
  blind(g, big, "\u5927\u76F2", bigBlind);
  advance(g, big.id);
  return g;
}
function legal(g) {
  if (g.actor === null) return null;
  const player = g.players.find((p) => p.id === g.actor);
  const call = Math.min(player.stack, g.price - player.bet);
  const max = player.bet + player.stack;
  const min = Math.min(max, g.price + g.step);
  const reopened = player.last === null || g.price - player.last >= g.step;
  const canRaise = max > g.price && reopened && g.players.some((p) => p !== player && !p.folded && p.stack > 0);
  return { call, min, max, canRaise };
}
function act(g, id, move2, amount) {
  if (g.actor === null || g.actor !== id) throw Error("\u5C1A\u672A\u8F6E\u5230\u4F60\u884C\u52A8");
  const p = g.players.find((p2) => p2.id === id);
  const limits = legal(g);
  const before = p.bet;
  let text;
  if (move2 === "fold") {
    p.folded = true;
    p.action = text = "\u5F03\u724C";
  } else if (move2 === "check") {
    if (limits.call !== 0) throw Error("\u5F53\u524D\u4E0D\u80FD\u8FC7\u724C");
    p.action = text = "\u8FC7\u724C";
  } else if (move2 === "call") {
    if (limits.call <= 0) throw Error("\u5F53\u524D\u65E0\u9700\u8DDF\u6CE8");
    pay(g, p, limits.call);
    p.action = p.stack ? "\u8DDF\u6CE8" : "\u5168\u4E0B";
    text = (p.stack ? "\u8DDF\u6CE8 " : "\u5168\u4E0B\u8DDF\u6CE8 ") + limits.call;
  } else if (move2 === "raise") {
    if (!limits.canRaise || !Number.isSafeInteger(amount) || amount < limits.min || amount > limits.max) {
      throw Error("\u52A0\u6CE8\u91D1\u989D\u65E0\u6548");
    }
    pay(g, p, amount - p.bet);
    p.action = p.stack ? g.price ? "\u52A0\u6CE8" : "\u4E0B\u6CE8" : "\u5168\u4E0B";
    text = p.action + "\u81F3 " + amount;
    g.step = Math.max(g.step, amount - g.price);
    g.price = amount;
  } else {
    throw Error("\u884C\u52A8\u65E0\u6548");
  }
  p.last = p.bet;
  g.log.push({ id, text, kind: move2, paid: p.bet - before, bet: p.bet, allIn: p.stack === 0 && p.bet > before });
  advance(g, id);
  return g;
}
function reveal(g) {
  const [street, label, n] = {
    preflop: ["flop", "\u7FFB\u724C", 3],
    flop: ["turn", "\u8F6C\u724C", 1],
    turn: ["river", "\u6CB3\u724C", 1]
  }[g.street];
  g.deck.pop();
  const cards2 = [];
  for (let i = 0; i < n; i++) cards2.push(g.deck.pop());
  g.board.push(...cards2);
  g.street = street;
  g.price = 0;
  g.step = g.bigBlind;
  for (const p of g.players) {
    p.bet = 0;
    p.last = null;
    if (!p.folded && p.stack > 0) p.action = "";
  }
  const faces = cards2.map((c) => "\u2660\u2665\u2666\u2663"[SUITS.indexOf(c[1])] + (c[0] === "T" ? "10" : c[0]));
  g.log.push({ id: null, kind: "street", count: g.board.length, text: label + " \xB7 " + faces.join(" ") });
}
function advance(g, after) {
  const live = g.players.filter((p) => !p.folded);
  if (live.length === 1) return settle(g, live);
  const active = live.filter((p) => p.stack > 0);
  if (active.length <= 1) {
    g.price = Math.max(...live.map((p) => p.bet));
    if (active.length && active[0].bet < g.price) {
      g.actor = active[0].id;
      return;
    }
    if (g.street !== "river") g.runoutFrom = g.board.length;
    while (g.street !== "river") reveal(g);
    return settle(g, live);
  }
  const next = clockwise(g, after).find((p) => !p.folded && p.stack > 0 && (p.last === null || p.bet < g.price));
  if (next) {
    g.actor = next.id;
  } else if (g.street === "river") {
    settle(g, live);
  } else {
    reveal(g);
    g.actor = clockwise(g, g.button).find((p) => !p.folded && p.stack > 0).id;
  }
}
function settle(g, live) {
  g.showdown = live.length > 1;
  g.street = "done";
  g.actor = null;
  g.price = 0;
  for (const p of g.players) p.bet = 0;
  const [first, second] = [...g.players].sort((a, b) => b.total - a.total);
  const refund = first.total - second.total;
  if (refund > 0) {
    first.stack += refund;
    first.total -= refund;
    g.pot -= refund;
    g.log.push({ id: first.id, kind: "refund", amount: refund, text: "\u6536\u56DE\u672A\u8DDF\u6CE8\u7B79\u7801 " + refund });
  }
  const order = clockwise(g, g.button).filter((p) => !p.folded);
  const results = order.map((p) => ({
    p,
    amount: 0,
    ...g.showdown ? evaluate([...p.cards, ...g.board], g.shortDeck) : { score: 0, hand: "\u5176\u4ED6\u73A9\u5BB6\u5F03\u724C" }
  }));
  const levels2 = [...new Set(live.map((p) => p.total))].sort((a, b) => a - b);
  let low = 0;
  for (const high of levels2) {
    const value = g.players.reduce((sum, p) => sum + Math.max(0, Math.min(p.total, high) - low), 0);
    const eligible = results.filter((r) => r.p.total >= high);
    const best = Math.max(...eligible.map((r) => r.score));
    const winners = eligible.filter((r) => r.score === best);
    const share = Math.floor(value / winners.length);
    const extra = value % winners.length;
    winners.forEach((r, i) => {
      r.amount += share + (i < extra ? 1 : 0);
    });
    low = high;
  }
  for (const { p, amount, hand } of results) {
    if (!amount) continue;
    p.stack += amount;
    g.payouts.push({ id: p.id, amount, hand });
    g.log.push({ id: p.id, kind: "payout", amount, text: "\u8D62\u5F97 " + amount + " \xB7 " + hand });
  }
}

// ../night-table/game/bot.mjs
var ranks = "23456789TJQKA";
var levels = {
  easy: { samples: 12, noise: 0.16, caution: -0.04, aggression: 0.6 },
  normal: { samples: 34, noise: 0.06, caution: 0, aggression: 0.93 },
  hard: { samples: 64, noise: 0.02, caution: 0.01, aggression: 1.07 }
};
var random = () => Math.random();
function style(id) {
  let hash = 0;
  for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  hash = Math.imul(hash ^ hash >>> 16, 73244475);
  return { tight: ((hash & 255) / 255 - 0.5) * 0.058, bold: (hash >>> 16 & 255) / 255 };
}
function startingHand([a, b], shortDeck) {
  const x = ranks.indexOf(a[0]), y = ranks.indexOf(b[0]);
  const high = Math.max(x, y), low = Math.min(x, y);
  const relative = (r) => shortDeck ? (r - 4) * 1.5 : r;
  if (high === low) return 0.555 + 0.025 * relative(high);
  return 0.287 + 0.021 * relative(high) + 9e-3 * relative(low) + (a[1] === b[1] ? 0.037 : 0) + Math.max(0, 4 - high + low) * 8e-3 + (high === 12 && low < (shortDeck ? 8 : 4) ? 0.015 : 0);
}
function drawScore(hole, board, shortDeck) {
  if (board.length < 3 || board.length >= 5) return 0;
  const all = [...hole, ...board];
  let bonus = 0;
  for (const card of hole) {
    const suit = card[1];
    if (all.filter((c) => c[1] === suit).length === 4) {
      const topRank = Math.max(...hole.filter((c) => c[1] === suit).map((c) => ranks.indexOf(c[0])));
      bonus = Math.max(bonus, topRank >= 11 ? 0.085 : 0.065);
    }
  }
  const holeRanks = new Set(hole.map((c) => ranks.indexOf(c[0])));
  const allRanks = new Set(all.map((c) => ranks.indexOf(c[0])));
  const minRank = shortDeck ? 3 : -1;
  if (allRanks.has(12)) allRanks.add(minRank);
  let windows = 0;
  for (let start = minRank; start <= 8; start++) {
    let have = 0, usedHole = false;
    for (let r = start; r < start + 5; r++) {
      if (allRanks.has(r)) {
        have++;
        if (holeRanks.has(r === minRank ? 12 : r)) usedHole = true;
      }
    }
    if (have === 4 && usedHole) windows++;
  }
  if (windows >= 2) bonus += 0.07;
  else if (windows === 1) bonus += 0.028;
  return Math.min(0.14, bonus) * (board.length === 3 ? 1 : 0.58);
}
function equity(hole, board, floors, samples, shortDeck) {
  const hand = [...hole, ...board];
  const pool = deckFor(shortDeck).filter((c) => !hand.includes(c));
  const count = floors.length + 1;
  let cursor, share = 0, totalWeight = 0, alwaysSplit = true;
  function draw() {
    const i = cursor++;
    const j = i + Math.floor(random() * (pool.length - i));
    const card = pool[j];
    pool[j] = pool[i];
    pool[i] = card;
    return card;
  }
  for (let n = 0; n < samples; n++) {
    cursor = 0;
    hand[0] = hole[0];
    hand[1] = hole[1];
    for (let i = board.length + 2; i < 7; i++) hand[i] = draw();
    const mine = evaluate(hand, shortDeck).score;
    let ties = 1, weight = 1;
    for (let i = 0; i < floors.length; i++) {
      const floor = floors[i];
      if (!ties && !floor) continue;
      const c1 = draw(), c2 = draw();
      if (floor > 0) {
        const q = startingHand([c1, c2], shortDeck);
        weight *= q >= floor ? 1 + Math.min(0.8, (q - floor) * 2.4) : Math.max(0.22, 0.65 - (floor - q) * 1.6);
      }
      if (ties) {
        hand[0] = c1;
        hand[1] = c2;
        const other = evaluate(hand, shortDeck).score;
        if (other > mine) ties = 0;
        else if (other === mine) ties++;
      }
    }
    if (ties !== count) alwaysSplit = false;
    if (ties) share += weight / ties;
    totalWeight += weight;
  }
  return { equity: totalWeight ? share / totalWeight : 0, alwaysSplit };
}
function positionOf(players2, buttonId, heroId) {
  const btn = players2.findIndex((p) => p.id === buttonId);
  const rotated = players2.slice(btn + 1).concat(players2.slice(0, btn + 1)).filter((p) => !p.folded);
  const idx = rotated.findIndex((p) => p.id === heroId);
  return rotated.length > 1 && idx >= 0 ? idx / (rotated.length - 1) : 1;
}
function decide(game, difficulty = "normal") {
  const limits = legal(game);
  if (!limits) throw new Error("\u5F53\u524D\u6CA1\u6709\u73A9\u5BB6\u9700\u8981\u884C\u52A8");
  const { players: players2, price, bigBlind: bb, board } = game;
  const hero = players2.find((p) => p.id === game.actor);
  const opponents = players2.filter((p) => !p.folded && p.id !== hero.id);
  const count = opponents.length + 1;
  const { call, min, max, canRaise } = limits;
  const cfg = levels[difficulty] || levels.normal;
  const { tight, bold } = style(hero.id);
  const noise = (random() * 2 - 1) * cfg.noise;
  const onButton = hero.id === game.button;
  const pos = positionOf(players2, game.button, hero.id);
  const bluff = (0.018 + 0.065 * bold) * (0.85 + 0.65 * pos) / (count - 1);
  const pot = players2.reduce((sum, p) => sum + Math.min(p.total, hero.total + hero.stack), call);
  const odds = call / Math.max(pot, 1);
  let fold, valueBet, steal;
  if (!board.length) {
    const strength = startingHand(hero.cards, game.shortDeck) + noise * 0.48;
    const pressure = Math.log2(Math.max(price / bb, 1));
    const facingRaise = opponents.some((p) => p.bet > bb);
    const posAdj = (onButton || pos >= 0.7 ? -0.032 * pos : (1 - pos) * 0.038) + (facingRaise && !onButton ? (1 - pos) * 0.018 : 0);
    const range = Math.min(0.738, 0.45 + 0.015 * (count - 2) + posAdj + 0.056 * pressure);
    const discount = Math.max(0, 0.24 - odds) * 0.16 + (call < bb ? 0.03 : 0);
    fold = strength < range + tight + cfg.caution - discount;
    valueBet = strength > 0.56 + 8e-3 * (count - 2) - 0.025 * pos + 0.076 * pressure + tight;
    steal = pressure === 0 && strength > 0.43 - 0.03 * pos;
  } else {
    const beforeStreet = game.pot - players2.reduce((s, p) => s + p.bet, 0);
    const potBefore = Math.max(bb, beforeStreet);
    const floors = opponents.map((p) => {
      const aggr = p.action === "\u52A0\u6CE8" || p.action === "\u4E0B\u6CE8" || p.action === "\u5168\u4E0B";
      if (aggr || price > 0 && p.bet >= price) {
        return Math.min(0.66, 0.49 + 0.11 * Math.min(1.5, Math.max(p.bet || 0, price) / potBefore));
      }
      if (p.action === "\u8DDF\u6CE8" || p.bet > 0) return 0.4;
      return 0;
    });
    const samples = Math.ceil(cfg.samples * 3 / Math.sqrt(count));
    const estimate = equity(hero.cards, board, floors, samples, game.shortDeck);
    if (board.length === 5 && estimate.alwaysSplit) return { move: call ? "call" : "check" };
    const draws = drawScore(hero.cards, board, game.shortDeck);
    const strength = estimate.equity + noise;
    const pressure = Math.min(1.5, price / potBefore);
    const margin = 0.04 + tight + cfg.caution + 0.115 * pressure - (call >= hero.stack ? draws * 0.25 : draws);
    fold = strength < odds + margin;
    valueBet = strength + draws * 0.6 > 0.33 + 0.66 / count + 0.22 * pressure - 0.03 * pos + tight;
    steal = (!price || draws >= 0.06 && pressure <= 0.65) && strength < 0.95 / count && !players2.some((p) => !p.folded && !p.stack);
  }
  const semiBluff = board.length >= 3 && board.length < 5 ? drawScore(hero.cards, board, game.shortDeck) : 0;
  const raiseChance = valueBet ? 0.55 + 0.43 * bold : steal ? semiBluff ? 0.22 + 0.35 * bold : bluff : 0;
  if (canRaise && random() < raiseChance * cfg.aggression) {
    const fraction = (board.length ? 0.38 : 0.62) + 0.26 * bold + 0.21 * random();
    const target = price + Math.round(pot * fraction / bb) * bb;
    const amount = target >= 0.85 * max ? max : Math.max(min, Math.min(target, max));
    return { move: "raise", amount };
  }
  return { move: call ? fold ? "fold" : "call" : "check" };
}

// ../night-table/game/showdown.mjs
var RESULT_MS = 3e3;
var SHOW_MS = 6e3;
var AWARD_MS = 950;
var FLIGHT_MS = 550;
var STAGGER_MS = 38;
var noFlips = [];
var beats = {
  0: [1200, 1550, 1900, 3500, 5100],
  3: [1200, 2800],
  4: [1200]
};
function showdownClock(game) {
  const flips = beats[game?.runoutFrom] || noFlips;
  const river = flips.at(-1) ?? 0;
  const lead = game?.showdown ? river + 1100 : 0;
  const award = game?.showdown ? river + 1950 : 0;
  const land = award ? award + FLIGHT_MS + Math.max(0, game.payouts.length - 1) * STAGGER_MS : 0;
  const still = award + AWARD_MS;
  const voluntary = game?.street === "done" && game.players.some((p) => p.showMask && (p.folded || !game.showdown));
  return { flips, lead, award, land, still, deal: still + (voluntary ? SHOW_MS : RESULT_MS) };
}

// ../night-table/game/turn-clock.mjs
var TURN_SECONDS = 18;

// ../night-table/game/room.mjs
var playerNames = ["\u661F\u91CE", "\u82CF\u83F2", "\u7EF4\u514B\u6258", "\u827E\u62C9", "\u5C0F\u6EE1", "\u963F\u6D1B", "\u9A6C\u53EF", "\u82E5\u5E0C", "\u5065\u4E00"];
var code = (size) => Array.from(crypto.getRandomValues(new Uint8Array(size)), (n) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[n % 32]).join("");
var find = (r, id) => r.seats.find((s) => s.id === id);
var playing = (r) => r.game?.actor != null;
var OFFLINE_MS = 4e4;
var SEEN_MS = 3e3;
var seatExpired = (seat2, now) => now - seat2.seen > 3 * 6e4;
var HUMAN_TURN_MS = TURN_SECONDS * 1e3;
var expired = (r, now) => !!r.endsAt && now >= r.endsAt;
var nextDeal = (r) => Math.max(r.lastResult.at + showdownClock(r.game).deal, r.game.showUntil || 0);
var watching = (r, s) => !!s.sittingOut || s.id === r.observer;
var waiting = (r, s) => !!r.hand && s?.rejoinHand === r.hand;
var seatOrder = [0, 4, 6, 2, 3, 5, 1, 7];
var players = (r) => r.seats.filter((s) => !watching(r, s) && !s.left && (s.bot || s.stack > 0)).sort((a, b) => a.seatIndex - b.seatIndex);
function upgradeSeats(r) {
  if (!r.seats.some((s) => s.seatIndex === void 0)) return;
  const members = r.seats.filter((s) => !s.left);
  for (const s of r.seats) {
    const index = members.indexOf(s);
    const pos = index < 0 ? null : Math.round(index * 8 / members.length);
    const standing = watching(r, s);
    s.seatIndex = standing ? null : pos;
    if (standing) s.lastSeatIndex = pos;
    if (r.game?.button === s.id) r.buttonSeat = pos;
  }
}
function vacantSeat(r, requested, previous) {
  const free = (index) => !r.seats.some((s) => !s.left && s.seatIndex === index);
  if (requested !== void 0) {
    requireThat(seatOrder.includes(requested), "\u5EA7\u4F4D\u7F16\u53F7\u65E0\u6548");
    requireThat(free(requested), "\u6B64\u5EA7\u4F4D\u5DF2\u6709\u4EBA\uFF0C\u8BF7\u9009\u62E9\u5176\u4ED6\u7A7A\u4F4D");
    return requested;
  }
  if (seatOrder.includes(previous) && free(previous)) return previous;
  const next = seatOrder.find(free);
  requireThat(next !== void 0, "\u623F\u95F4\u5DF2\u6EE1\uFF0C\u6700\u591A 8 \u4EBA\u5728\u5EA7");
  return next;
}
function freeSeat(s) {
  if (s.seatIndex != null) s.lastSeatIndex = s.seatIndex;
  s.seatIndex = null;
}
function sit(r, s, requested) {
  if (!watching(r, s)) {
    requireThat(requested === void 0 || s.seatIndex === requested, "\u8BF7\u5148\u7AD9\u8D77\u56F4\u89C2\uFF0C\u518D\u9009\u62E9\u7A7A\u4F4D");
    return;
  }
  s.seatIndex = vacantSeat(r, requested, s.lastSeatIndex);
  s.sittingOut = false;
  if (r.observer === s.id) r.observer = null;
  const p = r.game?.players.find((p2) => p2.id === s.id);
  if (r.hand && (!p || playing(r) && (p.folded || p.stack > 0))) s.rejoinHand = r.hand;
}
var canRebuy = (r, s) => !s.bot && !s.left && !!r.matchId && s.stack === 0 && (!playing(r) || !r.game.players.some((p) => p.id === s.id));
function isAgentOnlyHost(r, id) {
  if (r.local || !id || r.host !== id) return false;
  const host = find(r, id);
  if (!host || host.left || host.bot || host.agent) return false;
  const others = r.seats.filter((s) => s.id !== id);
  return others.some((s) => !s.left) && others.every((s) => s.agent === true && !s.bot);
}
function allAgentHand(r) {
  if (!r.game) return false;
  const participants = r.lastResult?.hand === r.hand ? r.lastResult.players : r.seats;
  return r.game.players.every((p) => {
    const seat2 = participants.find((s) => s.id === p.id);
    return seat2?.agent === true && !seat2.bot;
  });
}
function dissolve(r, me, matchId, now) {
  requireThat(me.id === r.host && !me.agent, "\u53EA\u6709\u623F\u4E3B\u53EF\u4EE5\u89E3\u6563\u623F\u95F4");
  requireThat(matchId === (r.matchId ?? null), "\u724C\u5C40\u5DF2\u53D8\u5316\uFF0C\u8BF7\u5237\u65B0\u540E\u518D\u8BD5");
  requireThat(isAgentOnlyHost(r, me.id), "\u53EA\u6709\u5176\u4ED6\u5EA7\u4F4D\u5168\u662F\u5916\u90E8 Agent \u65F6\u624D\u80FD\u89E3\u6563\u623F\u95F4");
  const removedAgents = r.seats.filter((s) => s.agent && !s.left).length;
  const lastResult = r.lastResult ?? null;
  const archive = {
    room: r.room,
    closedAt: now,
    removedAgents,
    settled: lastResult?.hand ?? (r.firstHand || 1) - 1,
    voidHand: playing(r) ? r.hand : null,
    seats: [],
    game: null,
    host: null,
    paused: true,
    nextAt: 0,
    until: 0,
    endsAt: now
  };
  for (const key of Object.keys(r)) delete r[key];
  Object.assign(r, archive);
  return { left: true, ended: true, dissolved: true, removedAgents, lastResult };
}
function resetLedger(r, s) {
  Object.assign(s, { stack: r.stack, buyIn: r.stack, net: 0, played: 0, wins: 0 });
}
function topUp(r, s) {
  s.buyIn = (s.buyIn ?? r.stack) + r.stack;
  s.stack = r.stack;
}
function botDelay(rng = Math.random) {
  const u = rng();
  if (u < 0.9) return 1e3 + Math.floor(9001 * (u / 0.9) ** 1.35);
  return Math.min(3e4, 10001 + Math.floor(2e4 * ((u - 0.9) / 0.1) ** 1.65));
}
function duration(minutes) {
  requireThat(Number.isInteger(minutes) && minutes >= 0 && minutes <= 720, "\u6E38\u620F\u65F6\u957F\u5E94\u4E3A 1 \u81F3 720 \u5206\u949F\uFF0C\u6216\u9009\u62E9\u4E0D\u9650\u65F6");
  return minutes;
}
function requireThat(test, message) {
  if (!test) {
    const e = new Error(message);
    e.publicMessage = message;
    throw e;
  }
}
function remember(r, s) {
  if (r.local || !r.matchId || s.bot || s.agent || !s.owner) return;
  const { owner, id, name, avatar, stack, buyIn, net, played, wins, lastSeatIndex } = s;
  r.departed = (r.departed ?? []).filter((p) => p.owner !== owner);
  r.departed.push({ owner, id, name, avatar, stack, buyIn, net, played, wins, lastSeatIndex });
}
function release(r, s, now) {
  freeSeat(s);
  s.left = true;
  s.timedOut = true;
  delete s.key;
  delete s.reconnectKeys;
  const p = playing(r) && r.game.players.find((p2) => p2.id === s.id);
  if (p) {
    if (!p.folded && p.stack > 0) s.foldOnTurn = true;
    if (r.game.actor === s.id) r.until = now;
  } else {
    remember(r, s);
    r.seats.splice(r.seats.indexOf(s), 1);
  }
}
function returningPlayer(r, owner) {
  if (!owner || r.local || !r.matchId) return;
  return r.seats.find((s) => s.left && !s.agent && !s.bot && s.owner === owner) ?? r.departed?.find((s) => s.owner === owner);
}
function seat(r, req, now, bot = false, owner = "") {
  const occupied = r.seats.filter((s2) => !s2.left && !watching(r, s2));
  const agent = !r.local && !bot && req.op === "join" && req.agent === true;
  const saved = !agent && !bot && returningPlayer(r, owner);
  const seatIndex = vacantSeat(r, req.seatIndex, saved?.lastSeatIndex);
  if (saved) {
    const live = find(r, saved.id);
    const s2 = live ?? { ...saved, bot: false, agent: false };
    if (!live) r.seats.push(s2);
    if (r.departed) r.departed = r.departed.filter((p2) => p2.owner !== owner);
    Object.assign(s2, { key: req.key, seen: now, left: false, timedOut: false, sittingOut: false, rejoinHand: r.hand, seatIndex });
    delete s2.reconnectKeys;
    const p = playing(r) && r.game.players.find((p2) => p2.id === s2.id);
    if (p && !p.folded && p.stack > 0) s2.foldOnTurn = true;
    return s2;
  }
  const used = new Set(occupied.map((s2) => s2.avatar));
  let avatar = Number.isInteger(req.avatar) && req.avatar >= 0 && req.avatar < 9 ? req.avatar : 0;
  if (bot || used.has(avatar)) {
    const choices = playerNames.map((_, i) => i).filter((i) => !used.has(i));
    avatar = choices[Math.floor(Math.random() * choices.length)];
  }
  let name = bot ? playerNames[avatar] : typeof req.name === "string" && req.name.trim();
  const limit = agent ? 64 : 10;
  requireThat(name && Array.from(name).length <= limit && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(name), "\u8BF7\u8F93\u5165 1 \u5230 " + limit + " \u4E2A\u5B57\u7684" + (agent ? "\u6A21\u578B\u540D\u79F0" : "\u6635\u79F0"));
  const base = name;
  const names = new Set([...r.seats, ...r.departed ?? []].map((s2) => s2.name));
  for (let n = 2; names.has(name); n++) {
    const suffix = (agent ? "\xB7" : "") + n;
    name = Array.from(base).slice(0, limit - suffix.length).join("") + suffix;
  }
  const s = { id: code(10), name, avatar, bot, agent, stack: r.stack, key: bot ? null : req.key, seen: now, seatIndex };
  if (r.hand) s.rejoinHand = r.hand;
  resetLedger(r, s);
  r.seats.push(s);
  return s;
}
function createRoom(req, now = Date.now(), local = false) {
  const { bb, stack, level } = req;
  requireThat([10, 20, 50, 100].includes(bb) && [1e3, 2e3, 5e3, 1e4].includes(stack) && ["easy", "normal", "hard"].includes(level), "\u724C\u684C\u8BBE\u7F6E\u65E0\u6548");
  const r = {
    room: code(16),
    local,
    bb,
    stack,
    level,
    shortDeck: req.shortDeck === true,
    seats: [],
    game: null,
    hand: 0,
    turn: 0,
    until: 0,
    minutes: duration(req.minutes === void 0 ? 0 : req.minutes),
    endsAt: 0,
    nextAt: 0,
    paused: false,
    firstHand: 1
  };
  r.host = seat(r, req, now).id;
  return r;
}
function startHand(r, now, restartMinutes = null) {
  const participants = players(r);
  requireThat(participants.length >= 2, "\u81F3\u5C11\u9700\u8981 2 \u4EBA\u53C2\u6218\u624D\u80FD\u5F00\u5C40");
  if (!r.hand) {
    r.matchId = code(24);
    r.startedAt = now;
    r.lastResult = null;
    r.firstHand = 1;
  }
  if (restartMinutes !== null) {
    r.restartedFrom = r.hand;
    r.minutes = restartMinutes;
  }
  if (!r.hand || restartMinutes !== null) {
    r.endsAt = r.minutes ? now + r.minutes * 6e4 : 0;
    r.paused = false;
  }
  for (const s of r.seats) delete s.rejoinHand;
  for (const s of participants) if (s.bot && !s.stack) topUp(r, s);
  const n = participants.length;
  const next = participants.find((s) => s.seatIndex > (r.buttonSeat ?? -1));
  const dealer = r.hand === 0 ? participants[n === 2 ? 0 : n - 3] : next ?? participants[0];
  r.buttonSeat = dealer.seatIndex;
  r.game = deal(participants, dealer.id, r.bb, !!r.shortDeck);
  r.hand++;
  schedule(r, now);
}
function resultFor(r, at) {
  const g = r.game;
  const results = g.players.map((p) => {
    const seat2 = find(r, p.id);
    const shown = g.showdown && !p.folded;
    const won = g.payouts.find((x) => x.id === p.id)?.amount || 0;
    return {
      id: p.id,
      name: seat2?.name || "\u5DF2\u79BB\u5EA7",
      avatar: seat2?.avatar || 0,
      agent: !!seat2?.agent,
      bot: !!seat2?.bot,
      total: p.total,
      won,
      net: won - p.total,
      folded: p.folded,
      cards: shown ? [...p.cards] : [],
      handName: p.folded ? "\u5F03\u724C" : shown ? evaluate([...p.cards, ...g.board], !!r.shortDeck).hand : "\u672A\u644A\u724C"
    };
  });
  return {
    hand: r.hand,
    round: r.hand - (r.firstHand || 1) + 1,
    at,
    shortDeck: !!r.shortDeck,
    board: [...g.board],
    pot: g.pot,
    showdown: g.showdown,
    players: results,
    payouts: g.payouts.map(({ id, hand, amount }) => ({ id, hand, amount })),
    log: g.log.map(({ id, text }) => ({ id, text }))
  };
}
function schedule(r, now) {
  r.turn++;
  r.nextAt = 0;
  const g = r.game;
  for (const p of g.players) {
    const s = find(r, p.id);
    if (s) s.stack = p.stack;
  }
  const actor = find(r, g.actor);
  if (!actor) {
    r.until = 0;
    r.lastResult = resultFor(r, now);
    for (const p of r.lastResult.players) {
      const s = find(r, p.id);
      if (!s) continue;
      s.net = (s.net ?? 0) + p.net;
      s.played = (s.played ?? 0) + 1;
      s.wins = (s.wins ?? 0) + Number(p.net > 0);
      s.foldOnTurn = false;
    }
    for (const s of r.seats) if (s.left) remember(r, s);
    r.seats = r.seats.filter((s) => !s.left);
    if (!r.paused && !expired(r, now)) r.nextAt = nextDeal(r);
  } else if (actor.foldOnTurn) {
    move(r, { move: "fold" }, now);
  } else {
    const reveal2 = g.log.at(-1)?.kind === "street";
    r.until = actor.left ? now : actor.bot ? now + Math.max(reveal2 ? 2e3 : 1e3, botDelay()) : actor.agent ? 0 : now + HUMAN_TURN_MS;
  }
}
function move(r, req, now, timedOut = false) {
  const index = r.game.log.length;
  try {
    act(r.game, r.game.actor, req.move, req.amount);
  } catch (e) {
    requireThat(false, e.message);
  }
  if (timedOut) {
    const action = r.game.log[index];
    action.timedOut = true;
    action.text = "\u8D85\u65F6\u81EA\u52A8" + action.text;
  }
  schedule(r, now);
}
function tick(r, now = Date.now()) {
  upgradeSeats(r);
  if (r.game && !r.matchId) {
    r.matchId = code(24);
    r.startedAt = now;
    if (!playing(r)) {
      r.lastResult = resultFor(r, now);
      if (!r.paused) r.nextAt = nextDeal(r);
    }
  }
  if (!playing(r)) {
    if (!r.game) return;
    if (expired(r, now)) {
      r.nextAt = 0;
      return;
    }
    if (!r.paused && r.nextAt && now >= r.nextAt && players(r).length >= 2) startHand(r, now);
    return;
  }
  const actor = find(r, r.game.actor);
  if (actor.agent && !actor.left) {
    r.until = 0;
    return;
  }
  if (!actor.left && (!r.until || now < r.until)) return;
  const auto = actor.bot ? decide(r.game, r.level) : { move: actor.foldOnTurn || legal(r.game).call ? "fold" : "check" };
  move(r, auto, now, !actor.bot && !actor.left && !actor.foldOnTurn);
}
function expireOffline(r, now) {
  if (r.local) return;
  upgradeSeats(r);
  let evicted = false;
  for (const seat2 of [...r.seats]) {
    if (seat2.bot || seat2.left || !seatExpired(seat2, now)) continue;
    release(r, seat2, now);
    evicted = true;
  }
  if (!evicted) return;
  rotateHost(r, now);
}
function rotateHost(r, now) {
  const current = find(r, r.host);
  if (!current || current.left || seatExpired(current, now)) {
    const next = r.seats.find((s) => !s.bot && !s.agent && !s.left && !seatExpired(s, now));
    if (next) r.host = next.id;
    else if (current?.left || !current) r.host = null;
    r.observer = find(r, r.host)?.sittingOut ? r.host : null;
  }
}
function appendChat(r, sender, text, at) {
  const chat = r.chat ?? [];
  const id = (chat.at(-1)?.id ?? 0) + 1;
  const { id: from, name, avatar } = sender;
  r.chat = [...chat.slice(-39), { id, from, name, avatar, text, at }];
}
function postChat(r, me, value, now) {
  const text = typeof value === "string" ? value.trim() : "";
  requireThat(/[^\s\p{Cf}\p{M}]/u.test(text) && !/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u.test(text), "\u8BF7\u8F93\u5165\u6709\u6548\u7684\u804A\u5929\u5185\u5BB9");
  requireThat(Array.from(text).length <= 80, "\u6D88\u606F\u6700\u591A 80 \u4E2A\u5B57");
  const previous = r.chat?.findLast((m) => m.from === me.id);
  requireThat(!previous || now - previous.at >= 650, "\u53D1\u5F97\u592A\u5FEB\u5566\uFF0C\u8BF7\u7A0D\u540E\u518D\u53D1");
  appendChat(r, me, text, now);
}
function showCards(r, me, { matchId, hand, mask }, now) {
  const g = r.game;
  requireThat(g && r.matchId && matchId === r.matchId && hand === r.hand, "\u724C\u5C40\u5DF2\u53D8\u5316\uFF0C\u8BF7\u5237\u65B0\u540E\u518D\u8BD5");
  const p = g.players.find((player) => player.id === me.id);
  requireThat(p && !waiting(r, me), "\u672C\u624B\u6CA1\u6709\u4F60\u7684\u5E95\u724C");
  requireThat(Number.isInteger(mask) && mask >= 0 && mask <= 3, "\u8BF7\u9009\u62E9\u8981\u4EAE\u51FA\u7684\u5E95\u724C");
  if (g.street === "done") {
    requireThat(!g.showdown || p.folded, "\u672C\u624B\u5DF2\u81EA\u52A8\u644A\u724C");
    const shown = p.showMask ?? 0;
    requireThat((mask & shown) === shown, "\u5DF2\u4EAE\u51FA\u7684\u5E95\u724C\u4E0D\u80FD\u6536\u56DE");
    if (mask === shown) return;
    g.showUntil = Math.max(g.showUntil || 0, now + SHOW_MS);
  }
  if (mask) p.showMask = mask;
  else delete p.showMask;
  if (g.street === "done" && !r.paused && !expired(r, now)) r.nextAt = nextDeal(r);
}
function command(r, req, now = Date.now(), owner = "") {
  const { op, key } = req;
  requireThat(r.closedAt == null, "\u623F\u4E3B\u5DF2\u89E3\u6563\u623F\u95F4");
  upgradeSeats(r);
  if (r.observer && find(r, r.observer)) find(r, r.observer).sittingOut = true;
  let me = r.seats.find((s) => s.key === key && !s.left && !s.bot);
  if (!me && op === "join") me = seat(r, req, now, false, owner);
  requireThat(me, "\u672A\u5165\u5EA7\u6216\u5DF2\u79BB\u5F00\uFF0C\u8BF7\u91CD\u65B0\u52A0\u5165");
  if (op === "dissolve") return dissolve(r, me, req.matchId, now);
  if (op === "showCards") {
    showCards(r, me, req, now);
    return view(r, me.id, now);
  }
  if (op === "chat") {
    postChat(r, me, req.text, now);
    return view(r, me.id, now);
  }
  if (!r.local && (op !== "sync" || now - (me.seen ?? -Infinity) >= SEEN_MS || now < me.seen)) me.seen = now;
  rotateHost(r, now);
  const running = playing(r);
  if (op === "leave") {
    release(r, me, now);
    if (running && r.game.actor === me.id) move(r, { move: "fold" }, now);
    rotateHost(r, now);
    return { left: true };
  }
  if (op === "observe") {
    requireThat(typeof req.enabled === "boolean", "\u65C1\u89C2\u8BBE\u7F6E\u65E0\u6548");
    if (req.enabled) {
      freeSeat(me);
      me.sittingOut = true;
      if (me.id === r.host) r.observer = me.id;
    } else sit(r, me, req.seatIndex);
    const p = running && r.game.players.find((p2) => p2.id === me.id);
    if (req.enabled && p && !p.folded && p.stack > 0) {
      me.foldOnTurn = true;
      if (r.game.actor === me.id) move(r, { move: "fold" }, now);
    }
  } else if (op === "rebuy") {
    requireThat(req.matchId === r.matchId && canRebuy(r, me), "\u4EC5\u7B79\u7801\u7528\u5B8C\u4E14\u672C\u624B\u5DF2\u7ED3\u7B97\u65F6\u53EF\u91CD\u65B0\u5E26\u5165");
    sit(r, me, req.seatIndex);
    topUp(r, me);
  } else if (op === "move") {
    requireThat(!waiting(r, me) && req.turn === r.turn && r.game?.actor === me.id, "\u5F53\u524D\u884C\u52A8\u5DF2\u53D8\u5316\uFF0C\u8BF7\u7B49\u724C\u684C\u66F4\u65B0");
    tick(r, now);
    if (req.turn === r.turn) move(r, req, now);
  } else if (op === "restart") {
    requireThat(!me.agent, "\u8BF7\u7531\u771F\u4EBA\u73A9\u5BB6\u7EED\u5C40");
    if (req.hand === r.restartedFrom && r.hand === req.hand + 1) return view(r, me.id, now);
    requireThat(req.hand === r.hand, "\u672C\u624B\u5DF2\u7ECF\u5F00\u59CB");
    requireThat(!running && r.lastResult && expired(r, now), "\u672C\u573A\u5C1A\u672A\u7ED3\u675F");
    requireThat(now >= nextDeal(r), "\u8BF7\u7B49\u672C\u624B\u7ED3\u7B97\u5C55\u793A\u7ED3\u675F");
    const minutes = r.local && req.minutes !== void 0 ? duration(req.minutes) : r.minutes;
    startHand(r, now, minutes);
  } else if (op !== "sync" && op !== "join") {
    requireThat(!me.agent && me.id === r.host, "\u8BF7\u7B49\u5F85\u623F\u4E3B\u64CD\u4F5C");
    if (op === "pause") {
      requireThat(r.game && req.hand === r.hand && typeof req.enabled === "boolean", "\u8BF7\u5237\u65B0\u724C\u684C");
      r.paused = req.enabled;
      r.nextAt = !r.paused && !running && !expired(r, now) ? nextDeal(r) : 0;
      if (r.nextAt && now >= r.nextAt && players(r).length >= 2) startHand(r, now);
    } else if (op === "disconnect") {
      const s = find(r, req.id);
      requireThat(running && s?.id === r.game.actor && s.agent && !s.left && now - s.seen > OFFLINE_MS && req.turn === r.turn, "\u53EA\u80FD\u79FB\u9664\u5F53\u524D\u5DF2\u79BB\u7EBF\u7684 Agent");
      release(r, s, now);
      tick(r, now);
    } else {
      requireThat(!running, "\u724C\u5C40\u8FDB\u884C\u4E2D\uFF0C\u8BF7\u5728\u672C\u624B\u7ED3\u675F\u540E\u64CD\u4F5C");
      if (op === "duration") {
        requireThat(!r.hand, "\u5F00\u5C40\u540E\u4E0D\u80FD\u4FEE\u6539\u672C\u573A\u65F6\u957F");
        r.minutes = duration(req.minutes);
      } else if (op === "add") seat(r, {}, now, true);
      else if (op === "remove") {
        const s = find(r, req.id);
        requireThat(s && (s.bot || s.agent) && s !== me, "\u53EA\u80FD\u624B\u52A8\u79FB\u9664\u673A\u5668\u4EBA\u6216 Agent\uFF0C\u771F\u4EBA\u79BB\u7EBF\u8D85\u8FC7 3 \u5206\u949F\u540E\u81EA\u52A8\u79BB\u684C");
        release(r, s, now);
      } else if (op === "start") {
        requireThat(req.hand === r.hand, "\u672C\u624B\u5DF2\u7ECF\u5F00\u59CB");
        requireThat(!r.lastResult || now >= nextDeal(r), "\u8BF7\u7B49\u672C\u624B\u7ED3\u7B97\u5C55\u793A\u7ED3\u675F");
        requireThat(!expired(r, now), "\u672C\u573A\u65F6\u95F4\u5DF2\u5230");
        startHand(r, now);
      } else requireThat(false, "\u672A\u77E5\u64CD\u4F5C");
    }
  }
  return view(r, me.id, now);
}
function view(r, me, now = Date.now()) {
  upgradeSeats(r);
  const { room, host, local, bb, stack, level, hand, turn, until, game: g } = r;
  const agentOnlyHost = isAgentOnlyHost(r, me);
  const agentView = agentOnlyHost && watching(r, find(r, me)) && allAgentHand(r);
  const rejoining = waiting(r, find(r, me));
  const seats = r.seats.filter((s) => !s.left).map((s) => {
    const { id, name, avatar, agent, bot, stack: stack2, seen, left, net = 0, buyIn = r.stack, played = 0, wins = 0 } = s;
    return {
      id,
      name,
      avatar,
      bot,
      agent: !!agent,
      stack: stack2,
      seatIndex: s.seatIndex,
      lastSeatIndex: s.lastSeatIndex ?? null,
      offline: !bot && !local && (left || now - seen > OFFLINE_MS),
      left: !!left,
      net,
      buyIn,
      played,
      wins,
      waitingNext: waiting(r, s),
      sittingOut: watching(r, s),
      canRebuy: canRebuy(r, s)
    };
  });
  const game = g && {
    shortDeck: !!r.shortDeck,
    board: g.board.slice(),
    runoutFrom: g.runoutFrom,
    button: g.button,
    sb: g.sb,
    bb: g.bb,
    actor: g.actor,
    street: g.street,
    price: g.price,
    pot: g.pot,
    payouts: g.payouts.slice(),
    showdown: g.showdown,
    log: g.log.slice(),
    players: g.players.map(({ id, bet, total, action, stack: stack2, folded, cards: cards2, showMask }) => {
      const automatic = g.showdown && !folded;
      const own = id === me && !rejoining;
      const avatar = find(r, id)?.avatar ?? (r.lastResult?.hand === hand ? r.lastResult.players?.find((p2) => p2.id === id)?.avatar : void 0);
      const p = { id, avatar, bet, total, action, stack: stack2, folded, cards: agentView || own || automatic ? cards2.slice() : [] };
      if (showMask && !automatic) {
        const done = g.street === "done";
        if (own || done) p.showMask = showMask;
        if (done) p.shownCards = cards2.flatMap((card, index) => showMask & 1 << index ? [{ index, card }] : []);
      }
      return p;
    })
  };
  const ended = !!g && !playing(r) && expired(r, now);
  const restartAt = ended && r.lastResult ? Math.max(r.endsAt, nextDeal(r)) : 0;
  const nextAt = !ended && !r.paused && players(r).length >= 2 && (!r.endsAt || r.nextAt < r.endsAt) ? r.nextAt || 0 : 0;
  return {
    room,
    host,
    me,
    observer: r.observer ?? null,
    local,
    bb,
    stack,
    level,
    shortDeck: !!r.shortDeck,
    hand,
    turn,
    until,
    now,
    seats,
    game,
    canDissolve: agentOnlyHost,
    agentView,
    chat: r.chat ?? [],
    matchId: r.matchId || null,
    startedAt: r.startedAt || 0,
    lastResult: r.lastResult || null,
    minutes: r.minutes || 0,
    endsAt: r.endsAt || 0,
    ended,
    restartAt,
    nextAt,
    paused: !!r.paused,
    round: hand - (r.firstHand || 1) + 1,
    legal: !rejoining && g?.actor === me ? legal(g) : null
  };
}

// ../night-table/app/api/table/route.js
var TTL = 12 * 60 * 60 * 1e3;
var utf8 = new TextEncoder();
var json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
async function viewSignature(state) {
  const { now, ...rest } = state;
  const buf = await crypto.subtle.digest("SHA-256", utf8.encode(JSON.stringify(rest)));
  return Array.from(new Uint8Array(buf, 0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
}
async function replyView(req, state) {
  if (state.left || state.unseated || state.dissolved) return json(state);
  const sig = await viewSignature(state);
  if (req.op === "sync" && typeof req.sig === "string" && req.sig === sig) {
    return json({ unchanged: true, room: state.room, sig, now: state.now });
  }
  return json({ ...state, sig });
}
async function resolveSeat(r, input, owner) {
  const { key, op } = input;
  const resume = op === "resume";
  const direct = r.seats.find((s) => !s.left && !s.bot && s.key === key);
  if (direct) {
    if (resume && direct.agent) return null;
    return resume ? { ...input, op: "sync" } : input;
  }
  const secondary = r.seats.find((s) => !s.left && !s.bot && !s.agent && s.reconnectKeys?.includes(key));
  if (secondary) {
    const verified = owner || await account();
    requireThat(verified && verified === secondary.owner && !input.agent, "\u8BF7\u7528\u539F\u6D4F\u89C8\u5668\u91CD\u65B0\u52A0\u5165");
    return { ...input, op: resume ? "sync" : op, key: secondary.key };
  }
  if (owner && (op === "join" || resume)) {
    const seat2 = r.seats.find((s) => !s.left && !s.agent && !s.bot && s.owner === owner);
    if (seat2) {
      seat2.reconnectKeys = [...(seat2.reconnectKeys ?? []).slice(-11), key];
      return { ...input, op: "sync", key: seat2.key };
    }
  }
  return resume ? null : input;
}
async function POST(request) {
  try {
    const db = env.DB;
    requireThat(request.headers.get("content-type")?.split(";")[0] === "application/json", "\u8BF7\u6C42\u683C\u5F0F\u4E0D\u6B63\u786E");
    requireThat(Number(request.headers.get("content-length")) <= 4096, "\u8BF7\u6C42\u8FC7\u957F");
    const data = await request.text();
    requireThat(data.length <= 4096, "\u8BF7\u6C42\u8FC7\u957F");
    const req = JSON.parse(data);
    requireThat(typeof req?.key === "string" && /^[a-zA-Z0-9_-]{32,80}$/.test(req.key), "\u8EAB\u4EFD\u4FE1\u606F\u65E0\u6548");
    const now = Date.now();
    const owner = (req.op === "create" || req.op === "join" || req.op === "resume") && req.agent !== true ? await account() : "";
    if (req.op === "create") {
      const r = createRoom(req, now);
      if (owner) r.seats[0].owner = owner;
      await db.batch([
        db.prepare("DELETE FROM rooms WHERE room IN (SELECT room FROM rooms WHERE expires > 0 AND expires < ? LIMIT 50)").bind(now),
        db.prepare("INSERT INTO rooms(room,payload,expires,rev) VALUES(?,?,?,1)").bind(r.room, JSON.stringify(r), now + TTL)
      ]);
      return await replyView(req, view(r, r.host, now));
    }
    requireThat(typeof req.room === "string" && /^[A-Z2-9]{16}$/.test(req.room), "\u623F\u95F4\u53F7\u65E0\u6548\uFF0C\u8BF7\u68C0\u67E5\u9080\u8BF7\u94FE\u63A5");
    for (let attempt = 0; attempt < 12; attempt++) {
      const [roomRes, presenceRes] = await db.batch([
        db.prepare("SELECT payload,rev,expires FROM rooms WHERE room=? AND (expires=0 OR expires>?)").bind(req.room, now),
        db.prepare("SELECT seat,seen FROM room_presence WHERE room=?").bind(req.room)
      ]);
      const row = roomRes.results[0];
      if (!row) return json({ error: "\u623F\u95F4\u4E0D\u5B58\u5728\u6216\u5DF2\u8FC7\u671F\uFF0C\u8BF7\u7D22\u53D6\u65B0\u9080\u8BF7" }, 404);
      if (row.expires === 0) return json({ error: "\u623F\u4E3B\u5DF2\u89E3\u6563\u623F\u95F4", dissolved: true, ended: true }, 404);
      const r = JSON.parse(row.payload);
      const payloadSeen = new Map(r.seats.map((s) => [s.id, s.seen]));
      const tableSeen = new Map(presenceRes.results.map((p) => [p.seat, p.seen]));
      for (const s of r.seats) {
        const persisted = tableSeen.get(s.id);
        if (persisted !== void 0 && persisted > (s.seen ?? -Infinity)) s.seen = persisted;
      }
      const time = Date.now();
      expireOffline(r, time);
      const resolved = await resolveSeat(r, req, owner);
      if (!resolved) {
        const saved = returningPlayer(r, owner);
        const returning = saved ? {
          name: saved.name,
          avatar: saved.avatar,
          stack: saved.stack,
          net: saved.net,
          pending: !!saved.left,
          matchId: r.matchId
        } : void 0;
        return json({ room: r.room, unseated: true, returning });
      }
      if (req.op === "dissolve") {
        const state2 = command(r, resolved, time);
        const [closed] = await db.batch([
          db.prepare("UPDATE rooms SET payload=?,expires=0,rev=rev+1 WHERE room=? AND rev=? AND expires>?").bind(JSON.stringify(r), req.room, row.rev, time),
          db.prepare("DELETE FROM room_presence WHERE room=? AND (SELECT expires FROM rooms WHERE room=?)=0").bind(req.room, req.room)
        ]);
        if (closed.meta.changes) return json(state2);
        continue;
      }
      if (req.op === "history") {
        requireThat(r.seats.some((p) => !p.bot && !p.left && p.key === resolved.key), "\u8BF7\u5148\u5165\u5EA7");
        requireThat(req.matchId && req.matchId === r.matchId, "\u672C\u573A\u5DF2\u53D1\u751F\u53D8\u5316");
        requireThat(Number.isSafeInteger(req.after) && req.after >= 0, "\u65E0\u6548\u8BB0\u5F55\u4F4D\u7F6E");
        const rows = await db.prepare("SELECT summary FROM hand_results WHERE room=? AND hand>? AND hand<=? ORDER BY hand LIMIT 50").bind(r.room, Math.max(req.after, (r.firstHand || 1) - 1), r.lastResult?.hand || 0).all();
        return json({ room: r.room, hands: rows.results.map((row2) => JSON.parse(row2.summary)) });
      }
      const previous = r.lastResult?.hand;
      const people = r.seats.slice();
      if (req.op !== "chat" && req.op !== "move") tick(r, time);
      if (req.op === "join" && req.returnMatch) {
        requireThat(req.returnMatch === r.matchId, "\u4E0A\u4E00\u573A\u5DF2\u7ED3\u675F\uFF0C\u8BF7\u91CD\u65B0\u6253\u5F00\u9080\u8BF7\u94FE\u63A5\u52A0\u5165\u65B0\u573A");
        requireThat(owner && (returningPlayer(r, owner) || r.seats.some((s) => s.owner === owner && !s.left)), "\u8BF7\u7528\u539F\u6D4F\u89C8\u5668\u91CD\u65B0\u6253\u5F00\u9080\u8BF7\u94FE\u63A5");
      }
      const state = command(r, resolved, time, owner);
      if (req.op === "chat" || req.op === "showCards") {
        const sender = r.seats.find((s) => !s.left && s.key === resolved.key);
        if (sender) sender.seen = time;
      }
      if (owner && req.op === "join") {
        const seat2 = r.seats.find((p) => p.id === state.me);
        if (!seat2.agent && !seat2.owner) seat2.owner = owner;
      }
      if (state.left && r.lastResult) state.lastResult = r.lastResult;
      const seenChanges = [];
      for (const s of r.seats) {
        if (s.bot || s.left || typeof s.seen !== "number") continue;
        const latest = Math.max(payloadSeen.get(s.id) ?? -Infinity, tableSeen.get(s.id) ?? -Infinity);
        if (s.seen > latest) seenChanges.push([s.id, s.seen]);
      }
      const rollbackSeen = [];
      for (const s of r.seats) {
        if (!s.bot && !s.left && payloadSeen.has(s.id)) {
          const stored = payloadSeen.get(s.id);
          if (s.seen !== stored) {
            rollbackSeen.push([s, s.seen]);
            s.seen = stored;
          }
        }
      }
      let payload = JSON.stringify(r);
      if (payload === row.payload) {
        if (seenChanges.length) {
          await db.batch(seenChanges.map(
            ([seatId, seenVal]) => db.prepare("INSERT INTO room_presence(room,seat,seen) SELECT ?,?,? FROM rooms WHERE room=? AND expires>0 ON CONFLICT(room,seat) DO UPDATE SET seen=excluded.seen WHERE excluded.seen>room_presence.seen").bind(req.room, seatId, seenVal, req.room)
          ));
        }
        return await replyView(req, state);
      }
      for (const [s, currentSeen] of rollbackSeen) s.seen = currentSeen;
      payload = JSON.stringify(r);
      const empty = !r.departed?.length && !r.seats.some((s) => !s.bot && (!s.left || r.matchId && s.owner));
      const write = empty ? db.prepare("DELETE FROM rooms WHERE room=? AND rev=?").bind(req.room, row.rev) : db.prepare("UPDATE rooms SET payload=?,rev=rev+1,expires=? WHERE room=? AND rev=?").bind(payload, now + TTL, req.room, row.rev);
      const activeIds = new Set(r.seats.filter((s) => !s.left && !s.bot).map((s) => s.id));
      const removedPresence = empty ? [] : [...tableSeen.keys()].filter((id) => !activeIds.has(id)).map(
        (seatId) => db.prepare("DELETE FROM room_presence WHERE room=? AND seat=? AND EXISTS(SELECT 1 FROM rooms WHERE room=? AND rev=?)").bind(req.room, seatId, req.room, row.rev + 1)
      );
      const changed = r.lastResult && r.lastResult.hand !== previous;
      const result2 = changed ? (await db.batch([
        ...roomLedgers(db, r, people, [req.room, row.rev]),
        db.prepare("INSERT OR IGNORE INTO hand_results(room,hand,summary) SELECT room,?,? FROM rooms WHERE room=? AND rev=?").bind(r.lastResult.hand, JSON.stringify(r.lastResult), req.room, row.rev),
        write,
        ...removedPresence
      ])).at(-1 - removedPresence.length) : removedPresence.length ? (await db.batch([write, ...removedPresence]))[0] : await write.run();
      if (result2.meta.changes) return await replyView(req, state);
    }
    return json({ error: "\u724C\u684C\u5FD9\uFF0C\u8BF7\u518D\u8BD5\u4E00\u6B21" }, 409);
  } catch (e) {
    if (e.publicMessage || e instanceof SyntaxError) return json({ error: e.publicMessage || "\u8BF7\u6C42\u683C\u5F0F\u6709\u8BEF" }, 400);
    console.error("table:", e.message);
    return json({ error: "\u8FDE\u63A5\u724C\u684C\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5" }, 503);
  }
}

// ../night-table/app/api/archive/route.js
var route_exports2 = {};
__export(route_exports2, {
  GET: () => GET,
  POST: () => POST2,
  dynamic: () => dynamic
});
import { env as env2 } from "../context.mjs";
import { chatGPTSignInPath, chatGPTSignOutPath } from "../context.mjs";
var dynamic = "force-dynamic";
var json2 = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
var idOK = (id) => typeof id === "string" && /^[A-Z2-9]{24}\.[A-Z2-9]{10}$/.test(id);
var invalid = () => json2({ error: "\u8BB0\u5F55\u683C\u5F0F\u6709\u8BEF" }, 400);
async function GET(request) {
  const q = new URL(request.url).searchParams;
  const owner = await account();
  if (q.has("account")) return json2({ owner, login: chatGPTSignInPath("/?archive=1"), logout: chatGPTSignOutPath("/") });
  if (!owner) return json2({ error: "\u8BF7\u767B\u5F55\u540E\u67E5\u770B\u4E91\u7AEF\u8BB0\u5F55" }, 401);
  const db = env2.DB;
  const id = q.get("id");
  if (id !== null) {
    if (!idOK(id)) return invalid();
    const after = Number(q.get("after") || 0);
    if (!Number.isSafeInteger(after) || after < 0) return invalid();
    const { results } = await db.prepare("SELECT summary FROM personal_hands WHERE owner=? AND match=? AND hand>? ORDER BY hand LIMIT 40").bind(owner, id, after).all();
    return json2({ owner, hands: results.map((row) => JSON.parse(row.summary)) });
  }
  const [matches, players2] = await db.batch([
    db.prepare(`SELECT match,meta,MAX(stamp) AS saved,SUM(net) AS net,SUM(played) AS played,
      SUM(hand>0) AS n FROM personal_hands WHERE owner=? GROUP BY match ORDER BY saved DESC LIMIT 150`).bind(owner),
    db.prepare(`SELECT h.match, json_extract(p.value,'$.id') AS seat,
      json_extract(p.value,'$.name') AS name, json_extract(p.value,'$.avatar') AS avatar,
      SUM(json_extract(p.value,'$.net')) AS net
      FROM personal_hands h, json_each(h.summary,'$.players') p
      WHERE h.owner=? AND h.hand>0 AND h.match IN (
        SELECT match FROM personal_hands WHERE owner=? GROUP BY match ORDER BY MAX(stamp) DESC LIMIT 150
      ) GROUP BY h.match,seat`).bind(owner, owner)
  ]);
  const items = new Map(matches.results.map((r) => [r.match, { ...JSON.parse(r.meta), updatedAt: r.saved, count: r.n, played: r.played, net: r.net, standings: [] }]));
  for (const p of players2.results) items.get(p.match)?.standings.push({ id: p.seat, name: p.name, avatar: p.avatar, net: p.net });
  return json2({ owner, items: [...items.values()] });
}
var int = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1e15;
var cards = (arr, max) => Array.isArray(arr) && arr.length <= max && arr.every((c) => typeof c === "string" && /^[2-9TJQKA][shdc]$/.test(c));
var validHand = (h) => h && int(h.hand) && h.hand > 0 && int(h.at) && int(h.pot) && int(h.round) && cards(h.board, 5) && Array.isArray(h.players) && h.players.length >= 2 && h.players.length <= 8 && h.players.every((p) => p && typeof p.id === "string" && typeof p.name === "string" && typeof p.handName === "string" && int(p.avatar) && int(p.total) && int(p.won) && p.net === p.won - p.total && cards(p.cards, h.showdown && !p.folded ? 2 : 0)) && h.players.reduce((a, p) => a + p.net, 0) === 0 && Array.isArray(h.log) && h.log.every((e) => e && typeof e.text === "string");
async function POST2(request) {
  const owner = await account();
  if (!owner) return json2({ error: "\u8BF7\u5148\u767B\u5F55" }, 401);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json" || Number(request.headers.get("content-length")) > 256e3) return invalid();
  const raw = await request.text();
  if (raw.length > 256e3) return invalid();
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return invalid();
  }
  const { meta: m, hands } = body || {};
  if (body?.owner !== owner || !m || !idOK(m.id) || m.me !== m.id.split(".")[1] || !int(m.startedAt) || !int(m.updatedAt) || !int(m.bb) || !int(m.stack) || !int(m.minutes) || typeof m.seatName !== "string" || m.seatName.length > 150 || !Array.isArray(hands) || hands.length > 20 || !hands.every(validHand)) return invalid();
  const db = env2.DB;
  const meta = {
    id: m.id,
    me: m.me,
    seatName: m.seatName,
    local: !!m.local,
    shortDeck: m.shortDeck === true,
    startedAt: m.startedAt,
    updatedAt: m.updatedAt,
    bb: m.bb,
    stack: m.stack,
    buyIn: int(m.buyIn) ? m.buyIn : m.stack,
    minutes: m.minutes,
    left: !!m.left,
    ended: !!m.ended
  };
  const batch = hands.map((h) => storeHand(db, owner, meta, h));
  batch.push(db.prepare(`INSERT INTO personal_hands(owner,match,hand,stamp,net,played,meta,summary)
    VALUES(?,?,0,?,0,0,?,'{}') ON CONFLICT(owner,match,hand) DO UPDATE SET stamp=excluded.stamp,meta=excluded.meta
    WHERE excluded.stamp>=personal_hands.stamp`).bind(owner, m.id, m.updatedAt, JSON.stringify(meta)));
  await db.batch(batch);
  return json2({ saved: true });
}
export {
  route_exports2 as archive,
  route_exports as table
};
