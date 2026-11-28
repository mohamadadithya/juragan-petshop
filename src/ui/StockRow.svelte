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
  // One string, so formatting the markup never splits "Rak 14/50" across lines.
  const amounts = $derived(
    `${id.stock.shelf} ${product.shelf}/${shelfCapacity} · ` +
      `${id.stock.warehouse} ${product.warehouse}/${warehouseCapacity}`,
  );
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
  <div class="head">
    <span class="title">
      {#if game.productIcons[product.productId]}
        <img class="icon" src={game.productIcons[product.productId]} alt="" />
      {/if}
      <strong>{name}</strong>
    </span>
    <span class="muted number amounts">{amounts}</span>
  </div>
  <meter min="0" max={shelfCapacity} low={shelfCapacity * restockBelowShare} value={product.shelf}
  ></meter>
  {#if product.pending > 0}
    <span class="incoming">{id.stock.incoming(product.pending)}</span>
  {/if}

  <form class="line" onsubmit={submitPrice}>
    <label class="field">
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

  <div class="line">
    <label class="field">
      <span class="muted">{id.stock.packs} ({id.stock.packSize(product.packSize)})</span>
      <input
        class="packs"
        type="number"
        min="1"
        max={Math.max(product.maxOrderPacks, 1)}
        bind:value={packs}
        aria-label={`${id.stock.packs} ${name}`}
      />
    </label>
    <button
      class="primary order"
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
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-small);
    background: var(--color-surface-muted);
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0 var(--space-2);
  }

  .title {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .icon {
    width: 24px;
    height: 24px;
    object-fit: contain;
  }

  .amounts,
  .incoming,
  .hint,
  .field > span {
    font-size: 0.8rem;
  }

  meter {
    width: 100%;
    height: 8px;
  }

  .incoming {
    color: var(--color-primary-strong);
    font-weight: 600;
  }

  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .field {
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }

  input {
    width: 96px;
    padding: var(--space-1) var(--space-2);
  }

  input.packs {
    width: 56px;
  }

  button {
    padding: var(--space-1) var(--space-3);
  }

  .order {
    margin-left: auto;
  }
</style>
