<script lang="ts">
  import { game } from '../bridge/game.svelte';
  import { id } from '../i18n/id';
  import type { ProductSnapshot } from '../sim';
  import { formatRupiah } from './format';

  let {
    product,
    shelfCapacity,
    warehouseCapacity,
    restockBelowShare,
  }: {
    product: ProductSnapshot;
    shelfCapacity: number;
    warehouseCapacity: number;
    restockBelowShare: number;
  } = $props();

  const name = $derived(id.products[product.productId]);
  // Each snapshot brings a new `product` object; deriving the number first means the draft
  // only resets when the price itself changes, not 4 times a second while the player types.
  const price = $derived(product.price);
  let priceDraft = $derived(price);
  let packs = $state(1);

  function submitPrice(event: SubmitEvent) {
    event.preventDefault();
    if (priceDraft === product.price) return;
    game.sendCommand({ type: 'SET_PRICE', productId: product.productId, price: priceDraft });
  }

  function order() {
    game.sendCommand({ type: 'BUY_STOCK', productId: product.productId, packs });
    packs = 1;
  }
</script>

<li class="row" data-testid={`stock-${product.productId}`}>
  <div class="product">
    <strong>{name}</strong>
    <span class="muted">
      {id.stock.shelf}
      <span class="number">{product.shelf}/{shelfCapacity}</span>
      · {id.stock.warehouse}
      <span class="number">{product.warehouse}/{warehouseCapacity}</span>
      {#if product.pending > 0}
        · <span class="incoming">{id.stock.incoming(product.pending)}</span>
      {/if}
    </span>
    <meter min="0" max={shelfCapacity} low={shelfCapacity * restockBelowShare} value={product.shelf}
    ></meter>
  </div>

  <form class="price" onsubmit={submitPrice}>
    <label>
      <span class="muted">{id.stock.price}</span>
      <input
        type="number"
        min="500"
        max={product.maxPrice}
        step="500"
        bind:value={priceDraft}
        aria-label={`${id.stock.price} ${name}`}
      />
    </label>
    <button type="submit" disabled={priceDraft === product.price}>{id.stock.setPrice}</button>
    <span class="muted hint">
      {id.stock.reference(formatRupiah(product.referencePrice))} ·
      {id.stock.margin(formatRupiah(product.price - product.costPrice))}
    </span>
  </form>

  <div class="order">
    <label>
      <span class="muted">{id.stock.packs} ({id.stock.packSize(product.packSize)})</span>
      <input
        type="number"
        min="1"
        max={Math.max(product.maxOrderPacks, 1)}
        bind:value={packs}
        aria-label={`${id.stock.packs} ${name}`}
      />
    </label>
    <button
      class="primary"
      disabled={product.maxOrderPacks === 0}
      title={product.maxOrderPacks === 0 ? id.stock.cannotOrder : undefined}
      onclick={order}
    >
      {id.stock.order(formatRupiah(packs * product.packCost))}
    </button>
  </div>
</li>

<style>
  .row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
    align-items: end;
    padding: var(--space-3);
    border-radius: var(--radius-small);
    background: var(--color-surface-muted);
  }

  .product {
    grid-column: 1 / -1;
    display: grid;
    gap: var(--space-1);
  }

  meter {
    width: 100%;
  }

  .incoming {
    color: var(--color-primary-strong);
    font-weight: 600;
  }

  .price,
  .order {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--space-2);
  }

  label {
    display: grid;
    gap: var(--space-1);
    font-size: 0.85rem;
  }

  input {
    width: 110px;
  }

  .order input {
    width: 70px;
  }

  .hint {
    flex-basis: 100%;
    font-size: 0.8rem;
  }

  @media (max-width: 700px) {
    .row {
      grid-template-columns: 1fr;
    }
  }
</style>
