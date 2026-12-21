// Renders the home-screen icons (client/public/icon-*.png) without image libraries.
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(x, y);
      raw.set([r, g, b, 255], y * (size * 4 + 1) + 1 + x * 4);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Scene in 512-unit space: two tilted cards on felt.
const card = (cx, cy, deg) => ({ cx, cy, cos: Math.cos((-deg * Math.PI) / 180), sin: Math.sin((-deg * Math.PI) / 180) });
const back = card(205, 250, -14);
const front = card(305, 268, 10);
const local = (c, x, y) => {
  const dx = x - c.cx, dy = y - c.cy;
  return [dx * c.cos - dy * c.sin, dx * c.sin + dy * c.cos];
};
const inCard = (u, v, w = 95, h = 135, r = 18) => {
  const qx = Math.abs(u) - (w - r), qy = Math.abs(v) - (h - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) <= r;
};

function scene(x, y) {
  let color = [Math.round(23 - (y / 512) * 12), Math.round(115 - (y / 512) * 54), Math.round(74 - (y / 512) * 38)];
  let [u, v] = local(back, x, y);
  if (inCard(u, v)) color = inCard(u, v, 82, 122, 10) ? ((Math.floor((u + v) / 14) & 1) ? [165, 29, 45] : [134, 20, 37]) : [244, 239, 228];
  [u, v] = local(front, x, y);
  if (inCard(u + 3, v - 6)) color = color.map((c) => Math.round(c * 0.6));
  if (inCard(u, v)) color = Math.abs(u) / 48 + Math.abs(v) / 66 <= 1 ? [200, 16, 46] : [253, 252, 247];
  return color;
}

for (const size of [180, 512]) {
  const s = 512 / size;
  writeFileSync(
    new URL(`../client/public/icon-${size}.png`, import.meta.url),
    png(size, (x, y) => {
      const acc = [0, 0, 0];
      for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        scene((x + ox) * s, (y + oy) * s).forEach((c, i) => (acc[i] += c / 4));
      }
      return acc.map(Math.round);
    }),
  );
}
