<script lang="ts">
  import { game, type Notice } from '../bridge/game.svelte';
  import { id } from '../i18n/id';

  function textOf(notice: Notice): string {
    switch (notice.type) {
      case 'STOCK_OUT':
        return id.notices.stockOut(id.products[notice.productId]);
      case 'CUSTOMERS_LEFT_ANGRY':
        return id.notices.leftAngry(notice.names);
      case 'COMMAND_REJECTED':
        return id.rejections[notice.reason];
      case 'BANKRUPT':
        return id.notices.bankrupt;
      case 'STAGE_AVAILABLE':
        return id.notices.stageAvailable(id.stages[notice.stage]);
      case 'GAME_SAVED':
        return id.notices.saved(id.slots[notice.slot]);
      case 'SAVE_FAILED':
        return id.notices.saveFailed;
      case 'LOAD_FAILED':
        return id.notices.loadFailed;
      case 'SIMULATION_FAILED':
        return id.notices.simulationFailed;
      case 'WORLD_FAILED':
        return id.notices.worldFailed;
    }
  }

  const isWarning = (notice: Notice) =>
    notice.type !== 'GAME_SAVED' && notice.type !== 'STAGE_AVAILABLE';
</script>

<div class="notices" aria-live="polite">
  {#each game.notices as { id: noticeId, notice } (noticeId)}
    <div class="notice card" class:warning={isWarning(notice)} role="status">
      <span>{textOf(notice)}</span>
      <button aria-label={id.notices.dismiss} onclick={() => game.dismiss(noticeId)}>×</button>
    </div>
  {/each}
</div>

<style>
  .notices {
    position: fixed;
    left: 50%;
    transform: translateX(-50%);
    bottom: var(--space-4);
    display: grid;
    gap: var(--space-2);
    width: min(360px, calc(100vw - 2 * var(--space-4)));
    z-index: 20;
  }

  .notice {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border-left: 4px solid var(--color-primary);
  }

  .notice.warning {
    border-left-color: var(--color-accent);
  }

  .notice button {
    border: none;
    padding: 0 var(--space-1);
    font-size: 1.2rem;
    line-height: 1;
  }
</style>
