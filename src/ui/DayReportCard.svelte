<script lang="ts">
  import { game } from '../bridge/game.svelte';
  import { id } from '../i18n/id';
  import type { DayReport } from '../sim';
  import { formatRupiah, formatSigned } from './format';

  let { report, nextDay }: { report: DayReport; nextDay: number } = $props();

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
  <p class="muted">{id.report.nightHint}</p>

  <button class="primary" onclick={game.openNextDay}>{id.report.openNextDay(nextDay)}</button>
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

  p {
    margin: 0;
  }
</style>
