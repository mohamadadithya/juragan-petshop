<script lang="ts">
  import { game } from '../bridge/game.svelte';
  import { id } from '../i18n/id';
  import type { UiSnapshot } from '../sim';
  import { formatRupiah } from './format';

  let { snapshot }: { snapshot: UiSnapshot } = $props();

  const next = $derived(snapshot.nextStage);
  const closed = $derived(snapshot.phase !== 'open');
  const affordable = $derived(next !== null && snapshot.money >= next.renovationCost);
  /** Why the renovation cannot be paid now, or null when it can. */
  const blocked = $derived.by(() => {
    if (!next?.ready) return id.business.notReady;
    if (!closed) return id.business.onlyClosed;
    if (!affordable) return id.business.notEnoughMoney;
    return null;
  });
  const selected = $derived(game.layoutEdit?.selected);
</script>

<section class="card" data-testid="business-panel">
  <h2>{id.business.title}</h2>
  <p><strong>{id.business.stage(id.stages[snapshot.stage])}</strong></p>

  {#if next}
    <div class="next">
      <h3>{id.business.next(id.stages[next.id])}</h3>
      <p class="muted">{id.business.opens[next.id]}</p>
      {#if next.requires.cumulativeRevenue > 0}
        <label>
          <span class="muted">{id.business.revenue}</span>
          <meter min="0" max={next.requires.cumulativeRevenue} value={snapshot.cumulativeRevenue}
          ></meter>
          <span class="number">
            {formatRupiah(Math.min(snapshot.cumulativeRevenue, next.requires.cumulativeRevenue))} /
            {formatRupiah(next.requires.cumulativeRevenue)}
          </span>
        </label>
      {/if}
      {#if next.requires.reputation > 0}
        <label>
          <span class="muted">{id.business.reputation}</span>
          <meter min="0" max={next.requires.reputation} value={snapshot.reputation}></meter>
          <span class="number">
            {Math.round(snapshot.reputation)} / {next.requires.reputation}
          </span>
        </label>
      {/if}
      <button
        class="primary"
        disabled={blocked !== null}
        onclick={() => game.sendCommand({ type: 'BUY_UPGRADE' })}
      >
        {id.business.renovate(formatRupiah(next.renovationCost))}
      </button>
      {#if blocked}<span class="muted hint">{blocked}</span>{/if}
    </div>
  {:else}
    <p class="muted">{id.business.allOpen}</p>
  {/if}

  {#if snapshot.canEditLayout}
    <div class="layout">
      <h3>{id.business.layoutTitle}</h3>
      {#if game.layoutEdit}
        <p class="hint">
          {selected ? id.business.pickTile(id.world.shelfNames[selected]) : id.business.pickShelf}
        </p>
        <button class="primary" onclick={game.stopLayoutEdit}>{id.business.doneEditing}</button>
      {:else}
        <button disabled={!closed} onclick={game.startLayoutEdit}>{id.business.editLayout}</button>
        {#if !closed}<span class="muted hint">{id.business.onlyClosed}</span>{/if}
      {/if}
    </div>
  {/if}
</section>

<style>
  section,
  .next,
  .layout {
    display: grid;
    gap: var(--space-2);
  }

  section {
    gap: var(--space-3);
  }

  h3,
  p {
    margin: 0;
  }

  label {
    display: grid;
    grid-template-columns: 1fr;
    gap: var(--space-1);
    font-size: 0.9rem;
  }

  meter {
    width: 100%;
  }

  .hint {
    font-size: 0.85rem;
  }
</style>
