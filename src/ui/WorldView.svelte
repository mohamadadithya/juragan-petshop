<script lang="ts">
  import { game } from '../bridge/game.svelte';
  import { id } from '../i18n/id';

  let host: HTMLDivElement;

  $effect(() => game.attachWorld(host));
</script>

<div
  class="world"
  bind:this={host}
  role="img"
  aria-label={id.world.label}
  data-testid="world"
></div>

{#if game.hovered}
  {@const { info, x, y } = game.hovered}
  <div class="tooltip card" style:left={`${x + 14}px`} style:top={`${y + 14}px`} role="tooltip">
    <strong>{info.kind === 'owner' ? `${info.name} (${id.world.owner})` : info.name}</strong>
    <span class="muted">{id.world.states[info.state]}</span>
    {#if info.items > 0}<span class="muted">{id.world.items(info.items)}</span>{/if}
  </div>
{/if}

<style>
  .world {
    width: 100%;
    height: 100%;
    min-height: 360px;
    border-radius: var(--radius);
    overflow: hidden;
    touch-action: none;
  }

  .tooltip {
    position: fixed;
    z-index: 15;
    display: grid;
    padding: var(--space-2) var(--space-3);
    pointer-events: none;
    font-size: 0.9rem;
  }
</style>
