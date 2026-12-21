<script>
  import { net } from './lib/net.svelte.js';
  import Lobby from './Lobby.svelte';
  import Table from './Table.svelte';

  const s = $derived(net.state);
  const playing = $derived(!!s?.me && !!s.game?.players.some((p) => p.id === s.me));
</script>

{#if !s}
  <div class="center"><h1 class="title">CABO</h1><p>Connecting…</p></div>
{:else if playing}
  <Table />
{:else}
  <Lobby />
{/if}

{#if s && !net.connected}
  <div class="banner">Reconnecting…</div>
{/if}
{#if net.error}
  <div class="toast" role="alert">{net.error}</div>
{/if}

<style>
  .center {
    min-height: 100dvh;
    display: grid;
    place-content: center;
    text-align: center;
  }
  .center h1 {
    font-size: 3.5rem;
    margin: 0;
  }
  .banner {
    position: fixed;
    top: env(safe-area-inset-top);
    left: 0;
    right: 0;
    text-align: center;
    background: var(--danger);
    color: white;
    font-weight: 700;
    padding: 4px;
    z-index: 50;
  }
  .toast {
    position: fixed;
    left: 50%;
    bottom: calc(env(safe-area-inset-bottom) + 90px);
    transform: translateX(-50%);
    background: rgba(20, 20, 20, 0.92);
    padding: 0.6em 1em;
    border-radius: 12px;
    font-weight: 600;
    z-index: 50;
    max-width: 90vw;
    text-align: center;
  }
</style>
