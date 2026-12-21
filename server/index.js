import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { Room } from './room.js';
import { DEFAULT_PORT, joinUrlFor, qrSvg } from './join.js';

const PORT = Number(process.env.PORT) || DEFAULT_PORT;
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const HEARTBEAT_MS = 10_000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
};

const joinUrl = joinUrlFor(PORT);
const qr = await qrSvg(joinUrl);
const room = new Room({ joinUrl });

const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  if (path === '/qr.svg') {
    res.writeHead(200, { 'content-type': MIME['.svg'] });
    res.end(qr);
    return;
  }
  const file = normalize(join(DIST, path === '/' ? 'index.html' : path));
  if (!file.startsWith(DIST)) {
    res.writeHead(403).end();
    return;
  }
  try {
    const body = await readFile(file);
    const immutable = file.includes(`${DIST}assets/`);
    res.writeHead(200, {
      'content-type': MIME[extname(file)] ?? 'application/octet-stream',
      'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    res.end(body);
  } catch {
    try {
      res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-cache' });
      res.end(await readFile(join(DIST, 'index.html')));
    } catch {
      res.writeHead(500).end('Client not built. Run `npm start`.');
    }
  }
});

const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (socket) => {
  socket.alive = true;
  socket.on('pong', () => (socket.alive = true));
  room.connect(socket);
  socket.on('message', (data) => {
    let msg;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    room.handle(socket, msg);
  });
  socket.on('close', () => room.disconnect(socket));
});

// Phones that sleep or leave the wifi don't always close their sockets; drop the silent ones.
setInterval(() => {
  for (const socket of wss.clients) {
    if (!socket.alive) {
      socket.terminate();
      continue;
    }
    socket.alive = false;
    socket.ping();
  }
}, HEARTBEAT_MS);

server.listen(PORT, '0.0.0.0', async () => {
  console.log(`\nCabo is running. On every phone (same wifi), open:\n\n  ${joinUrl}\n`);
  console.log(await QRCode.toString(joinUrl, { type: 'terminal', small: true }));
});
