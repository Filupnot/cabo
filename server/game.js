import { makeDeck, cardValue, cardPower, cardName, slotName } from '../shared/cards.js';

export class GameError extends Error {}
const fail = (message) => {
  throw new GameError(message);
};

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
const HAND_SIZE = 4;
const PEEK_SLOTS = [1, 3];
const SNAP_PENALTY = 2;
const LOG_LIMIT = 60;
const EVENT_LIMIT = 30;

// Turn stages that are waiting on the current player to choose a target for a power.
const POWER_STAGES = ['peek', 'spy', 'swap', 'king'];
// Stages where the current player is looking at a card.
const LOOK_STAGES = ['reveal', 'king-decide'];

function shuffle(cards, rng) {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

const publicCard = (card) => ({ id: card.id, rank: card.rank, suit: card.suit });

/**
 * One game of Cabo. Server-authoritative: every action is validated here and
 * `view(playerId)` exposes only what that player is allowed to see.
 */
export class Game {
  constructor(players, { starterId, rng = Math.random } = {}) {
    if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
      fail(`Cabo needs ${MIN_PLAYERS}–${MAX_PLAYERS} players`);
    }
    this.rng = rng;
    this.deck = shuffle(makeDeck(), rng);
    this.players = players.map(({ id, name }) => ({ id, name, slots: [], ready: false }));
    for (let i = 0; i < HAND_SIZE; i++) for (const p of this.players) p.slots.push(this.deck.pop());
    this.discard = [this.deck.pop()];
    this.discardSnappable = true;
    this.phase = 'peek';
    this.turnIndex = Math.max(0, this.players.findIndex((p) => p.id === starterId));
    this.turn = null;
    this.caller = null;
    this.pendingGives = new Map(); // snapper id -> recipient id
    this.ending = false; // final turn is over but gives are still owed
    this.result = null;
    this.log = [];
    this.events = [];
    this.seq = 0;
  }

  // ---------- helpers ----------

  player(id) {
    return this.players.find((p) => p.id === id) ?? fail('Unknown player');
  }

  get current() {
    return this.players[this.turnIndex];
  }

  note(text) {
    this.log.push({ seq: ++this.seq, text });
    if (this.log.length > LOG_LIMIT) this.log.shift();
  }

  emit(type, data = {}) {
    this.events.push({ seq: ++this.seq, type, ...data });
    if (this.events.length > EVENT_LIMIT) this.events.shift();
  }

  cardAt(player, slot) {
    if (!Number.isInteger(slot)) fail('Pick a card');
    return player.slots[slot] ?? fail('There is no card there');
  }

  hasCards(player) {
    return player.slots.some((c) => c !== null);
  }

  /** Puts a card into the first empty slot (or a new one) and returns the slot index. */
  place(player, card) {
    let slot = player.slots.indexOf(null);
    if (slot === -1) slot = player.slots.length;
    player.slots[slot] = card;
    return slot;
  }

  locate(cardId) {
    for (const player of this.players) {
      const slot = player.slots.findIndex((c) => c?.id === cardId);
      if (slot !== -1) return { player, slot };
    }
    return null;
  }

  drawFromDeck() {
    if (this.deck.length === 0 && this.discard.length > 1) {
      const top = this.discard.pop();
      this.deck = shuffle(this.discard, this.rng);
      this.discard = [top];
      this.note('The deck ran out, so the discard pile was shuffled into a new deck.');
    }
    return this.deck.pop() ?? null;
  }

  pushDiscard(card) {
    this.discard.push(card);
    this.discardSnappable = true;
  }

  /**
   * Discards a card swapped out of the current player's hand. A power card lets them
   * use its power (skippable with `done`); otherwise the turn ends.
   */
  discardSwappedOut(player, card) {
    this.pushDiscard(card);
    const power = cardPower(card);
    if (power && this.powerUsable(player, power)) {
      this.turn.stage = power;
      this.note(`${player.name} can use the ${cardName(card)}'s power.`);
      return;
    }
    this.endTurn();
  }

  requireTurn(playerId, ...stages) {
    if (this.phase !== 'play' || this.ending || !this.turn) fail('The game is not in play');
    if (this.current.id !== playerId) fail("It's not your turn");
    if (this.pendingGives.has(playerId)) fail('Give a card to finish your snap first');
    if (!stages.includes(this.turn.stage)) fail("You can't do that right now");
    return this.current;
  }

  startTurn() {
    this.turn = { playerId: this.current.id, stage: 'start', drawn: null, look: null };
    this.emit('turn', { playerId: this.current.id });
  }

  endTurn() {
    this.turnIndex = (this.turnIndex + 1) % this.players.length;
    if (this.caller && this.current.id === this.caller) {
      this.turn = null;
      this.ending = true;
      this.finishIfSettled();
      return;
    }
    this.startTurn();
  }

  finishIfSettled() {
    if (!this.ending) return;
    if (this.pendingGives.size) {
      const owing = [...this.pendingGives.keys()].map((id) => this.player(id).name).join(', ');
      this.note(`Waiting for ${owing} to give a card before cards are revealed.`);
      return;
    }
    this.phase = 'over';
    const scores = this.players.map((p) => ({
      id: p.id,
      name: p.name,
      total: p.slots.reduce((sum, c) => sum + (c ? cardValue(c) : 0), 0),
      cards: p.slots.filter(Boolean).length,
    }));
    const best = Math.min(...scores.map((s) => s.total));
    const winners = scores.filter((s) => s.total === best).map((s) => s.id);
    let nextStarterId = winners[0];
    if (winners.length > 1) {
      // Ties: the caller starts if tied; otherwise the first tied player after the caller.
      const callerIndex = this.players.findIndex((p) => p.id === this.caller);
      for (let i = 0; i < this.players.length; i++) {
        const id = this.players[(callerIndex + i) % this.players.length].id;
        if (winners.includes(id)) {
          nextStarterId = id;
          break;
        }
      }
    }
    this.result = { scores, winners, best, nextStarterId };
    const names = winners.map((id) => this.player(id).name).join(' & ');
    this.note(`${names} ${winners.length > 1 ? 'tie' : 'wins'} with ${best}.`);
    this.emit('over');
  }

  pruneGives() {
    for (const [snapperId] of this.pendingGives) {
      if (!this.hasCards(this.player(snapperId))) this.pendingGives.delete(snapperId);
    }
    this.finishIfSettled();
  }

  powerUsable(player, power) {
    switch (power) {
      case 'peek': return this.hasCards(player);
      case 'spy': return this.players.some((p) => p !== player && this.hasCards(p));
      case 'swap': return this.swappableCount() >= 2;
      case 'king': return this.players.some((p) => this.hasCards(p));
      default: return false;
    }
  }

  swappableCount() {
    return this.players
      .filter((p) => p.id !== this.caller)
      .reduce((n, p) => n + p.slots.filter(Boolean).length, 0);
  }

  /** Swaps two distinct cards anywhere on the table, except the Cabo caller's. */
  swapCards(a, aSlot, b, bSlot) {
    if (a === b && aSlot === bSlot) fail('Pick two different cards');
    for (const p of [a, b]) {
      if (p.id === this.caller) fail(`${p.name} called Cabo, so their cards are locked`);
    }
    const aCard = this.cardAt(a, aSlot);
    const bCard = this.cardAt(b, bSlot);
    a.slots[aSlot] = bCard;
    b.slots[bSlot] = aCard;
    this.emit('swap', { a: { playerId: a.id, slot: aSlot }, b: { playerId: b.id, slot: bSlot } });
  }

  describeCard(viewer, owner, slot) {
    return `${owner === viewer ? 'their own' : `${owner.name}'s`} ${slotName(slot)} card`;
  }

  // ---------- setup ----------

  ready(playerId) {
    if (this.phase !== 'peek') fail('The game has already started');
    const player = this.player(playerId);
    player.ready = true;
    if (this.players.every((p) => p.ready)) {
      this.phase = 'play';
      this.note(`Everyone is ready. ${this.current.name} goes first.`);
      this.startTurn();
    }
  }

  // ---------- turn actions ----------

  drawDeck(playerId) {
    const player = this.requireTurn(playerId, 'start');
    const card = this.drawFromDeck() ?? fail('The deck is empty');
    Object.assign(this.turn, { stage: 'drawn', drawn: card });
    this.note(`${player.name} drew from the deck.`);
  }

  takeDiscard(playerId, slot) {
    const player = this.requireTurn(playerId, 'start');
    if (!this.discard.length) fail('The discard pile is empty');
    const old = this.cardAt(player, slot);
    const taken = this.discard.pop();
    player.slots[slot] = taken;
    this.note(`${player.name} took the ${cardName(taken)} and discarded their ${slotName(slot)} card (${cardName(old)}).`);
    this.emit('replace', { playerId, slot });
    this.discardSwappedOut(player, old);
  }

  swapDrawn(playerId, slot) {
    const player = this.requireTurn(playerId, 'drawn');
    const old = this.cardAt(player, slot);
    player.slots[slot] = this.turn.drawn;
    this.turn.drawn = null;
    this.note(`${player.name} swapped the drawn card into their ${slotName(slot)} slot and discarded ${cardName(old)}.`);
    this.emit('replace', { playerId, slot });
    this.discardSwappedOut(player, old);
  }

  discardDrawn(playerId) {
    const player = this.requireTurn(playerId, 'drawn');
    const card = this.turn.drawn;
    this.turn.drawn = null;
    this.pushDiscard(card);
    this.note(`${player.name} discarded ${cardName(card)}.`);
    this.endTurn();
  }

  usePower(playerId) {
    const player = this.requireTurn(playerId, 'drawn');
    const card = this.turn.drawn;
    const power = cardPower(card) ?? fail('That card has no power');
    if (!this.powerUsable(player, power)) fail('There is no card to use that power on');
    this.turn.drawn = null;
    this.turn.stage = power;
    this.pushDiscard(card);
    this.note(`${player.name} discarded ${cardName(card)} to use its power.`);
  }

  peek(playerId, slot) {
    const player = this.requireTurn(playerId, 'peek');
    const card = this.cardAt(player, slot);
    Object.assign(this.turn, { stage: 'reveal', look: card.id });
    this.note(`${player.name} peeked at their ${slotName(slot)} card.`);
  }

  spy(playerId, targetId, slot) {
    const player = this.requireTurn(playerId, 'spy');
    const target = this.player(targetId);
    if (target === player) fail("Spy on someone else's card");
    const card = this.cardAt(target, slot);
    Object.assign(this.turn, { stage: 'reveal', look: card.id });
    this.note(`${player.name} spied on ${target.name}'s ${slotName(slot)} card.`);
  }

  /** J/Q: swap any two cards on the table without looking. */
  blindSwap(playerId, aId, aSlot, bId, bSlot) {
    const player = this.requireTurn(playerId, 'swap');
    const a = this.player(aId);
    const b = this.player(bId);
    this.swapCards(a, aSlot, b, bSlot);
    this.note(`${player.name} swapped ${this.describeCard(player, a, aSlot)} with ${this.describeCard(player, b, bSlot)}.`);
    this.endTurn();
  }

  /** Black K, step 1: look at any card. */
  kingLook(playerId, targetId, slot) {
    const player = this.requireTurn(playerId, 'king');
    const target = this.player(targetId);
    const card = this.cardAt(target, slot);
    Object.assign(this.turn, { stage: 'king-decide', look: card.id });
    this.note(`${player.name} looked at ${this.describeCard(player, target, slot)}.`);
  }

  /** Black K, step 2 (optional): swap the card looked at with any other card. */
  kingSwap(playerId, otherId, otherSlot) {
    const player = this.requireTurn(playerId, 'king-decide');
    const looked = this.locate(this.turn.look) ?? fail('That card is gone');
    const other = this.player(otherId);
    this.swapCards(looked.player, looked.slot, other, otherSlot);
    this.note(`${player.name} swapped ${this.describeCard(player, looked.player, looked.slot)} with ${this.describeCard(player, other, otherSlot)}.`);
    this.endTurn();
  }

  /** Finishes a look, or skips a power / the king swap. */
  done(playerId) {
    const player = this.requireTurn(playerId, ...LOOK_STAGES, ...POWER_STAGES);
    if (POWER_STAGES.includes(this.turn.stage)) this.note(`${player.name} skipped the power.`);
    this.endTurn();
  }

  callCabo(playerId) {
    const player = this.requireTurn(playerId, 'start');
    if (this.caller) fail('Cabo has already been called');
    this.caller = playerId;
    this.note(`${player.name} called CABO! Everyone else gets one more turn.`);
    this.emit('cabo', { playerId });
    this.endTurn();
  }

  // ---------- snapping (any player, any time during play) ----------

  snap(playerId, targetId, slot) {
    if (this.phase !== 'play' || this.ending) fail("You can't snap right now");
    const snapper = this.player(playerId);
    if (playerId === this.caller) fail('You called Cabo, so you can no longer snap');
    if (this.pendingGives.has(playerId)) fail('Give a card to finish your last snap first');
    const target = this.player(targetId);
    if (targetId === this.caller) fail(`${target.name} called Cabo, so their cards are locked`);
    const top = this.discard.at(-1);
    if (!top || !this.discardSnappable) fail('That discard has already been snapped');
    const card = this.cardAt(target, slot);
    const whose = target === snapper ? 'their own' : `${target.name}'s`;

    if (card.rank === top.rank) {
      target.slots[slot] = null;
      this.discard.push(card);
      this.discardSnappable = false;
      this.note(`${snapper.name} snapped ${whose} ${slotName(slot)} card: ${cardName(card)}!`);
      this.emit('snap', { by: playerId, playerId: targetId, slot, card: publicCard(card), ok: true });
      if (target !== snapper && this.hasCards(snapper)) this.pendingGives.set(playerId, targetId);
      this.pruneGives();
      return;
    }

    const penalty = [];
    for (let i = 0; i < SNAP_PENALTY; i++) {
      const extra = this.drawFromDeck();
      if (extra) penalty.push(this.place(snapper, extra));
    }
    this.note(`${snapper.name} tried to snap ${whose} ${slotName(slot)} card, but it was ${cardName(card)}. +${penalty.length} penalty cards.`);
    this.emit('snap', { by: playerId, playerId: targetId, slot, card: publicCard(card), ok: false });
    this.emit('penalty', { playerId, slots: penalty });
  }

  give(playerId, slot) {
    const recipientId = this.pendingGives.get(playerId) ?? fail('You do not owe anyone a card');
    const giver = this.player(playerId);
    const recipient = this.player(recipientId);
    const card = this.cardAt(giver, slot);
    giver.slots[slot] = null;
    const toSlot = this.place(recipient, card);
    this.pendingGives.delete(playerId);
    this.note(`${giver.name} gave their ${slotName(slot)} card to ${recipient.name}.`);
    this.emit('give', { from: { playerId, slot }, to: { playerId: recipientId, slot: toSlot } });
    this.finishIfSettled();
  }

  // ---------- per-player view ----------

  view(viewerId) {
    const lookStage = this.turn && this.turn.playerId === viewerId && LOOK_STAGES.includes(this.turn.stage);
    const visible = (owner, slot, card) => {
      if (this.phase === 'over') return true;
      if (this.phase === 'peek') return owner.id === viewerId && !owner.ready && PEEK_SLOTS.includes(slot);
      return lookStage && this.turn.look === card.id;
    };
    const looked = this.turn?.look != null ? this.locate(this.turn.look) : null;
    const mine = this.turn?.playerId === viewerId;
    return {
      phase: this.phase,
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        ready: p.ready,
        slots: p.slots.map((card, slot) => (card === null ? null : visible(p, slot, card) ? publicCard(card) : { down: true })),
      })),
      deckCount: this.deck.length,
      discardTop: this.discard.length ? publicCard(this.discard.at(-1)) : null,
      discardSnappable: this.discardSnappable,
      turn: this.turn && {
        playerId: this.turn.playerId,
        stage: this.turn.stage,
        hasDrawn: this.turn.drawn !== null,
        drawn: mine && this.turn.drawn ? publicCard(this.turn.drawn) : null,
        drawnPower: mine && this.turn.drawn ? cardPower(this.turn.drawn) : null,
        lookAt: looked && LOOK_STAGES.includes(this.turn.stage) ? { playerId: looked.player.id, slot: looked.slot } : null,
      },
      caller: this.caller,
      ending: this.ending,
      pendingGive: this.pendingGives.get(viewerId) ?? null,
      owing: [...this.pendingGives.keys()],
      result: this.result,
      log: this.log,
      events: this.events,
    };
  }
}
