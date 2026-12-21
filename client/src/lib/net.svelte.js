// WebSocket connection to the game server, with automatic rejoin.

const TOKEN_KEY = 'cabo.token';
const ERROR_MS = 2500;
const STALE_MS = 2500;

export const net = $state({ connected: false, state: null, error: null });

let token = localStorage.getItem(TOKEN_KEY);
let ws = null;
let retries = 0;
let lastMessageAt = 0;
let errorTimer;

export function connect() {
  if (ws && ws.readyState <= WebSocket.OPEN) return;
  const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws = socket;
  socket.onopen = () => {
    retries = 0;
    net.connected = true;
    socket.send(JSON.stringify({ t: 'hello', token }));
  };
  socket.onmessage = (e) => {
    lastMessageAt = Date.now();
    const msg = JSON.parse(e.data);
    if (msg.t === 'state') net.state = msg;
    else if (msg.t === 'session') {
      token = msg.token;
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } else if (msg.t === 'error') showError(msg.message);
  };
  socket.onclose = () => {
    if (ws !== socket) return;
    ws = null;
    net.connected = false;
    setTimeout(connect, Math.min(3000, 250 * 2 ** retries++));
  };
}

// iOS suspends pages in the background and their sockets can come back half-dead:
// re-say hello on wake and reconnect if the server doesn't answer quickly.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (ws?.readyState !== WebSocket.OPEN) return connect();
  const sentAt = Date.now();
  ws.send(JSON.stringify({ t: 'hello', token }));
  const socket = ws;
  setTimeout(() => {
    if (ws === socket && lastMessageAt < sentAt) socket.close();
  }, STALE_MS);
});

export function showError(message) {
  net.error = message;
  clearTimeout(errorTimer);
  errorTimer = setTimeout(() => (net.error = null), ERROR_MS);
}

export function send(msg) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  else showError('Reconnecting…');
}

export const act = (name, ...args) => send({ t: 'act', name, args });
