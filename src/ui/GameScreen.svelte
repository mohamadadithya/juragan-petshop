<script lang="ts">
  import { game } from '../bridge/game.svelte';
  import BankruptDialog from './BankruptDialog.svelte';
  import DayReportCard from './DayReportCard.svelte';
  import Hud from './Hud.svelte';
  import SaveDialog from './SaveDialog.svelte';
  import StockPanel from './StockPanel.svelte';
  import TodayCard from './TodayCard.svelte';
  import WorldView from './WorldView.svelte';

  let saving = $state(false);
</script>

{#if game.snapshot}
  {@const snapshot = game.snapshot}
  <div class="layout">
    <Hud {snapshot} onSave={() => (saving = true)} />
    <main>
      <section class="world-column">
        <div class="world card">
          <WorldView />
          {#if game.report}
            <div class="report-overlay">
              <DayReportCard report={game.report} />
            </div>
          {/if}
        </div>
        <TodayCard {snapshot} />
      </section>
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
    max-width: 1400px;
    margin: 0 auto;
    padding: var(--space-4);
    display: grid;
    gap: var(--space-4);
  }

  main {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(360px, 2fr);
    gap: var(--space-4);
    align-items: start;
  }

  .world-column {
    display: grid;
    gap: var(--space-4);
  }

  .world {
    position: relative;
    padding: 0;
    height: min(62vh, 560px);
  }

  .report-overlay {
    position: absolute;
    inset: var(--space-4);
    display: grid;
    place-items: center;
    pointer-events: none;
  }

  .report-overlay > :global(*) {
    pointer-events: auto;
    max-width: 420px;
    width: 100%;
    max-height: 100%;
    overflow: auto;
  }

  @media (max-width: 1000px) {
    main {
      grid-template-columns: 1fr;
    }
  }
</style>
