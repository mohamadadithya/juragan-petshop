<script lang="ts">
  import { game } from '../bridge/game.svelte';
  import { id } from '../i18n/id';
  import { SAVE_SLOTS, type SaveSlot } from '../worker/protocol';

  let { onClose }: { onClose: () => void } = $props();

  const manualSlots = SAVE_SLOTS.filter((slot) => slot !== 'autosave');

  function save(slot: SaveSlot) {
    game.saveGame(slot);
    onClose();
  }
</script>

<svelte:window onkeydown={(event) => event.key === 'Escape' && onClose()} />

<div class="overlay">
  <div class="card dialog" role="dialog" aria-modal="true" aria-labelledby="save-title">
    <h2 id="save-title">{id.saveDialog.title}</h2>
    {#each manualSlots as slot, index (slot)}
      <!-- svelte-ignore a11y_autofocus -->
      <button autofocus={index === 0} onclick={() => save(slot)}>
        {id.slots[slot]} — {id.saveDialog.save}
      </button>
    {/each}
    <button onclick={onClose}>{id.saveDialog.cancel}</button>
  </div>
</div>

<style>
  .dialog {
    display: grid;
    gap: var(--space-2);
    min-width: min(320px, 100%);
  }
</style>
