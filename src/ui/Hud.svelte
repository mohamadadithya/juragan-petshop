<script lang="ts">
  import { game } from '../bridge/game.svelte';
  import { id } from '../i18n/id';
  import type { UiSnapshot } from '../sim';
  import { SPEEDS } from '../worker/protocol';
  import { formatClock, formatRupiah } from './format';

  let {
    snapshot,
    stockOpen,
    onToggleStock,
    onSave,
  }: {
    snapshot: UiSnapshot;
    stockOpen: boolean;
    onToggleStock: () => void;
    onSave: () => void;
  } = $props();

  const closed = $derived(game.report !== null);
  const speedLocked = $derived(closed || snapshot.status !== 'running');
</script>

<header class="card hud">
  <div class="shop">
    <h1><span class="icon" aria-hidden="true">{id.hudIcons.shop}</span>{snapshot.shopName}</h1>
    <span class="muted">{id.hud.owner(snapshot.ownerName)}</span>
  </div>

  <div class="stat">
    <span class="muted">
      <span class="icon" aria-hidden="true">{id.hudIcons.day}</span>
      {id.hud.day(snapshot.day, id.weekdays[snapshot.dayOfWeek] ?? '')}
    </span>
    <strong class="number" data-testid="clock">
      {closed ? id.hud.closed : formatClock(snapshot.hour, snapshot.minute)}
    </strong>
  </div>

  <div class="stat">
    <span class="muted">
      <span class="icon" aria-hidden="true">{id.hudIcons.money}</span>{id.hud.money}
    </span>
    <strong class="number" class:negative={snapshot.money < 0} data-testid="money">
      {formatRupiah(snapshot.money)}
    </strong>
  </div>

  <div class="stat">
    <span class="muted">
      <span class="icon" aria-hidden="true">{id.hudIcons.reputation}</span>{id.hud.reputation}
    </span>
    <strong class="number">{Math.round(snapshot.reputation)}/100</strong>
  </div>

  <div class="speeds" role="group" aria-label={id.hud.speedLabel}>
    {#each SPEEDS as speed (speed)}
      <button
        aria-pressed={game.speed === speed}
        class:primary={game.speed === speed}
        disabled={speedLocked}
        onclick={() => game.setSpeed(speed)}
      >
        <span class="icon" aria-hidden="true">{id.speedIcons[speed]}</span>{id.speeds[speed]}
      </button>
    {/each}
  </div>

  <div class="actions">
    <button
      aria-expanded={stockOpen}
      aria-controls="stock-panel"
      class:primary={stockOpen}
      onclick={onToggleStock}
    >
      <span class="icon" aria-hidden="true">{id.hudIcons.stock}</span>{id.hud.stock}
    </button>
    <button onclick={onSave}>
      <span class="icon" aria-hidden="true">{id.hudIcons.save}</span>{id.hud.save}
    </button>
    <button onclick={game.quitToMenu}>
      <span class="icon" aria-hidden="true">{id.hudIcons.menu}</span>{id.hud.menu}
    </button>
  </div>
</header>

<style>
  .hud {
    background: rgb(255 255 255 / 92%);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-4) var(--space-6);
  }

  .shop {
    display: grid;
    margin-right: auto;
  }

  .shop h1 {
    font-size: 1.25rem;
    color: var(--color-primary-strong);
  }

  .stat {
    display: grid;
  }

  .stat strong {
    font-size: 1.15rem;
  }

  .speeds,
  .actions {
    display: flex;
    gap: var(--space-1);
  }

  .icon {
    margin-right: 0.3em;
    font-family: 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif;
  }

  @media (max-width: 760px) {
    .hud {
      gap: var(--space-2) var(--space-4);
      padding: var(--space-3);
    }

    .shop > span {
      display: none;
    }

    .shop h1 {
      font-size: 1.05rem;
    }

    .stat strong {
      font-size: 1rem;
    }
  }
</style>
