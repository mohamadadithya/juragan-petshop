<script lang="ts">
  import { game } from '../bridge/game.svelte';
  import { id } from '../i18n/id';
  import type { DayReport } from '../sim';
  import { formatRupiah, formatSigned } from './format';

  let { report }: { report: DayReport } = $props();

  const wagesTotal = $derived(report.wages.reduce((sum, payment) => sum + payment.amount, 0));
  const stockedOut = $derived(
    report.stockedOut.map((productId) => id.products[productId]).join(', ') ||
      id.report.nothingStockedOut,
  );
</script>

<section class="card" aria-labelledby="day-report-title" data-testid="day-report">
  <h2 id="day-report-title">{id.report.title(report.day)}</h2>

  <dl>
    <dt class="muted">{id.report.revenue}</dt>
    <dd class="number">{formatRupiah(report.revenue)}</dd>
    <dt class="muted">{id.report.costOfGoods}</dt>
    <dd class="number">−{formatRupiah(report.costOfGoodsSold)}</dd>
    <dt class="muted">{id.report.operatingCosts}</dt>
    <dd class="number">−{formatRupiah(report.operatingCosts)}</dd>
    {#if report.wages.length > 0}
      <dt class="muted">{id.report.wages}</dt>
      <dd class="number">−{formatRupiah(wagesTotal)}</dd>
      {#each report.wages as payment (payment.personId)}
        <dt class="muted wage">{id.report.wageLine(payment.name)}</dt>
        <dd class="number muted wage">{formatRupiah(payment.amount)}</dd>
      {/each}
    {/if}
    <dt><strong>{id.report.netProfit}</strong></dt>
    <dd
      class="number total"
      class:positive={report.netProfit > 0}
      class:negative={report.netProfit < 0}
    >
      {formatRupiah(report.netProfit)}
    </dd>
    <dt class="muted">{id.report.reputation}</dt>
    <dd class="number">
      {Math.round(report.reputation)} ({formatSigned(report.reputationChange)})
    </dd>
    <dt class="muted">{id.report.stockedOut}</dt>
    <dd>{stockedOut}</dd>
  </dl>

  <p class="muted">
    {id.report.customers(
      report.customersArrived,
      report.customersBought,
      report.customersLeftAngry,
    )}
  </p>
  {#if report.groomingArrived > 0}
    <p class="muted">
      {id.report.grooming(report.groomingArrived, report.groomed, report.groomingLeftAngry)}
    </p>
  {/if}
  <p class="muted">{id.report.nightHint}</p>

  <button class="primary" onclick={game.openShop}>
    {id.report.openNextDay(report.day + 1)}
  </button>
</section>

<style>
  section {
    display: grid;
    gap: var(--space-3);
    border-color: var(--color-accent);
  }

  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: var(--space-2) var(--space-4);
    margin: 0;
  }

  dd {
    margin: 0;
    text-align: right;
  }

  .total {
    font-weight: 700;
  }

  .wage {
    padding-left: var(--space-3);
    font-size: 0.85rem;
  }

  p {
    margin: 0;
  }
</style>
