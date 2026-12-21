import { randomUUID } from 'node:crypto';
import { Game, GameError, MIN_PLAYERS, MAX_PLAYERS } from './game.js';

const NAME_LIMIT = 16;

// Game methods a client may call, with the argument count each takes after the player id.
const ACTIONS = {
  ready: 0,
  drawDeck: 0,
  takeDiscard: 1,
  swapDrawn: 1,
  discardDrawn: 0,
  usePower: 0,
  peek: 1,
  spy: 2,
  blindSwap: 4,
  kingLook: 2,
  kingSwap: 2,
  done: 0,
  callCabo: 0,
  snap: 2,
  give: 1,
};

/** The single lobby on this server: members, seating, and the current game. */
export class Room {
  constructor({ joinUrl, rng } = {}) {
    this.joinUrl = joinUrl;
    this.rng = rng;
    this.members = []; // seat order: { id, token, name, sockets: Set }
    this.sockets = new Set();
    this.game = null;
    this.lastResult = null;
  }

  get hostId() {
    return this.members.find((m) => m.sockets.size)?.id ?? null;
  }

  inGame(id) {
    return !!this.game?.players.some((p) => p.id === id);
  }

  connect(socket) {
    socket.member = null;
    this.sockets.add(socket);
  }

  disconnect(socket) {
    this.sockets.delete(socket);
    socket.member?.sockets.delete(socket);
    socket.member = null;
    this.broadcast();
  }

  handle(socket, msg) {
    try {
      this.dispatch(socket, msg);
    } catch (err) {
      if (!(err instanceof GameError)) throw err;
      send(socket, { t: 'error', message: err.message });
      return;
    }
    this.broadcast();
  }

  dispatch(socket, msg) {
    const member = socket.member;
    switch (msg?.t) {
      case 'hello': {
        const known = msg.token && this.members.find((m) => m.token === msg.token);
        if (known) this.bind(socket, known);
        else send(socket, { t: 'session', token: null });
        return;
      }
      case 'join': {
        if (member) throw new GameError('You already joined');
        const name = String(msg.name ?? '').trim().slice(0, NAME_LIMIT);
        if (!name) throw new GameError('Enter a name');
        const created = { id: randomUUID(), token: randomUUID(), name, sockets: new Set() };
        this.members.push(created);
        this.bind(socket, created);
        return;
      }
    }
    if (!member) throw new GameError('Join first');
    const isHost = member.id === this.hostId;

    switch (msg.t) {
      case 'leave':
      case 'kick': {
        const target = msg.t === 'leave' ? member : this.members.find((m) => m.id === msg.id);
        if (!target) throw new GameError('No such player');
        if (msg.t === 'kick' && !isHost) throw new GameError('Only the host can remove players');
        if (this.inGame(target.id) && this.game.phase !== 'over') throw new GameError("Can't leave during a game");
        this.members.splice(this.members.indexOf(target), 1);
        for (const s of target.sockets) {
          s.member = null;
          send(s, { t: 'session', token: null });
        }
        return;
      }
      case 'start': {
        if (!isHost) throw new GameError('Only the host can start');
        if (this.game && this.game.phase !== 'over') throw new GameError('A game is already running');
        const players = this.members.filter((m) => m.sockets.size);
        if (players.length < MIN_PLAYERS) throw new GameError(`Need at least ${MIN_PLAYERS} players`);
        if (players.length > MAX_PLAYERS) throw new GameError(`At most ${MAX_PLAYERS} players`);
        const rng = this.rng ?? Math.random;
        const starterId = this.lastResult?.nextStarterId ?? players[Math.floor(rng() * players.length)].id;
        this.game = new Game(players, { starterId, rng });
        return;
      }
      case 'endGame': {
        if (!isHost) throw new GameError('Only the host can end the game');
        this.game = null;
        return;
      }
      case 'act': {
        const arity = ACTIONS[msg.name];
        if (arity === undefined || !Array.isArray(msg.args) || msg.args.length !== arity) {
          throw new GameError('Unknown action');
        }
        if (!this.game || !this.inGame(member.id)) throw new GameError("You're not in this game");
        this.game[msg.name](member.id, ...msg.args);
        if (this.game.result) this.lastResult = this.game.result;
        return;
      }
      default:
        throw new GameError('Unknown message');
    }
  }

  bind(socket, member) {
    socket.member?.sockets.delete(socket);
    socket.member = member;
    member.sockets.add(socket);
    send(socket, { t: 'session', token: member.token });
  }

  stateFor(member) {
    const connected = (id) => !!this.members.find((m) => m.id === id)?.sockets.size;
    let game = null;
    if (this.game) {
      game = this.game.view(member?.id);
      for (const p of game.players) p.connected = connected(p.id);
    }
    return {
      t: 'state',
      me: member?.id ?? null,
      hostId: this.hostId,
      joinUrl: this.joinUrl,
      lobby: this.members.map((m) => ({ id: m.id, name: m.name, connected: m.sockets.size > 0, inGame: this.inGame(m.id) })),
      game,
    };
  }

  /** Every socket gets its own view; sockets that haven't joined see the lobby so they can pick a name. */
  broadcast() {
    for (const s of this.sockets) send(s, this.stateFor(s.member));
  }
}

function send(socket, msg) {
  if (socket.readyState === 1) socket.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
}
