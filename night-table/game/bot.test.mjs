import test from 'node:test';
import assert from 'node:assert/strict';
import { deal, act, legal } from './rules.mjs';
import { decide } from './bot.mjs';

const levels = ['easy', 'normal', 'hard'];

function start(stacks = [2000, 2000]) {
  const seats = stacks.map((stack, index) => ({ id: 'p' + index, stack }));
  return deal(seats, 'p0', 20);
}

function hero(game) {
  return game.players.find(p => p.id === game.actor);
}

function playTo(game, street) {
  while (game.street !== street) {
    assert.ok(game.actor);
    act(game, game.actor, legal(game).call ? 'call' : 'check');
  }
}

function facingShove(street) {
  const game = start();
  playTo(game, street);
  act(game, game.actor, 'raise', legal(game).max);
  return game;
}

test('preflop extremes facing an all-in', () => {
  const game = facingShove('preflop');
  for (const level of levels) {
    hero(game).cards = ['7s', '2d'];
    assert.equal(decide(game, level).move, 'fold');
    hero(game).cards = ['As', 'Ad'];
    assert.equal(decide(game, level).move, 'call');
  }
});

test('the nuts and a locked split both call the river shove', () => {
  const game = facingShove('river');
  for (const level of levels) {
    game.board = ['As', 'Ks', 'Qs', 'Js', '5c'];
    hero(game).cards = ['Ts', '9c'];
    assert.equal(decide(game, level).move, 'call');
    game.board[4] = 'Ts';
    hero(game).cards = ['2c', '9c'];
    assert.equal(decide(game, level).move, 'call');
  }
});

test('decisions never inspect the deck, opponent cards or mutate game state', () => {
  const game = start(Array(8).fill(2000));
  for (const street of ['preflop', 'flop', 'turn', 'river']) {
    playTo(game, street);
    const view = structuredClone(game);
    const hidden = { get() { assert.fail('read hidden cards'); } };
    Object.defineProperty(view, 'deck', hidden);
    for (const p of view.players) {
      if (p.id !== view.actor) Object.defineProperty(p, 'cards', hidden);
      else Object.freeze(p.cards);
      Object.freeze(p);
    }
    Object.freeze(view.players);
    Object.freeze(view.board);
    Object.freeze(view);
    for (const level of levels) assert.ok(decide(view, level).move);
  }
});

test('all difficulty levels finish 2–8 seat hands, including short stacks', () => {
  for (let count = 2; count <= 8; count++) {
    for (let trial = 0; trial < 15; trial++) {
      const stacks = Array.from({ length: count }, (_, i) =>
        trial % 3 ? 2000 : 1 + ((trial + i * 21) % 121));
      const game = start(stacks);
      let turns = 0;
      while (game.actor) {
        const choice = decide(game, levels[trial % 3]);
        assert.ok(++turns < 500);
        act(game, game.actor, choice.move, choice.amount);
      }
      assert.equal(game.street, 'done');
      assert.equal(game.players.reduce((sum, p) => sum + p.stack, 0),
        stacks.reduce((sum, n) => sum + n, 0));
    }
  }
});

test('flop nut flush and open-ended straight draws continue against a half-pot bet on classic and short decks', () => {
  for (const shortDeck of [false, true]) {
    const seats = [{ id: 'p0', stack: 2000 }, { id: 'p1', stack: 2000 }];
    const game = deal(seats, 'p0', 20, shortDeck);
    act(game, game.actor, 'call');
    act(game, game.actor, 'check');
    game.board = shortDeck ? ['7h', '8d', 'Ah'] : ['7h', '8d', '2h'];
    act(game, game.actor, 'raise', 20);
    hero(game).cards = ['Th', '9h'];
    let callsOrRaises = 0;
    for (let i = 0; i < 12; i++) {
      const m = decide(game, 'hard').move;
      if (m === 'call' || m === 'raise') callsOrRaises++;
    }
    assert.ok(callsOrRaises >= 10, `expected monster draw continuation on shortDeck=${shortDeck}, got ${callsOrRaises}/12`);
  }
});
