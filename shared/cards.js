// Card rules shared by the server (authoritative) and the client (display only).

export const SUITS = ['S', 'H', 'D', 'C'];
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const JOKER = 'JK';
// U+FE0E keeps iOS from rendering the suits as emoji.
export const SUIT_SYMBOL = { S: '♠\uFE0E', H: '♥\uFE0E', D: '♦\uFE0E', C: '♣\uFE0E' };

export function makeDeck() {
  const cards = [];
  let id = 0;
  for (const suit of SUITS) for (const rank of RANKS) cards.push({ id: id++, rank, suit });
  cards.push({ id: id++, rank: JOKER, suit: null }, { id: id++, rank: JOKER, suit: null });
  return cards;
}

export const isRed = (card) => card.suit === 'H' || card.suit === 'D';

export function cardValue(card) {
  switch (card.rank) {
    case JOKER: return -1;
    case 'A': return 1;
    case 'J':
    case 'Q': return 10;
    case 'K': return isRed(card) ? 0 : 10;
    default: return Number(card.rank);
  }
}

/**
 * Power granted when the current player discards the card: straight after drawing it
 * from the deck, or by swapping it out of their hand. Snapped cards and cards taken
 * from the discard pile never grant a power.
 */
export function cardPower(card) {
  switch (card.rank) {
    case '7':
    case '8': return 'peek';
    case '9':
    case '10': return 'spy';
    case 'J':
    case 'Q': return 'swap';
    case 'K': return isRed(card) ? null : 'king';
    default: return null;
  }
}

export const POWER_LABEL = {
  peek: 'Peek at one of your cards',
  spy: "Spy on someone else's card",
  swap: 'Swap any two cards without looking',
  king: 'Look at any card, then maybe swap it with any other',
};

export function cardName(card) {
  if (card.rank === JOKER) return 'Joker';
  return `${card.rank}${SUIT_SYMBOL[card.suit]}`;
}

// Hands are fixed slots laid out in two rows: slot i sits in column i>>1, row i&1.
// The starting 2x2 grid is slots 0..3, so the bottom row is slots 1 and 3.
export const slotColumn = (slot) => slot >> 1;
export const slotRow = (slot) => slot & 1;

export function slotName(slot) {
  const col = slotColumn(slot);
  const row = slotRow(slot) ? 'bottom' : 'top';
  if (col < 2) return `${row}-${col ? 'right' : 'left'}`;
  return `${row} of column ${col + 1}`;
}
