<script lang="ts">
  import { game } from '../bridge/game.svelte';
  import { id } from '../i18n/id';
  import type { UiSnapshot } from '../sim';
  import { SPEEDS } from '../worker/protocol';
  import { formatClock, formatRupiah } from './format';
  import type { SidePanel } from './sidePanel';

  let {
    snapshot,
    panel,
    onTogglePanel,
    onSave,
  }: {
    snapshot: UiSnapshot;
    panel: SidePanel | null;
    onTogglePanel: (panel: SidePanel) => void;
    onSave: () => void;
  } = $props();

  const speedLocked = $derived(game.closed || snapshot.status !== 'running');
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
      {game.closed ? id.hud.closed : formatClock(snapshot.hour, snapshot.minute)}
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
      aria-expanded={panel === 'stock'}
      aria-controls="side-panel"
      class:primary={panel === 'stock'}
      onclick={() => onTogglePanel('stock')}
    >
      <span class="icon" aria-hidden="true">{id.hudIcons.stock}</span><span class="label">
        {id.hud.stock}
      </span>
    </button>
    <button
      aria-expanded={panel === 'staff'}
      aria-controls="side-panel"
      class:primary={panel === 'staff'}
      onclick={() => onTogglePanel('staff')}
    >
      <span class="icon" aria-hidden="true">{id.hudIcons.staff}</span><span class="label">
        {id.hud.staff}
      </span>
    </button>
    <button
      aria-expanded={panel === 'business'}
      aria-controls="side-panel"
      class:primary={panel === 'business'}
      onclick={() => onTogglePanel('business')}
    >
      <span class="icon" aria-hidden="true">{id.hudIcons.business}</span><span class="label">
        {id.hud.business}
      </span>
    </button>
    <button onclick={onSave}>
      <span class="icon" aria-hidden="true">{id.hudIcons.save}</span><span class="label">
        {id.hud.save}
      </span>
    </button>
    <button onclick={game.quitToMenu}>
      <span class="icon" aria-hidden="true">{id.hudIcons.menu}</span><span class="label">
        {id.hud.menu}
      </span>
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
    flex-wrap: wrap;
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

    /* Icons only, so the actions fit on one row; the text stays for screen readers. */
    .actions .label {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }

    .actions .icon {
      margin-right: 0;
    }
  }
</style>
