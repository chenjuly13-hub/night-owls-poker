import { legal, evaluate, deckFor } from './rules.mjs';

const ranks = '23456789TJQKA';
const levels = {
  easy:   { samples: 12, noise: .16, caution: -.04, aggression: .60 },
  normal: { samples: 34, noise: .06, caution: 0, aggression: .93 },
  hard:   { samples: 64, noise: .02, caution: .01, aggression: 1.07 },
};
const random = () => Math.random();

// Stable tendencies per seat, with independent tightness and aggression.
function style(id) {
  let hash = 0;
  for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
  return { tight: ((hash & 255) / 255 - .5) * .058, bold: ((hash >>> 16) & 255) / 255 };
}

// Preflop playability, calibrated around heads-up strength with a small
// implied-odds bonus for hands that make disguised straights and sets.
function startingHand([a, b], shortDeck) {
  const x = ranks.indexOf(a[0]), y = ranks.indexOf(b[0]);
  const high = Math.max(x, y), low = Math.min(x, y);
  // Keep the existing range scale while accounting for six being the lowest card.
  const relative = r => shortDeck ? (r - 4) * 1.5 : r;
  if (high === low) return .555 + .025 * relative(high);
  return .287 + .021 * relative(high) + .009 * relative(low)
    + (a[1] === b[1] ? .037 : 0)
    + Math.max(0, 4 - high + low) * .008
    + (high === 12 && low < (shortDeck ? 8 : 4) ? .015 : 0);
}

// Estimate strong flop/turn drawing potential (4-flush or open-ended/gutshot straight).
function drawScore(hole, board, shortDeck) {
  if (board.length < 3 || board.length >= 5) return 0;
  const all = [...hole, ...board];
  let bonus = 0;
  for (const card of hole) {
    const suit = card[1];
    if (all.filter(c => c[1] === suit).length === 4) {
      const topRank = Math.max(...hole.filter(c => c[1] === suit).map(c => ranks.indexOf(c[0])));
      bonus = Math.max(bonus, topRank >= 11 ? .085 : .065);
    }
  }
  const holeRanks = new Set(hole.map(c => ranks.indexOf(c[0])));
  const allRanks = new Set(all.map(c => ranks.indexOf(c[0])));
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
  if (windows >= 2) bonus += .07;
  else if (windows === 1) bonus += .028;
  return Math.min(.14, bonus) * (board.length === 3 ? 1 : .58);
}

// Reuse the permutation between samples. Each draw selects uniformly
// from its remaining suffix, weighting opponent range floors by public bets.
// No opponent hole cards or actual deck are ever inspected.
function equity(hole, board, floors, samples, shortDeck) {
  const hand = [...hole, ...board];
  const pool = deckFor(shortDeck).filter(c => !hand.includes(c));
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
        weight *= q >= floor ? 1 + Math.min(.8, (q - floor) * 2.4) : Math.max(.22, .65 - (floor - q) * 1.6);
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

function positionOf(players, buttonId, heroId) {
  const btn = players.findIndex(p => p.id === buttonId);
  const rotated = players.slice(btn + 1).concat(players.slice(0, btn + 1)).filter(p => !p.folded);
  const idx = rotated.findIndex(p => p.id === heroId);
  return rotated.length > 1 && idx >= 0 ? idx / (rotated.length - 1) : 1;
}

export function decide(game, difficulty = 'normal') {
  const limits = legal(game);
  if (!limits) throw new Error('当前没有玩家需要行动');
  const { players, price, bigBlind: bb, board } = game;
  const hero = players.find(p => p.id === game.actor);
  const opponents = players.filter(p => !p.folded && p.id !== hero.id);
  const count = opponents.length + 1;
  const { call, min, max, canRaise } = limits;
  const cfg = levels[difficulty] || levels.normal;
  const { tight, bold } = style(hero.id);
  const noise = (random() * 2 - 1) * cfg.noise;
  const onButton = hero.id === game.button;
  const pos = positionOf(players, game.button, hero.id);
  const bluff = (.018 + .065 * bold) * (.85 + .65 * pos) / (count - 1);
  // Count only money this stack can contest (including folded chips).
  const pot = players.reduce((sum, p) => sum + Math.min(p.total, hero.total + hero.stack), call);
  const odds = call / Math.max(pot, 1);
  let fold, valueBet, steal;
  if (!board.length) {
    const strength = startingHand(hero.cards, game.shortDeck) + noise * .48;
    const pressure = Math.log2(Math.max(price / bb, 1));
    const facingRaise = opponents.some(p => p.bet > bb);
    const posAdj = (onButton || pos >= .7 ? -.032 * pos : (1 - pos) * .038) + (facingRaise && !onButton ? (1 - pos) * .018 : 0);
    const range = Math.min(.738, .45 + .015 * (count - 2) + posAdj + .056 * pressure);
    const discount = Math.max(0, .24 - odds) * .16 + (call < bb ? .03 : 0);
    fold = strength < range + tight + cfg.caution - discount;
    valueBet = strength > .56 + .008 * (count - 2) - .025 * pos + .076 * pressure + tight;
    steal = pressure === 0 && strength > .43 - .03 * pos;
  } else {
    const beforeStreet = game.pot - players.reduce((s, p) => s + p.bet, 0);
    const potBefore = Math.max(bb, beforeStreet);
    const floors = opponents.map(p => {
      const aggr = p.action === '加注' || p.action === '下注' || p.action === '全下';
      if (aggr || (price > 0 && p.bet >= price)) {
        return Math.min(.66, .49 + .11 * Math.min(1.5, Math.max(p.bet || 0, price) / potBefore));
      }
      if (p.action === '跟注' || p.bet > 0) return .40;
      return 0;
    });
    const samples = Math.ceil(cfg.samples * 3 / Math.sqrt(count));
    const estimate = equity(hero.cards, board, floors, samples, game.shortDeck);
    if (board.length === 5 && estimate.alwaysSplit) return { move: call ? 'call' : 'check' };
    const draws = drawScore(hero.cards, board, game.shortDeck);
    const strength = estimate.equity + noise;
    const pressure = Math.min(1.5, price / potBefore);
    const margin = .04 + tight + cfg.caution + .115 * pressure - (call >= hero.stack ? draws * .25 : draws);
    fold = strength < odds + margin;
    valueBet = strength + draws * .6 > .33 + .66 / count + .22 * pressure - .03 * pos + tight;
    steal = (!price || (draws >= .06 && pressure <= .65)) && strength < .95 / count && !players.some(p => !p.folded && !p.stack);
  }
  const semiBluff = board.length >= 3 && board.length < 5 ? drawScore(hero.cards, board, game.shortDeck) : 0;
  const raiseChance = valueBet ? .55 + .43 * bold : steal ? (semiBluff ? .22 + .35 * bold : bluff) : 0;
  if (canRaise && random() < raiseChance * cfg.aggression) {
    const fraction = (board.length ? .38 : .62) + .26 * bold + .21 * random();
    const target = price + Math.round(pot * fraction / bb) * bb;
    const amount = target >= .85 * max ? max : Math.max(min, Math.min(target, max));
    return { move: 'raise', amount };
  }
  return { move: call ? fold ? 'fold' : 'call' : 'check' };
}
