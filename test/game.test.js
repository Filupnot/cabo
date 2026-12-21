import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, GameError } from '../server/game.js';
import { cardValue, cardPower } from '../shared/cards.js';

const c = (rank, suit = 'S', id = Math.random()) => ({ id, rank, suit });

/** A game already in play with chosen hands, discard and deck (deck pops from the end). */
function setup({ hands, discard = [c('5')], deck = [], starter = 0, players = hands.length }) {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'].slice(0, players);
  const game = new Game(ids.map((id) => ({ id, name: id.toUpperCase() })), { starterId: ids[starter] });
  for (const id of ids) game.ready(id);
  game.players.forEach((p, i) => (p.slots = hands[i].map((r) => (r === null ? null : typeof r === 'string' ? c(r) : r))));
  game.discard = discard;
  game.discardSnappable = true;
  game.deck = deck;
  return game;
}

const ranks = (game, id) => game.player(id).slots.map((s) => s?.rank ?? null);

test('card values and powers', () => {
  assert.equal(cardValue(c('K', 'H')), 0);
  assert.equal(cardValue(c('K', 'D')), 0);
  assert.equal(cardValue(c('K', 'S')), 10);
  assert.equal(cardValue(c('Q', 'H')), 10);
  assert.equal(cardValue(c('JK', null)), -1);
  assert.equal(cardValue(c('A')), 1);
  assert.equal(cardPower(c('K', 'H')), null);
  assert.equal(cardPower(c('K', 'C')), 'king');
  assert.equal(cardPower(c('8')), 'peek');
  assert.equal(cardPower(c('10')), 'spy');
  assert.equal(cardPower(c('J')), 'swap');
});

test('deal, peek at bottom row until ready, then play starts', () => {
  const game = new Game([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }], { starterId: 'b' });
  assert.equal(game.deck.length + game.discard.length + 12, 54);
  const mine = game.view('a').players[0].slots;
  assert.deepEqual(mine.map((s) => !!s.rank), [false, true, false, true]);
  assert.ok(game.view('a').players[1].slots.every((s) => s.down));
  game.ready('a');
  assert.ok(game.view('a').players[0].slots.every((s) => s.down));
  assert.equal(game.phase, 'peek');
  game.ready('b');
  game.ready('c');
  assert.equal(game.phase, 'play');
  assert.equal(game.turn.playerId, 'b');
});

test('drawn card is private; swapping discards the old card and passes the turn', () => {
  const game = setup({ hands: [['1', '2', '3', '4'], ['9', '9', '9', '9']], deck: [c('6')] });
  assert.throws(() => game.drawDeck('b'), GameError);
  game.drawDeck('a');
  assert.equal(game.view('a').turn.drawn.rank, '6');
  assert.equal(game.view('b').turn.drawn, null);
  assert.equal(game.view('b').turn.hasDrawn, true);
  game.swapDrawn('a', 2);
  assert.deepEqual(ranks(game, 'a'), ['1', '2', '6', '4']);
  assert.equal(game.discard.at(-1).rank, '3');
  assert.equal(game.turn.playerId, 'b');
});

test('taking the discard swaps it into a slot', () => {
  const game = setup({ hands: [['1', '2', '3', '4'], ['9', '9', '9', '9']], discard: [c('7')] });
  game.takeDiscard('a', 0);
  assert.deepEqual(ranks(game, 'a'), ['7', '2', '3', '4']);
  assert.equal(game.discard.at(-1).rank, '1');
});

test('peek and spy reveal only to the current player, then end the turn', () => {
  const game = setup({ hands: [['1', '2', '3', '4'], ['9', '6', '9', '9']], deck: [c('10'), c('7')] });
  game.drawDeck('a');
  game.usePower('a');
  assert.equal(game.discard.at(-1).rank, '7');
  game.peek('a', 3);
  assert.equal(game.view('a').players[0].slots[3].rank, '4');
  assert.ok(game.view('b').players[0].slots[3].down);
  assert.deepEqual(game.view('b').turn.lookAt, { playerId: 'a', slot: 3 });
  game.done('a');
  game.drawDeck('b');
  game.usePower('b');
  assert.throws(() => game.spy('b', 'b', 0), /someone else/);
  game.spy('b', 'a', 1);
  assert.equal(game.view('b').players[0].slots[1].rank, '2');
  game.done('b');
  assert.equal(game.turn.playerId, 'a');
});

test('J/Q swaps any two cards, including two of one opponent', () => {
  const game = setup({ hands: [['1', '2'], ['3', '4'], ['5', '6']], deck: [c('Q', 'H')] });
  game.drawDeck('a');
  game.usePower('a');
  assert.throws(() => game.blindSwap('a', 'b', 0, 'b', 0), /two different/);
  game.blindSwap('a', 'b', 0, 'c', 1);
  assert.deepEqual(ranks(game, 'b'), ['6', '4']);
  assert.deepEqual(ranks(game, 'c'), ['5', '3']);
  assert.equal(game.turn.playerId, 'b');
});

test('black K looks at a card, then swaps it with any card or keeps it', () => {
  const game = setup({ hands: [['1', '2'], ['3', '4'], ['5', '6']], deck: [c('K', 'C'), c('K', 'S')] });
  game.drawDeck('a');
  game.usePower('a');
  game.kingLook('a', 'b', 1);
  assert.equal(game.view('a').players[1].slots[1].rank, '4');
  game.kingSwap('a', 'c', 0);
  assert.deepEqual(ranks(game, 'b'), ['3', '5']);
  assert.deepEqual(ranks(game, 'c'), ['4', '6']);
  game.drawDeck('b');
  game.usePower('b');
  game.kingLook('b', 'b', 0);
  game.done('b');
  assert.deepEqual(ranks(game, 'b'), ['3', '5']);
  assert.equal(game.turn.playerId, 'c');
});

test('swapping a power card out of your hand grants its power, which can be skipped', () => {
  const game = setup({ hands: [[c('Q', 'H'), '2'], ['3', '4']], deck: [c('5')] });
  game.drawDeck('a');
  game.swapDrawn('a', 0); // discards the Q from a's hand
  assert.equal(game.turn.playerId, 'a');
  assert.equal(game.turn.stage, 'swap');
  game.blindSwap('a', 'b', 0, 'b', 1);
  assert.deepEqual(ranks(game, 'b'), ['4', '3']);
  assert.equal(game.turn.playerId, 'b');

  game.takeDiscard('b', 0); // b takes the Q (no power for the taken card) and discards their 4
  assert.equal(game.turn.playerId, 'a');
  game.players[0].slots[1] = c('8', 'D');
  game.takeDiscard('a', 1); // swaps out an 8: peek
  assert.equal(game.turn.stage, 'peek');
  game.done('a');
  assert.equal(game.turn.playerId, 'b');
});

test('red K has no power', () => {
  const game = setup({ hands: [['1'], ['2']], deck: [c('K', 'H')] });
  game.drawDeck('a');
  assert.throws(() => game.usePower('a'), /no power/);
});

test('correct snap on own card removes it; the same discard cannot be snapped twice', () => {
  const game = setup({ hands: [['9', '2', '9', '4'], ['9', '1']], discard: [c('9', 'H')] });
  game.snap('a', 'a', 0);
  assert.deepEqual(ranks(game, 'a'), [null, '2', '9', '4']);
  assert.throws(() => game.snap('b', 'b', 0), /already been snapped/);
  assert.throws(() => game.snap('a', 'a', 2), /already been snapped/);
});

test('snapping an opponent card owes them one of yours, placed in their first gap', () => {
  const game = setup({ hands: [['1', '2', '3'], ['6', '9', '8']], discard: [c('9', 'H')] });
  game.snap('a', 'b', 1);
  assert.deepEqual(ranks(game, 'b'), ['6', null, '8']);
  assert.equal(game.view('a').pendingGive, 'b');
  assert.throws(() => game.drawDeck('a'), /Give a card/);
  game.give('a', 2);
  assert.deepEqual(ranks(game, 'a'), ['1', '2', null]);
  assert.deepEqual(ranks(game, 'b'), ['6', '3', '8']);
});

test('wrong snap shows the card and adds two penalty cards in new slots', () => {
  const game = setup({ hands: [['1', '2', '3', '4'], ['6', '7']], discard: [c('9')], deck: [c('A'), c('5'), c('K')] });
  game.snap('b', 'a', 0);
  assert.deepEqual(ranks(game, 'a'), ['1', '2', '3', '4']);
  assert.deepEqual(ranks(game, 'b'), ['6', '7', 'K', '5']);
  const event = game.events.find((e) => e.type === 'snap');
  assert.equal(event.ok, false);
  assert.equal(event.card.rank, '1');
  assert.equal(game.discardSnappable, true);
});

test('cabo: everyone else gets one turn, caller is locked, lowest total wins, ties share', () => {
  const game = setup({
    hands: [['A', '2'], [c('K', 'H'), '3'], ['2', 'A'], ['9', '9']],
    discard: [c('3', 'D')],
    deck: [c('4'), c('4'), c('4')],
  });
  game.callCabo('a');
  assert.throws(() => game.snap('a', 'b', 1), /no longer snap/);
  assert.throws(() => game.snap('b', 'a', 1), /locked/);
  game.drawDeck('b');
  game.discardDrawn('b');
  game.drawDeck('c');
  game.discardDrawn('c');
  assert.equal(game.phase, 'play');
  game.drawDeck('d');
  game.discardDrawn('d');
  assert.equal(game.phase, 'over');
  assert.deepEqual(game.result.winners.sort(), ['a', 'b', 'c']);
  assert.equal(game.result.best, 3);
  assert.equal(game.result.nextStarterId, 'a');
  assert.ok(game.view('d').players[0].slots.every((s) => s.rank));
});

test('caller cards cannot be swapped by J/Q', () => {
  const game = setup({ hands: [['1', '2'], ['3', '4'], ['5', '6']], deck: [c('J')] });
  game.callCabo('a');
  game.drawDeck('b');
  game.usePower('b');
  assert.throws(() => game.blindSwap('b', 'a', 0, 'c', 0), /locked/);
  game.blindSwap('b', 'b', 0, 'c', 0);
});

test('tie without the caller: next starter is the first tied player after the caller', () => {
  const game = setup({ hands: [['9'], ['1'], ['1']], deck: [c('4'), c('4')] });
  game.callCabo('a');
  game.drawDeck('b');
  game.discardDrawn('b');
  game.drawDeck('c');
  game.discardDrawn('c');
  assert.deepEqual(game.result.winners, ['b', 'c']);
  assert.equal(game.result.nextStarterId, 'b');
});

test('final reveal waits until owed cards are given', () => {
  const game = setup({ hands: [['1', '2'], ['3', '4'], ['5', '8']], deck: [c('8', 'H'), c('7')] });
  game.callCabo('a');
  game.drawDeck('b');
  game.discardDrawn('b');
  game.drawDeck('c');
  game.usePower('c'); // discards 8♥, c is now choosing a card to peek at
  game.snap('b', 'c', 1); // b snaps c's 8 and owes c a card
  game.peek('c', 0);
  game.done('c'); // last turn over, but b still owes c
  assert.equal(game.phase, 'play');
  assert.equal(game.ending, true);
  assert.throws(() => game.snap('c', 'b', 0), /can't snap/);
  game.give('b', 0);
  assert.equal(game.phase, 'over');
  assert.deepEqual(ranks(game, 'c'), ['5', '3']);
});

test('snapping during the last turn delays the reveal until the give', () => {
  const game = setup({ hands: [['1', '2'], ['3', '4'], ['5', '4']], discard: [c('4', 'D')], deck: [c('8')] });
  game.callCabo('a');
  game.snap('c', 'b', 1); // c snaps b's 4, owes b a card
  game.drawDeck('b');
  game.discardDrawn('b'); // c's final turn, but c must give first
  assert.throws(() => game.drawDeck('c'), /Give a card/);
  game.give('c', 0);
  game.drawDeck('c');
  assert.equal(game.phase, 'play');
});

test('empty deck reshuffles the discard pile, keeping the top card', () => {
  const game = setup({ hands: [['1'], ['2']], discard: [c('3'), c('4'), c('5')], deck: [] });
  game.drawDeck('a');
  assert.equal(game.discard.length, 1);
  assert.equal(game.discard[0].rank, '5');
  assert.equal(game.deck.length, 1);
});

test('a player with no cards keeps playing', () => {
  const game = setup({ hands: [['9'], ['2', '3']], discard: [c('9', 'H')], deck: [c('6'), c('6')] });
  game.snap('a', 'a', 0);
  assert.equal(game.phase, 'play');
  assert.throws(() => game.takeDiscard('a', 0), /no card/);
  game.drawDeck('a');
  game.discardDrawn('a');
  assert.equal(game.turn.playerId, 'b');
});
