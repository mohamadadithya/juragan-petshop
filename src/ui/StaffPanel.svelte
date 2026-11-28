<script lang="ts">
  import { id } from '../i18n/id';
  import type { StaffRole, UiSnapshot } from '../sim';
  import CandidateRow from './CandidateRow.svelte';
  import StaffRow from './StaffRow.svelte';

  let { snapshot }: { snapshot: UiSnapshot } = $props();

  const ROLES = Object.keys(id.staff.roles) as StaffRole[];
  const full = $derived(snapshot.staff.length >= snapshot.maxStaff);
</script>

<section class="card" data-testid="staff-panel">
  <header>
    <h2>{id.staff.title}</h2>
    <span class="muted number">{id.staff.count(snapshot.staff.length, snapshot.maxStaff)}</span>
  </header>

  {#if snapshot.staff.length === 0}
    <p class="muted">{id.staff.empty}</p>
  {:else}
    <ul>
      {#each snapshot.staff as member (member.id)}
        <StaffRow
          {member}
          shopOpen={snapshot.phase === 'open'}
          energy={snapshot.staffEnergy}
          nameLength={snapshot.personNameLength}
        />
      {/each}
    </ul>
  {/if}

  <h3>{id.staff.candidatesTitle}</h3>
  <p class="muted hint">{id.staff.candidatesHint}</p>
  {#if snapshot.candidates.length === 0}
    <p class="muted">{id.staff.noCandidates}</p>
  {/if}
  {#each ROLES as role (role)}
    {@const candidates = snapshot.candidates.filter((candidate) => candidate.role === role)}
    {#if candidates.length > 0}
      <h4>{id.staff.roles[role]}</h4>
      <p class="muted hint">{id.staff.roleHints[role]}</p>
      <ul>
        {#each candidates as candidate (candidate.id)}
          <CandidateRow {candidate} {full} freeCashierDesks={snapshot.freeCashierDesks} />
        {/each}
      </ul>
    {/if}
  {/each}
</section>

<style>
  section {
    display: grid;
    gap: var(--space-3);
  }

  header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
  }

  h3,
  h4,
  p {
    margin: 0;
  }

  .hint {
    font-size: 0.85rem;
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
</style>
