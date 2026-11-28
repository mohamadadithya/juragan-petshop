<script lang="ts">
  import { game } from '../bridge/game.svelte';
  import { id } from '../i18n/id';
  import type { ServiceSnapshot } from '../sim';
  import { formatRupiah } from './format';

  let { service }: { service: ServiceSnapshot } = $props();

  const name = $derived(id.services.names[service.serviceId]);
  // Same as StockRow: the draft only resets when the price itself changes.
  const price = $derived(service.price);
  let priceDraft = $derived(price);

  function submitPrice(event: SubmitEvent) {
    event.preventDefault();
    if (priceDraft === service.price) return;
    game.sendCommand({
      type: 'SET_SERVICE_PRICE',
      serviceId: service.serviceId,
      price: priceDraft,
    });
  }
</script>

<li class="row" data-testid={`service-${service.serviceId}`}>
  <div class="head">
    <strong>{name}</strong>
    <span class="muted small">{id.services.minutes(service.minutes)}</span>
  </div>
  <form class="line" onsubmit={submitPrice}>
    <label class="field">
      <span class="muted small">{id.stock.price}</span>
      <input
        type="number"
        min="5000"
        max={service.maxPrice}
        step="5000"
        bind:value={priceDraft}
        aria-label={`${id.stock.price} ${name}`}
      />
    </label>
    <button type="submit" disabled={priceDraft === service.price}>{id.stock.setPrice}</button>
    <span class="muted small">{id.stock.reference(formatRupiah(service.referencePrice))}</span>
  </form>
</li>

<style>
  .row {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-small);
    background: var(--color-surface-muted);
  }

  .head,
  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .head {
    justify-content: space-between;
  }

  .field {
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }

  .small {
    font-size: 0.8rem;
  }

  input {
    width: 96px;
    padding: var(--space-1) var(--space-2);
  }

  button {
    padding: var(--space-1) var(--space-3);
  }
</style>
