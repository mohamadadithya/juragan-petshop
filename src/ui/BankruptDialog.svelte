<script lang="ts">
  import { game } from '../bridge/game.svelte';
  import { id } from '../i18n/id';
</script>

<div class="overlay">
  <div class="card dialog" role="alertdialog" aria-modal="true" aria-labelledby="bankrupt-title">
    <h2 id="bankrupt-title" class="negative">{id.bankrupt.title}</h2>
    <p>{id.bankrupt.body}</p>
    <!-- svelte-ignore a11y_autofocus -->
    <button class="primary" autofocus onclick={game.quitToMenu}>{id.bankrupt.backToMenu}</button>
  </div>
</div>

<style>
  .dialog {
    display: grid;
    gap: var(--space-3);
    max-width: 360px;
  }

  p {
    margin: 0;
  }
</style>
