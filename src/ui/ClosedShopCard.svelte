<script lang="ts">
  import { game } from '../bridge/game.svelte';
  import { id } from '../i18n/id';
  import type { UiSnapshot } from '../sim';

  let { snapshot }: { snapshot: UiSnapshot } = $props();

  const preparing = $derived(snapshot.phase === 'preparing');
</script>

<section class="card" aria-labelledby="closed-title" data-testid="closed-shop">
  <h2 id="closed-title">
    {preparing ? id.closedShop.preparingTitle : id.closedShop.nightTitle}
  </h2>
  <p>{preparing ? id.closedShop.preparingBody : id.closedShop.nightBody}</p>
  <button class="primary" onclick={game.openShop}>{id.report.openNextDay(snapshot.day)}</button>
</section>

<style>
  section {
    display: grid;
    gap: var(--space-3);
    border-color: var(--color-accent);
  }

  p {
    margin: 0;
  }
</style>
