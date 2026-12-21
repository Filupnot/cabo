// Screen states for the gallery, produced by driving the real game engine.
import { Game } from '../../../server/game.js';

const NAMES = ['Phil', 'Sam', 'Alex', 'Jo'];
const ME = 'p0';

let nextId = 1000; // clear of the deck's card ids
const card = (rank, suit = 'S') => ({ id: nextId++, rank, suit });

function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const members = (n) => NAMES.slice(0, n).map((name, i) => ({ id: `p${i}`, name }));
const deal = () => new Game(members(NAMES.length), { starterId: ME, rng: seeded(42) });

function inPlay() {
  const game = deal();
  for (const p of game.players) game.ready(p.id);
  return game;
}

/** Makes `c` the next card drawn from the deck. */
function rig(game, c) {
  game.deck.push(c);
  return game;
}

/** The current player draws and discards. */
function pass(game) {
  const id = game.turn.playerId;
  game.drawDeck(id);
  game.discardDrawn(id);
}

/** Wraps a game in the room state the server would send to `me`. */
function state(game, { me = ME, offline = [], lobby = members(NAMES.length) } = {}) {
  const view = game?.view(me) ?? null;
  view?.players.forEach((p) => (p.connected = !offline.includes(p.id)));
  return {
    t: 'state',
    me,
    hostId: ME,
    joinUrl: __CABO_JOIN_URL__,
    lobby: lobby.map((m) => ({ ...m, connected: !offline.includes(m.id), inGame: !!game?.players.some((p) => p.id === m.id) })),
    game: view,
  };
}

export const stories = {
  Join: () => state(null, { me: null, lobby: members(3) }),

  'Lobby (host)': () => state(null, { offline: ['p3'] }),

  'Peek at bottom two': () => {
    const game = deal();
    game.ready('p1');
    game.ready('p2');
    return state(game);
  },

  'Your turn': () => state(inPlay()),

  'Drew a power card': () => {
    const game = rig(inPlay(), card('J', 'H'));
    game.drawDeck(ME);
    return state(game);
  },

  'Peeking (7/8)': () => {
    const game = rig(inPlay(), card('7', 'D'));
    game.drawDeck(ME);
    game.usePower(ME);
    game.peek(ME, 0);
    return state(game);
  },

  'Black K: look, then swap?': () => {
    const game = rig(inPlay(), card('K', 'S'));
    game.drawDeck(ME);
    game.usePower(ME);
    game.kingLook(ME, 'p2', 1);
    return state(game);
  },

  "Someone else's turn": () => {
    const game = inPlay();
    pass(game);
    game.drawDeck('p1');
    return state(game, { offline: ['p3'] });
  },

  'Snapped: give a card': () => {
    const game = inPlay();
    pass(game);
    game.players[2].slots[3] = card(game.discard.at(-1).rank, 'C');
    game.snap(ME, 'p2', 3);
    return state(game);
  },

  'Penalty cards + a gap': () => {
    const game = inPlay();
    const top = game.discard.at(-1);
    const me = game.players[0];
    me.slots[2] = card(top.rank === '2' ? '3' : '2', 'H');
    game.snap(ME, ME, 2); // wrong: +2 cards in a new column
    me.slots[1] = card(top.rank, 'D');
    game.snap(ME, ME, 1); // right: leaves a gap
    return state(game);
  },

  'Cabo called: your last turn': () => {
    const game = inPlay();
    pass(game);
    game.callCabo('p1');
    pass(game);
    pass(game);
    return state(game);
  },

  Results: () => {
    const game = inPlay();
    game.players[0].slots = [card('A', 'H'), card('K', 'D'), card('2', 'C'), card('JK', null)];
    game.callCabo(ME);
    for (let i = 0; i < 3; i++) pass(game);
    return state(game);
  },
};
