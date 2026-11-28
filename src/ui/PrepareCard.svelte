<script lang="ts">
  import { game } from '../bridge/game.svelte';
  import { id } from '../i18n/id';
</script>

<section class="card" aria-labelledby="prepare-title" data-testid="prepare">
  <h2 id="prepare-title">{id.prepare.title}</h2>
  <p>{id.prepare.body}</p>
  <button class="primary" onclick={game.openShop}>{id.prepare.open}</button>
</section>

<style>
  section {
    display: grid;
    gap: var(--space-3);
    border-color: var(--color-accent);
  }

  p {
    margin: 0;
  }
</style>
