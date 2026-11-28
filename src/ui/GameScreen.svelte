<script lang="ts">
  import { game } from '../bridge/game.svelte';
  import BankruptDialog from './BankruptDialog.svelte';
  import DayReportCard from './DayReportCard.svelte';
  import Hud from './Hud.svelte';
  import SaveDialog from './SaveDialog.svelte';
  import StockPanel from './StockPanel.svelte';
  import TodayCard from './TodayCard.svelte';

  let saving = $state(false);
</script>

{#if game.snapshot}
  {@const snapshot = game.snapshot}
  <div class="layout">
    <Hud {snapshot} onSave={() => (saving = true)} />
    <main>
      {#if game.report}
        <DayReportCard report={game.report} nextDay={snapshot.day} />
      {:else}
        <TodayCard {snapshot} />
      {/if}
      <StockPanel {snapshot} />
    </main>
  </div>

  {#if saving}
    <SaveDialog onClose={() => (saving = false)} />
  {/if}
  {#if snapshot.status === 'bankrupt'}
    <BankruptDialog />
  {/if}
{/if}

<style>
  .layout {
    max-width: 1200px;
    margin: 0 auto;
    padding: var(--space-4);
    display: grid;
    gap: var(--space-4);
  }

  main {
    display: grid;
    grid-template-columns: minmax(280px, 1fr) minmax(0, 2fr);
    gap: var(--space-4);
    align-items: start;
  }

  @media (max-width: 900px) {
    main {
      grid-template-columns: 1fr;
    }
  }
</style>
