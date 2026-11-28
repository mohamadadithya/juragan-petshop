<script lang="ts">
  import { game } from '../bridge/game.svelte';
  import BankruptDialog from './BankruptDialog.svelte';
  import ClosedShopCard from './ClosedShopCard.svelte';
  import DayReportCard from './DayReportCard.svelte';
  import Hud from './Hud.svelte';
  import SaveDialog from './SaveDialog.svelte';
  import StockPanel from './StockPanel.svelte';
  import TodayCard from './TodayCard.svelte';
  import WorldView from './WorldView.svelte';

  let saving = $state(false);
  let stockOpen = $state(true);
  let hud: HTMLElement | undefined = $state();
  let stock: HTMLElement | undefined = $state();
  let viewport = $state({ width: 0, height: 0 });
  let hudHeight = $state(0);
  let stockSize = $state({ width: 0, height: 0 });

  const hudBottom = $derived((hud?.offsetTop ?? 0) + hudHeight);
  const panelIsSheet = $derived(stockSize.width > viewport.width * 0.6);
  let sheetChecked = false;

  // On narrow screens the panel is a sheet over half the world: start with it closed.
  $effect(() => {
    if (sheetChecked || stockSize.width === 0) return;
    sheetChecked = true;
    if (panelIsSheet) stockOpen = false;
  });

  // The world fills the screen under the UI: tell the renderer what the UI covers, so the
  // shop is framed in the visible part. A wide panel sits on the right; on narrow screens it
  // becomes a sheet at the bottom (see the media query below).
  $effect(() => {
    const panelOpen = stockOpen && stock !== undefined;
    game.setWorldInsets({
      top: hudBottom,
      right: panelOpen && !panelIsSheet ? viewport.width - (stock?.offsetLeft ?? 0) : 0,
      bottom: panelOpen && panelIsSheet ? viewport.height - (stock?.offsetTop ?? 0) : 0,
      left: 0,
    });
  });
</script>

<svelte:window bind:innerWidth={viewport.width} bind:innerHeight={viewport.height} />

{#if game.snapshot}
  {@const snapshot = game.snapshot}
  <div class="game" style:--hud-bottom={`${hudBottom}px`}>
    <div class="world-layer">
      <WorldView />
    </div>

    <div class="hud-layer" bind:this={hud} bind:clientHeight={hudHeight}>
      <Hud
        {snapshot}
        {stockOpen}
        onToggleStock={() => (stockOpen = !stockOpen)}
        onSave={() => (saving = true)}
      />
    </div>

    {#if stockOpen}
      <aside
        class="stock-layer"
        bind:this={stock}
        bind:clientWidth={stockSize.width}
        bind:clientHeight={stockSize.height}
        id="stock-panel"
      >
        <StockPanel {snapshot} />
      </aside>
    {/if}

    {#if !(stockOpen && panelIsSheet)}
      <div class="today-layer">
        <TodayCard {snapshot} />
      </div>
    {/if}

    {#if game.report}
      <div class="report-layer">
        <DayReportCard report={game.report} />
      </div>
    {:else if game.closed}
      <div class="report-layer">
        <ClosedShopCard {snapshot} />
      </div>
    {/if}
  </div>

  {#if saving}
    <SaveDialog onClose={() => (saving = false)} />
  {/if}
  {#if snapshot.status === 'bankrupt'}
    <BankruptDialog />
  {/if}
{/if}

<style>
  .game {
    position: fixed;
    inset: 0;
    overflow: hidden;
  }

  .world-layer {
    position: absolute;
    inset: 0;
  }

  /* Floating layers let clicks through to the world except on their own cards. */
  .hud-layer,
  .stock-layer,
  .today-layer,
  .report-layer {
    position: absolute;
    pointer-events: none;
  }

  .hud-layer > :global(*),
  .stock-layer > :global(*),
  .today-layer > :global(*),
  .report-layer > :global(*) {
    pointer-events: auto;
  }

  .hud-layer {
    top: var(--space-3);
    left: var(--space-3);
    right: var(--space-3);
  }

  .stock-layer {
    top: calc(var(--hud-bottom) + var(--space-2));
    right: var(--space-3);
    bottom: var(--space-3);
    width: min(420px, calc(100vw - 2 * var(--space-3)));
    display: flex;
    flex-direction: column;
  }

  .stock-layer > :global(*) {
    max-height: 100%;
    overflow: auto;
  }

  .today-layer {
    left: var(--space-3);
    bottom: var(--space-3);
    width: min(280px, calc(100vw - 2 * var(--space-3)));
  }

  .report-layer {
    inset: 0;
    display: grid;
    place-items: center;
    padding: var(--space-4);
  }

  .report-layer > :global(*) {
    width: min(420px, 100%);
    max-height: 100%;
    overflow: auto;
  }

  @media (max-width: 760px) {
    .stock-layer {
      top: auto;
      left: var(--space-3);
      width: auto;
      height: 45vh;
    }

    .today-layer {
      right: var(--space-3);
      width: auto;
    }
  }
</style>
