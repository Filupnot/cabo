# Cabo

A card game of memory and nerve for 2–6 players, each on their own phone. One computer runs the server, and everyone on the same wifi joins by scanning a QR code. There is nothing to install on the phones.

Built with Node.js, WebSockets and Svelte.

## Run it

Requires Node.js 20.19+ or 22.12+.

```bash
npm install
npm start
```

The terminal prints a link and a QR code. Scan it on each phone, enter a name, and the host deals.

For a full-screen app icon on iPhone, open the link in Safari and choose **Share → Add to Home Screen**.

Set `PORT` to use a port other than 3000: `PORT=8080 npm start`.

## How to play

These are our house rules, played with a standard deck plus two jokers.

**Goal:** have the lowest total when the cards are revealed.

**Setup:** everyone gets four face-down cards in a 2×2 grid and memorizes their bottom two before play starts.

**On your turn,** do one of these:

- Draw from the deck, then swap the card into your hand or discard it.
- Take the top discard and swap it into your hand.
- Call **Cabo**. Everyone else gets one more turn, then all cards are revealed. Your cards are locked: nobody can swap or snap them.

The lowest total wins, and ties share the win. Each game stands alone.

| Card | Points | Power when discarded on your turn |
|---|---|---|
| Joker | −1 | – |
| Red K | 0 | – |
| A | 1 | – |
| 2–6 | Face value | – |
| 7, 8 | Face value | Peek at one of your cards |
| 9, 10 | Face value | Look at another player's card |
| J, Q | 10 | Swap any two cards without looking |
| Black K | 10 | Look at any card, then optionally swap it with any other |

Powers are optional. They work on a card you just drew from the deck or one you swap out of your hand, but not on snapped cards.

**Snapping:** at any time, even on someone else's turn, you can snap a card that matches the rank of the top discard.

- Your own card: it leaves your hand.
- Another player's card: it leaves their hand, and you give them one of yours.
- Wrong card: everyone sees it, it goes back face down, and you take two penalty cards.

Only the first correct snap of each discard counts, and the player who called Cabo can't snap.

## Development

```bash
npm test          # game rule tests
npm run screens   # gallery of every main screen, no server needed
```

| Path | Contents |
|---|---|
| `server/game.js` | Game rules and each player's private view |
| `server/room.js` | Lobby, seats and reconnecting |
| `shared/cards.js` | Card values and powers |
| `client/` | Svelte app |

The server checks every move and only sends each phone the cards its player may see.

## Limitations

- Meant for a trusted local network: there is one room per server and no accounts.
- Games are kept in memory, so restarting the server clears the lobby and any game in progress.

## License

[MIT](LICENSE). This is an unofficial hobby project, not affiliated with or endorsed by the publisher of any commercial Cabo game.
