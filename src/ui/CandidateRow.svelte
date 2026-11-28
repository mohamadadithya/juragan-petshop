<script lang="ts">
  import { game } from '../bridge/game.svelte';
  import { id } from '../i18n/id';
  import type { CandidateSnapshot } from '../sim';
  import { formatRupiah } from './format';

  let { candidate }: { candidate: CandidateSnapshot } = $props();

  // The sim tells why a hire would be rejected, so the button follows the same rule.
  const blocked = $derived(candidate.hireRejection ? id.rejections[candidate.hireRejection] : null);
</script>

<li class="row" data-testid={`candidate-${candidate.id}`}>
  <div class="details">
    <strong>{candidate.name}</strong>
    <span class="muted">
      {id.staff.roles[candidate.role]} · {id.staff.wage(formatRupiah(candidate.dailyWage))}
    </span>
    <span class="muted">{id.staff.speed(candidate.walkTilesPerTick)}</span>
  </div>
  <button
    class="primary"
    disabled={blocked !== null}
    title={blocked ?? undefined}
    onclick={() => game.sendCommand({ type: 'HIRE_STAFF', candidateId: candidate.id })}
  >
    {id.staff.hire}
  </button>
</li>

<style>
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3);
    border-radius: var(--radius-small);
    background: var(--color-surface-muted);
  }

  .details {
    display: grid;
    gap: var(--space-1);
  }
</style>
