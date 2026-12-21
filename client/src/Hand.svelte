<script>
  import Card from './Card.svelte';

  /** slotProps(slot) -> { card?, selectable, pulse, looking, onclick } overrides for each slot */
  let { player, size = 'lg', slotProps } = $props();

  // Two rows; columns grow when penalties add cards. Trailing empty columns beyond the first two are hidden.
  const columns = $derived.by(() => {
    let last = -1;
    player.slots.forEach((card, i) => card && (last = i));
    return Math.max(2, (last >> 1) + 1);
  });
  const cells = $derived(Array.from({ length: columns * 2 }, (_, slot) => ({ slot, ...slotProps(slot) })));
</script>

<div class="hand {size}" style:grid-template-columns="repeat({columns}, auto)">
  {#each cells as cell (cell.slot)}
    <div class="slot" style:grid-column={(cell.slot >> 1) + 1} style:grid-row={(cell.slot & 1) + 1}>
      {#if cell.card ?? player.slots[cell.slot]}
        <Card
          card={cell.card ?? player.slots[cell.slot]}
          {size}
          selectable={cell.selectable}
          pulse={cell.pulse}
          looking={cell.looking}
          onclick={cell.selectable ? cell.onclick : undefined}
        />
      {:else}
        <div class={['empty', size, { pulse: cell.pulse }]}></div>
      {/if}
    </div>
  {/each}
</div>

<style>
  .hand {
    display: grid;
    gap: 8px;
    justify-content: center;
  }
  .hand.sm {
    gap: 4px;
  }
  .empty {
    border: 2px dashed rgba(255, 255, 255, 0.18);
    border-radius: 6px;
  }
  .empty.sm {
    width: 30px;
    height: 42px;
  }
  .empty.lg {
    width: clamp(56px, 19vw, 86px);
    height: calc(clamp(56px, 19vw, 86px) * 1.4);
  }
  .empty.pulse {
    animation: fade 1.2s ease-out;
  }
  @keyframes fade {
    0% {
      background: rgba(245, 197, 66, 0.5);
    }
    100% {
      background: transparent;
    }
  }
</style>
