import { networkInterfaces } from 'node:os';
import QRCode from 'qrcode';

export const DEFAULT_PORT = 3000;

/** The URL phones on the same wifi use to reach this Mac. */
export function joinUrlFor(port) {
  for (const addrs of Object.values(networkInterfaces())) {
    for (const a of addrs ?? []) if (a.family === 'IPv4' && !a.internal) return `http://${a.address}:${port}/`;
  }
  return `http://localhost:${port}/`;
}

export const qrSvg = (url) =>
  QRCode.toString(url, { type: 'svg', margin: 1, color: { dark: '#0b3d24', light: '#ffffff' } });
