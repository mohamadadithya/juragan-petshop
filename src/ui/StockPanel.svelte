<script lang="ts">
  import { id } from '../i18n/id';
  import type { UiSnapshot } from '../sim';
  import StockRow from './StockRow.svelte';

  let { snapshot }: { snapshot: UiSnapshot } = $props();
</script>

<section class="card">
  <h2>{id.stock.title}</h2>
  <ul>
    {#each snapshot.products as product (product.productId)}
      <StockRow
        {product}
        shelfCapacity={snapshot.shelfCapacity}
        warehouseCapacity={snapshot.warehouseCapacity}
        restockBelowShare={snapshot.restockBelowShare}
      />
    {/each}
  </ul>
</section>

<style>
  section {
    display: grid;
    gap: var(--space-3);
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
</style>
