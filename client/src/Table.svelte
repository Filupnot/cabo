<script>
  import { net, act, send } from './lib/net.svelte.js';
  import { haptic, sound, isMuted, setMuted } from './lib/feedback.js';
  import { POWER_LABEL, cardName, cardValue } from '../../shared/cards.js';
  import Card from './Card.svelte';
  import Hand from './Hand.svelte';

  const PULSE_MS = 1200;
  const FLASH_MS = 2200;

  const s = $derived(net.state);
  const g = $derived(s.game);
  const meId = $derived(s.me);
  const isHost = $derived(meId === s.hostId);
  const seat = $derived(g.players.findIndex((p) => p.id === meId));
  const me = $derived(g.players[seat]);
  const opponents = $derived([...g.players.slice(seat + 1), ...g.players.slice(0, seat)]);
  const nameOf = (id) => g.players.find((p) => p.id === id)?.name ?? '?';
  const turn = $derived(g.turn);
  const myTurn = $derived(turn?.playerId === meId);
  const stage = $derived(myTurn ? turn.stage : null);
  const locked = (playerId) => playerId === g.caller;
  const hasCards = $derived(me.slots.some(Boolean));
  const canSnap = $derived(
    g.phase === 'play' && !g.ending && g.caller !== meId && !g.pendingGive && g.discardSnappable && !!g.discardTop,
  );

  // Local, per-turn UI selections.
  let snapMode = $state(false);
  let takingDiscard = $state(false);
  let swapFirst = $state(null);
  let confirmCabo = $state(false);
  let showLog = $state(false);
  let showResults = $state(true);
  let confirmEnd = $state(false);
  let muted = $state(isMuted());

  $effect(() => {
    stage;
    takingDiscard = false;
    swapFirst = null;
    confirmCabo = false;
  });
  $effect(() => {
    if (!canSnap) snapMode = false;
  });
  $effect(() => {
    if (g.phase === 'over') showResults = true;
  });

  // What tapping a card does right now.
  const mode = $derived.by(() => {
    if (snapMode) return 'snap';
    if (g.pendingGive) return 'give';
    if (!myTurn) return null;
    if (stage === 'start') return takingDiscard ? 'take' : null;
    return { drawn: 'swapDrawn', peek: 'peek', spy: 'spy', swap: 'swap', king: 'king', 'king-decide': 'kingSwap' }[stage] ?? null;
  });

  const same = (a, playerId, slot) => a && a.playerId === playerId && a.slot === slot;

  function selectable(playerId, slot) {
    switch (mode) {
      case 'snap': return !locked(playerId);
      case 'give':
      case 'take':
      case 'swapDrawn':
      case 'peek': return playerId === meId;
      case 'spy': return playerId !== meId;
      case 'swap': return !locked(playerId) && !same(swapFirst, playerId, slot);
      case 'king': return true;
      case 'kingSwap':
        return !!turn.lookAt && !locked(turn.lookAt.playerId) && !locked(playerId) && !same(turn.lookAt, playerId, slot);
      default: return false;
    }
  }

  function tap(playerId, slot) {
    haptic();
    switch (mode) {
      case 'snap':
        snapMode = false;
        return act('snap', playerId, slot);
      case 'give': return act('give', slot);
      case 'take': return act('takeDiscard', slot);
      case 'swapDrawn': return act('swapDrawn', slot);
      case 'peek': return act('peek', slot);
      case 'spy': return act('spy', playerId, slot);
      case 'king': return act('kingLook', playerId, slot);
      case 'kingSwap': return act('kingSwap', playerId, slot);
      case 'swap':
        if (!swapFirst) swapFirst = { playerId, slot };
        else {
          act('blindSwap', swapFirst.playerId, swapFirst.slot, playerId, slot);
          swapFirst = null;
        }
    }
  }

  // Short-lived highlights driven by server events.
  let pulses = $state({});
  let flashes = $state({});
  const key = (playerId, slot) => `${playerId}:${slot}`;

  function pulse(playerId, slot) {
    const k = key(playerId, slot);
    pulses = { ...pulses, [k]: true };
    setTimeout(() => {
      const { [k]: _, ...rest } = pulses;
      pulses = rest;
    }, PULSE_MS);
  }

  function flash(playerId, slot, card) {
    const k = key(playerId, slot);
    flashes = { ...flashes, [k]: card };
    setTimeout(() => {
      const { [k]: _, ...rest } = flashes;
      flashes = rest;
    }, FLASH_MS);
  }

  function onEvent(e) {
    switch (e.type) {
      case 'turn':
        if (e.playerId === meId) {
          haptic();
          sound.turn();
        }
        break;
      case 'snap':
        if (e.ok) {
          sound.snap();
          pulse('pile', 'discard');
        } else {
          sound.fail();
          flash(e.playerId, e.slot, e.card);
        }
        if (e.playerId === meId || e.by === meId) haptic();
        break;
      case 'swap':
        sound.card();
        pulse(e.a.playerId, e.a.slot);
        pulse(e.b.playerId, e.b.slot);
        if (e.a.playerId === meId || e.b.playerId === meId) haptic();
        break;
      case 'replace':
        sound.card();
        pulse(e.playerId, e.slot);
        break;
      case 'give':
        sound.card();
        pulse(e.to.playerId, e.to.slot);
        if (e.to.playerId === meId) haptic();
        break;
      case 'penalty':
        for (const slot of e.slots) pulse(e.playerId, slot);
        break;
      case 'cabo':
        sound.cabo();
        haptic();
        break;
      case 'over':
        if (g.result?.winners.includes(meId)) sound.win();
        break;
    }
  }

  let lastSeq = -1;
  $effect(() => {
    const events = g.events;
    const max = events.at(-1)?.seq ?? 0;
    // First render or a fresh game (sequence restarted): don't replay history.
    if (lastSeq < 0 || max < lastSeq) {
      lastSeq = max;
      return;
    }
    for (const e of events) if (e.seq > lastSeq) onEvent(e);
    lastSeq = max;
  });

  const slotProps = (playerId) => (slot) => ({
    card: flashes[key(playerId, slot)],
    selectable: selectable(playerId, slot),
    pulse: !!pulses[key(playerId, slot)],
    looking: same(turn?.lookAt, playerId, slot) || same(swapFirst, playerId, slot),
    onclick: () => tap(playerId, slot),
  });

  const notReady = $derived(g.players.filter((p) => !p.ready).map((p) => p.name));
  const lookedLocked = $derived(stage === 'king-decide' && (!turn.lookAt || locked(turn.lookAt.playerId)));

  const prompt = $derived.by(() => {
    if (g.phase === 'peek') {
      return me.ready ? `Waiting for ${notReady.join(', ')}…` : 'Memorize your bottom two cards, then tap Ready.';
    }
    if (g.phase === 'over') return 'Game over!';
    if (g.ending) return `Waiting for ${g.owing.map(nameOf).join(', ')} to give a card…`;
    if (snapMode) return `SNAP: tap any card that matches the ${cardName(g.discardTop)}.`;
    if (g.pendingGive) return `Nice snap! Tap one of your cards to give to ${nameOf(g.pendingGive)}.`;
    if (!turn) return '';
    if (!myTurn) {
      const who = nameOf(turn.playerId);
      const doing = {
        start: 'is thinking…',
        drawn: 'drew a card…',
        peek: 'is peeking at their own card…',
        spy: 'is about to spy…',
        swap: 'is about to swap two cards…',
        king: 'is about to look at a card…',
        reveal: 'is looking at a card…',
        'king-decide': 'is deciding whether to swap…',
      }[turn.stage];
      return `${who} ${doing}`;
    }
    switch (stage) {
      case 'start':
        if (takingDiscard) return `Tap one of your cards to swap with the ${cardName(g.discardTop)}.`;
        return g.caller ? 'Your last turn! Draw or take the discard.' : 'Your turn! Draw, take the discard, or call Cabo.';
      case 'drawn': return hasCards ? 'Tap one of your cards to swap it in, or discard it.' : 'Discard it.';
      case 'peek': return 'Tap one of your cards to peek at it.';
      case 'spy': return "Tap someone else's card to spy on it.";
      case 'swap': return swapFirst ? 'Now tap the card to swap it with.' : 'Tap the first of two cards to swap.';
      case 'king': return 'Tap any card to look at it.';
      case 'king-decide':
        return lookedLocked ? "That card is locked, so it can't be swapped." : 'Tap another card to swap it with, or keep it.';
      case 'reveal': return 'Remember it! Tap Done when you have it.';
    }
    return '';
  });

  const callerName = $derived(g.caller ? nameOf(g.caller) : null);
  const sortedScores = $derived(g.result ? [...g.result.scores].sort((a, b) => a.total - b.total) : []);
  const totalOf = (playerId) => g.result?.scores.find((x) => x.id === playerId)?.total;
</script>

<div class={['table', { snapping: snapMode }]}>
  <header>
    <span class="title">CABO</span>
    {#if callerName}<span class="cabo-flag">{callerName === me.name ? 'You' : callerName} called Cabo</span>{/if}
    <span class="spacer"></span>
    <button class="icon" aria-label="Toggle sound" onclick={() => setMuted((muted = !muted))}>{muted ? '🔇' : '🔊'}</button>
    {#if isHost && g.phase !== 'over'}
      <button class="icon" onclick={() => (confirmEnd = !confirmEnd)}>End</button>
    {/if}
  </header>
  {#if confirmEnd}
    <div class="confirm-end">
      End this game for everyone?
      <button class="btn danger small" onclick={() => send({ t: 'endGame' })}>End game</button>
      <button class="btn ghost small" onclick={() => (confirmEnd = false)}>Cancel</button>
    </div>
  {/if}

  <section class="opponents">
    {#each opponents as p (p.id)}
      <div class={['opp', { active: turn?.playerId === p.id, offline: !p.connected, locked: locked(p.id) }]}>
        <div class="opp-name">
          <span class="dot"></span>
          {p.name}
          {#if locked(p.id)}<span class="badge">CABO</span>{/if}
          {#if g.phase === 'peek' && p.ready}<span class="ok">✓</span>{/if}
          {#if g.phase === 'over'}<span class="total">{totalOf(p.id)}</span>{/if}
        </div>
        <Hand player={p} size="sm" slotProps={slotProps(p.id)} />
        {#if turn?.playerId === p.id && turn.hasDrawn}
          <div class="holding"><Card card={{ down: true }} size="sm" /></div>
        {/if}
      </div>
    {/each}
  </section>

  <section class="center">
    <div class="pile">
      {#if g.deckCount}
        <Card
          card={{ down: true }}
          size="md"
          selectable={stage === 'start'}
          onclick={stage === 'start' ? () => (haptic(), act('drawDeck')) : undefined}
        />
      {:else}
        <div class="empty-pile"></div>
      {/if}
      <span class="label">Deck · {g.deckCount}</span>
    </div>
    <div class="pile">
      {#if g.discardTop}
        <Card
          card={g.discardTop}
          size="md"
          pulse={!!pulses['pile:discard']}
          selectable={stage === 'start' && hasCards}
          looking={takingDiscard}
          onclick={stage === 'start' && hasCards ? () => (takingDiscard = !takingDiscard) : undefined}
        />
      {:else}
        <div class="empty-pile"></div>
      {/if}
      <span class="label">Discard{g.discardSnappable || !g.discardTop ? '' : ' · snapped'}</span>
    </div>
    {#if myTurn && turn.drawn}
      <div class="pile drawn">
        <Card card={turn.drawn} size="md" />
        <span class="label">Your card · {cardValue(turn.drawn)} pts</span>
      </div>
    {/if}
  </section>

  <p class={['prompt', { mine: myTurn || g.pendingGive || snapMode }]}>{prompt}</p>

  <section class={['me', { active: myTurn }]}>
    <Hand player={me} size="lg" slotProps={slotProps(meId)} />
    <div class="me-name">
      {me.name}
      {#if g.caller === meId}<span class="badge">CABO</span>{/if}
      {#if g.phase === 'over'}<span class="total">{totalOf(meId)} pts</span>{/if}
    </div>
  </section>

  <section class="actions">
    {#if g.phase === 'peek' && !me.ready}
      <button class="btn gold" onclick={() => act('ready')}>Ready</button>
    {:else if stage === 'start'}
      <button class="btn" onclick={() => act('drawDeck')}>Draw</button>
      <button class={['btn ghost', { on: takingDiscard }]} disabled={!g.discardTop || !hasCards} onclick={() => (takingDiscard = !takingDiscard)}>
        {takingDiscard ? 'Cancel' : 'Take discard'}
      </button>
      {#if !g.caller}
        <button class="btn danger" onclick={() => (confirmCabo ? act('callCabo') : (confirmCabo = true))}>
          {confirmCabo ? 'Sure? Tap again' : 'Cabo!'}
        </button>
      {/if}
    {:else if stage === 'drawn'}
      <button class="btn" onclick={() => act('discardDrawn')}>Discard</button>
      {#if turn.drawnPower}
        <button class="btn gold" onclick={() => act('usePower')}>{POWER_LABEL[turn.drawnPower]}</button>
      {/if}
    {:else if stage === 'reveal'}
      <button class="btn gold" onclick={() => act('done')}>Done</button>
    {:else if stage === 'king-decide'}
      <button class="btn gold" onclick={() => act('done')}>Keep it, end turn</button>
    {:else if stage && ['peek', 'spy', 'swap', 'king'].includes(stage)}
      {#if swapFirst}<button class="btn ghost" onclick={() => (swapFirst = null)}>Undo pick</button>{/if}
      <button class="btn ghost" onclick={() => act('done')}>Skip power</button>
    {/if}

    {#if g.phase === 'play' && g.caller !== meId}
      <button class={['btn snap', { on: snapMode }]} disabled={!canSnap && !snapMode} onclick={() => (haptic(), (snapMode = !snapMode))}>
        {snapMode ? 'Cancel' : 'SNAP'}
      </button>
    {/if}
  </section>

  <button class="log" onclick={() => (showLog = !showLog)}>
    {#if showLog}
      <ol>
        {#each [...g.log].reverse() as entry (entry.seq)}<li>{entry.text}</li>{/each}
      </ol>
    {:else}
      <span>{g.log.at(-1)?.text ?? 'Game log'}</span>
    {/if}
  </button>

  {#if g.phase === 'over' && g.result && showResults}
    <div class="results">
      <div class="panel">
        <h2 class="title">
          {g.result.winners.includes(meId)
            ? g.result.winners.length > 1 ? 'You tied for the win!' : 'You win!'
            : `${g.result.winners.map(nameOf).join(' & ')} ${g.result.winners.length > 1 ? 'tie' : 'wins'}!`}
        </h2>
        <ol>
          {#each sortedScores as row (row.id)}
            <li class={{ winner: g.result.winners.includes(row.id) }}>
              <span>{row.name}{row.id === g.caller ? ' (called)' : ''}</span>
              <span>{row.total}</span>
            </li>
          {/each}
        </ol>
        <p class="muted">{nameOf(g.result.nextStarterId)} goes first next game.</p>
        <div class="row">
          <button class="btn ghost" onclick={() => (showResults = false)}>See cards</button>
          {#if isHost}
            <button class="btn gold" onclick={() => send({ t: 'start' })}>Play again</button>
            <button class="btn ghost" onclick={() => send({ t: 'endGame' })}>Lobby</button>
          {/if}
        </div>
        {#if !isHost}<p class="muted">Waiting for {nameOf(s.hostId)} to deal again…</p>{/if}
      </div>
    </div>
  {:else if g.phase === 'over'}
    <button class="btn gold floating" onclick={() => (showResults = true)}>Results</button>
  {/if}
</div>

<style>
  .table {
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 6px 8px 0;
    max-width: 600px;
    margin: 0 auto;
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  header .title {
    font-size: 1.3rem;
  }
  .spacer {
    flex: 1;
  }
  .icon {
    background: rgba(255, 255, 255, 0.1);
    border: 0;
    border-radius: 999px;
    padding: 4px 12px;
    font-size: 0.9rem;
    font-weight: 700;
  }
  .cabo-flag {
    background: var(--danger);
    color: white;
    border-radius: 999px;
    padding: 2px 10px;
    font-weight: 800;
    font-size: 0.8rem;
  }
  .confirm-end {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: center;
    font-weight: 600;
  }
  .small {
    padding: 0.35em 0.8em;
    font-size: 0.85rem;
  }

  .opponents {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
  }
  .opp {
    position: relative;
    padding: 6px 8px 8px;
    border-radius: 14px;
    background: rgba(0, 0, 0, 0.18);
    border: 2px solid transparent;
    transition: border-color 0.2s;
  }
  .opp.active {
    border-color: var(--gold);
    background: rgba(245, 197, 66, 0.12);
  }
  .opp.offline {
    opacity: 0.55;
  }
  .opp.locked {
    border-color: var(--danger);
  }
  .opp-name {
    display: flex;
    align-items: center;
    gap: 4px;
    justify-content: center;
    font-size: 0.8rem;
    font-weight: 700;
    margin-bottom: 4px;
    max-width: 120px;
    white-space: nowrap;
  }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #3ddc84;
    flex: none;
  }
  .offline .dot {
    background: #888;
  }
  .badge {
    background: var(--danger);
    color: white;
    border-radius: 6px;
    padding: 0 5px;
    font-size: 0.65rem;
    font-weight: 900;
  }
  .ok {
    color: #3ddc84;
  }
  .total {
    background: var(--ink);
    color: var(--felt-dark);
    border-radius: 6px;
    padding: 0 6px;
    font-weight: 900;
  }
  .holding {
    position: absolute;
    right: -6px;
    top: -8px;
    transform: rotate(12deg);
  }

  .center {
    display: flex;
    justify-content: center;
    align-items: flex-end;
    gap: 18px;
    margin-top: 6px;
  }
  .pile {
    display: grid;
    justify-items: center;
    gap: 4px;
  }
  .pile.drawn {
    animation: rise 0.3s ease-out;
  }
  @keyframes rise {
    from {
      transform: translateY(20px);
      opacity: 0;
    }
  }
  .empty-pile {
    width: 54px;
    height: 76px;
    border: 2px dashed rgba(255, 255, 255, 0.2);
    border-radius: 6px;
  }
  .label {
    font-size: 0.72rem;
    color: var(--muted);
    font-weight: 600;
  }

  .prompt {
    text-align: center;
    margin: 4px 8px;
    min-height: 2.6em;
    font-weight: 600;
    color: var(--muted);
  }
  .prompt.mine {
    color: var(--gold);
  }

  .me {
    margin-top: auto;
    padding: 10px 6px 6px;
    border-radius: 18px;
    border: 2px solid transparent;
    overflow-x: auto;
  }
  .me.active {
    border-color: var(--gold);
    background: rgba(245, 197, 66, 0.08);
  }
  .me-name {
    text-align: center;
    font-weight: 700;
    margin-top: 6px;
    display: flex;
    gap: 6px;
    justify-content: center;
    align-items: center;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: center;
    min-height: 48px;
  }
  .btn.on {
    background: var(--look);
    color: #002;
  }
  .btn.snap {
    background: #ff8a00;
    color: #1a0b00;
    letter-spacing: 0.08em;
  }
  .btn.snap.on {
    background: var(--look);
  }
  .snapping {
    box-shadow: inset 0 0 0 4px #ff8a00;
  }

  .log {
    border: 0;
    background: rgba(0, 0, 0, 0.28);
    border-radius: 12px 12px 0 0;
    padding: 8px 12px calc(8px + env(safe-area-inset-bottom));
    margin: 0 -8px;
    text-align: left;
    font-size: 0.8rem;
    color: var(--muted);
    max-height: 40dvh;
    overflow-y: auto;
  }
  .log span {
    display: block;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .log ol {
    margin: 0;
    padding-left: 1.2em;
    display: grid;
    gap: 4px;
  }

  .results {
    position: fixed;
    inset: 0;
    display: grid;
    place-items: center;
    background: rgba(0, 0, 0, 0.55);
    padding: 1rem;
    z-index: 20;
  }
  .results .panel {
    background: var(--felt-dark);
    border: 2px solid var(--gold);
    width: min(360px, 100%);
    text-align: center;
  }
  .results h2 {
    margin: 0 0 0.8rem;
    font-size: 1.5rem;
  }
  .results ol {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 6px;
  }
  .results li {
    display: flex;
    justify-content: space-between;
    padding: 6px 12px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.06);
    font-weight: 600;
  }
  .results li.winner {
    background: rgba(245, 197, 66, 0.25);
    color: var(--gold);
  }
  .row {
    display: flex;
    gap: 8px;
    justify-content: center;
    flex-wrap: wrap;
  }
  .muted {
    color: var(--muted);
  }
  .floating {
    position: fixed;
    right: 12px;
    bottom: calc(env(safe-area-inset-bottom) + 56px);
    z-index: 10;
  }
</style>
