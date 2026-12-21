<script>
  import { SUIT_SYMBOL, JOKER, isRed, cardName } from '../../shared/cards.js';

  /** card: null | { down: true } | { rank, suit } */
  let { card, size = 'lg', selectable = false, pulse = false, looking = false, onclick = undefined } = $props();

  const face = $derived(card?.rank ? card : null);
</script>

<button
  type="button"
  class={['card', size, { up: face, selectable, pulse, looking }]}
  disabled={!onclick}
  {onclick}
  aria-label={face ? cardName(face) : 'face-down card'}
>
  <span class="inner">
    <span class={['face front', { red: face && isRed(face) }]}>
      {#if face?.rank === JOKER}
        <span class="joker">★<small>JOKER</small></span>
      {:else if face}
        <span class="corner">{face.rank}<br />{SUIT_SYMBOL[face.suit]}</span>
        <span class="pip">{SUIT_SYMBOL[face.suit]}</span>
      {/if}
    </span>
    <span class="face back"></span>
  </span>
</button>

<style>
  .card {
    --w: 64px;
    position: relative;
    display: block;
    width: var(--w);
    height: calc(var(--w) * 1.4);
    padding: 0;
    border: 0;
    background: none;
    border-radius: calc(var(--w) * 0.1);
    perspective: 700px;
    transition: transform 0.15s;
  }
  .card:disabled {
    opacity: 1;
  }
  .sm {
    --w: 30px;
  }
  .md {
    --w: 54px;
  }
  .lg {
    --w: clamp(56px, 19vw, 86px);
  }
  .inner {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    transform-style: preserve-3d;
    transform: rotateY(180deg);
    transition: transform 0.45s cubic-bezier(0.2, 0.7, 0.3, 1);
  }
  .up .inner {
    transform: rotateY(0deg);
  }
  .face {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    backface-visibility: hidden;
    -webkit-backface-visibility: hidden;
    box-shadow: 0 2px 5px rgba(0, 0, 0, 0.4);
    overflow: hidden;
  }
  .front {
    background: #fdfcf7;
    color: #1b1b1b;
    font-family: Georgia, 'Times New Roman', serif;
    font-weight: 700;
  }
  .front.red {
    color: #c8102e;
  }
  .back {
    transform: rotateY(180deg);
    background:
      radial-gradient(circle at 50% 50%, rgba(255, 255, 255, 0.18) 0 18%, transparent 19%),
      repeating-linear-gradient(45deg, #a51d2d 0 4px, #861425 4px 8px);
    border: calc(var(--w) * 0.06) solid #f4efe4;
  }
  .corner {
    position: absolute;
    top: 6%;
    left: 8%;
    font-size: calc(var(--w) * 0.25);
    line-height: 0.95;
    text-align: center;
  }
  .pip {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    padding-top: 18%;
    font-size: calc(var(--w) * 0.55);
  }
  .joker {
    position: absolute;
    inset: 0;
    display: grid;
    place-content: center;
    text-align: center;
    color: #6b2fbf;
    font-size: calc(var(--w) * 0.5);
    line-height: 1;
  }
  .joker small {
    display: block;
    font-size: calc(var(--w) * 0.15);
    letter-spacing: 0.05em;
  }
  .sm .corner {
    inset: 0;
    display: grid;
    place-content: center;
    font-size: calc(var(--w) * 0.36);
  }
  .sm .pip,
  .sm .joker small {
    display: none;
  }
  .selectable {
    transform: translateY(-3px);
  }
  .selectable .face {
    box-shadow:
      0 0 0 2px var(--gold),
      0 0 14px 2px rgba(245, 197, 66, 0.75);
  }
  .looking .face {
    box-shadow:
      0 0 0 2px var(--look),
      0 0 16px 3px rgba(90, 200, 250, 0.8);
  }
  .pulse {
    animation: pulse 1.2s ease-out;
  }
  @keyframes pulse {
    0% {
      transform: scale(1.18);
      filter: brightness(1.5);
    }
    100% {
      transform: scale(1);
      filter: none;
    }
  }
</style>
