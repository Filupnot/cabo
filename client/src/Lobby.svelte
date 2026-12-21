<script>
  import { net, send } from './lib/net.svelte.js';

  const MAX_PLAYERS = 6;
  const s = $derived(net.state);
  const isHost = $derived(s.me && s.me === s.hostId);
  const connected = $derived(s.lobby.filter((m) => m.connected).length);
  const gameRunning = $derived(s.game && s.game.phase !== 'over');
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;

  let name = $state(localStorage.getItem('cabo.name') ?? '');
  let confirmEnd = $state(false);

  function join(e) {
    e.preventDefault();
    localStorage.setItem('cabo.name', name.trim());
    send({ t: 'join', name });
  }
</script>

<main>
  <h1 class="title">CABO</h1>

  {#if !s.me}
    <form class="panel" onsubmit={join}>
      <label for="name">Your name</label>
      <input id="name" type="text" bind:value={name} maxlength="16" autocomplete="nickname" placeholder="e.g. Sam" />
      <button class="btn gold" disabled={!name.trim()}>Join table</button>
    </form>
  {/if}

  <section class="panel">
    <h2>Players</h2>
    {#if !s.lobby.length}
      <p class="muted">Nobody here yet.</p>
    {/if}
    <ul>
      {#each s.lobby as m (m.id)}
        <li class={{ offline: !m.connected }}>
          <span class="dot"></span>
          <span class="name">{m.name}{m.id === s.me ? ' (you)' : ''}</span>
          {#if m.id === s.hostId}<span class="tag">host</span>{/if}
          {#if m.inGame && gameRunning}<span class="tag">playing</span>{/if}
          {#if isHost && m.id !== s.me && !(m.inGame && gameRunning)}
            <button class="btn ghost small" onclick={() => send({ t: 'kick', id: m.id })}>Remove</button>
          {/if}
        </li>
      {/each}
    </ul>

    {#if gameRunning}
      <p class="muted">A game is in progress. You'll be dealt in to the next one.</p>
      {#if isHost}
        <button class="btn ghost small" onclick={() => (confirmEnd ? send({ t: 'endGame' }) : (confirmEnd = true))}>
          {confirmEnd ? 'Sure? This ends it for everyone' : 'End that game'}
        </button>
      {/if}
    {:else if isHost}
      <button
        class="btn gold wide"
        disabled={connected < 2 || connected > MAX_PLAYERS}
        onclick={() => send({ t: 'start' })}
      >
        {connected < 2 ? 'Waiting for players…' : connected > MAX_PLAYERS ? `Max ${MAX_PLAYERS} players` : `Deal ${connected} players`}
      </button>
    {:else if s.me}
      <p class="muted">Waiting for {s.lobby.find((m) => m.id === s.hostId)?.name ?? 'the host'} to deal…</p>
    {/if}
    {#if s.me && !(gameRunning && s.lobby.find((m) => m.id === s.me)?.inGame)}
      <button class="btn ghost small leave" onclick={() => send({ t: 'leave' })}>Leave</button>
    {/if}
  </section>

  <section class="panel invite">
    <h2>Invite friends on this wifi</h2>
    <img src="/qr.svg" alt="QR code to join" />
    <code>{s.joinUrl}</code>
    {#if !standalone}
      <p class="muted">Tip: in Safari tap <b>Share → Add to Home Screen</b> to get a full-screen Cabo app.</p>
    {/if}
  </section>
</main>

<style>
  main {
    max-width: 440px;
    margin: 0 auto;
    padding: 1rem;
    display: grid;
    gap: 1rem;
  }
  h1 {
    text-align: center;
    font-size: 3rem;
    margin: 0.5rem 0 0;
  }
  h2 {
    margin: 0 0 0.6rem;
    font-size: 1rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--muted);
  }
  form {
    display: grid;
    gap: 0.7rem;
  }
  label {
    font-weight: 700;
  }
  ul {
    list-style: none;
    margin: 0 0 1rem;
    padding: 0;
    display: grid;
    gap: 0.5rem;
  }
  li {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 1.1rem;
  }
  li .name {
    flex: 1;
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: #3ddc84;
  }
  .offline {
    opacity: 0.5;
  }
  .offline .dot {
    background: #888;
  }
  .tag {
    font-size: 0.75rem;
    padding: 2px 8px;
    border-radius: 999px;
    background: rgba(245, 197, 66, 0.25);
    color: var(--gold);
  }
  .small {
    padding: 0.35em 0.8em;
    font-size: 0.85rem;
  }
  .wide {
    width: 100%;
  }
  .leave {
    margin-top: 0.8rem;
  }
  .muted {
    color: var(--muted);
  }
  .invite {
    text-align: center;
  }
  .invite img {
    width: 180px;
    height: 180px;
    border-radius: 12px;
    background: white;
  }
  code {
    display: block;
    margin-top: 0.5rem;
    font-size: 0.95rem;
    user-select: text;
    -webkit-user-select: text;
  }
</style>
