<script lang="ts">
  import { game } from '../bridge/game.svelte';
  import { id } from '../i18n/id';
  import type { StageId } from '../sim';

  let { stage }: { stage: StageId } = $props();
</script>

<section class="card" aria-labelledby="milestone-title" data-testid="milestone">
  <h2 id="milestone-title">{id.milestones[stage].title}</h2>
  <p>{id.milestones[stage].body}</p>
  <button class="primary" onclick={game.dismissMilestone}>{id.continue}</button>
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
