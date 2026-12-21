import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { DEFAULT_PORT, joinUrlFor, qrSvg } from './server/join.js';

const joinUrl = joinUrlFor(DEFAULT_PORT);

/** In dev (and the screen gallery) serve the join QR code without needing the game server. */
const devQr = {
  name: 'cabo-dev-qr',
  configureServer(server) {
    server.middlewares.use('/qr.svg', async (_req, res) => {
      res.setHeader('content-type', 'image/svg+xml');
      res.end(await qrSvg(joinUrl));
    });
  },
};

export default defineConfig({
  root: 'client',
  plugins: [svelte(), devQr],
  define: { __CABO_JOIN_URL__: JSON.stringify(joinUrl) },
  build: { outDir: '../dist', emptyOutDir: true },
  server: { proxy: { '/ws': { target: `ws://localhost:${DEFAULT_PORT}`, ws: true } } },
});
