<script lang="ts">
  import { id } from '../i18n/id';
  import type { UiSnapshot } from '../sim';
  import { formatRupiah } from './format';

  let { snapshot }: { snapshot: UiSnapshot } = $props();

  const rows = $derived([
    [id.today.revenue, formatRupiah(snapshot.today.revenue)],
    [id.today.arrived, String(snapshot.today.customersArrived)],
    [id.today.bought, String(snapshot.today.customersBought)],
    [id.today.leftAngry, String(snapshot.today.customersLeftAngry)],
    // Grooming rows only once grooming is open (the services list is empty before).
    ...(snapshot.services.length > 0
      ? [
          [id.today.groomed, String(snapshot.today.groomed)],
          [id.today.groomingLeftAngry, String(snapshot.today.groomingLeftAngry)],
        ]
      : []),
  ]);
</script>

<section class="card">
  <h2>{id.today.title}</h2>
  <dl>
    {#each rows as [label, value] (label)}
      <dt class="muted">{label}</dt>
      <dd class="number">{value}</dd>
    {/each}
  </dl>
  <p class="muted">{id.today.hint}</p>
</section>

<style>
  section {
    display: grid;
    gap: var(--space-3);
  }

  dl {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: var(--space-2) var(--space-4);
    margin: 0;
  }

  dd {
    margin: 0;
    font-weight: 600;
    text-align: right;
  }

  p {
    margin: 0;
    font-size: 0.9rem;
  }
</style>
