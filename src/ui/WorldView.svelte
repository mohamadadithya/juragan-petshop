<script lang="ts">
  import { game } from '../bridge/game.svelte';
  import { id } from '../i18n/id';
  import { agentTooltip } from './agentTooltip';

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
  {@const tooltip = agentTooltip(info)}
  <div class="tooltip card" style:left={`${x + 14}px`} style:top={`${y + 14}px`} role="tooltip">
    <strong>{tooltip.title}</strong>
    {#each tooltip.lines as line (line)}<span class="muted">{line}</span>{/each}
  </div>
{/if}

<style>
  .world {
    width: 100%;
    height: 100%;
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
