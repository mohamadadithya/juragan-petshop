<script lang="ts">
  import { game } from '../bridge/game.svelte';
  import { id } from '../i18n/id';
  import type { StaffSnapshot, UiSnapshot } from '../sim';
  import { formatRupiah } from './format';
  import { staffActivity } from './staffActivity';

  let {
    member,
    shopOpen,
    energy,
    nameLength,
  }: {
    member: StaffSnapshot;
    shopOpen: boolean;
    energy: UiSnapshot['staffEnergy'];
    nameLength: UiSnapshot['personNameLength'];
  } = $props();

  let renaming = $state(false);
  let nameDraft = $state('');
  let confirmingFire = $state(false);

  function startRename() {
    nameDraft = member.name;
    renaming = true;
  }

  function submitName(event: SubmitEvent) {
    event.preventDefault();
    renaming = false;
    if (nameDraft.trim() === member.name) return;
    game.sendCommand({ type: 'RENAME_PERSON', personId: member.id, name: nameDraft });
  }

  function fire() {
    confirmingFire = false;
    game.sendCommand({ type: 'FIRE_STAFF', personId: member.id });
  }
</script>

<li class="row" data-testid={`staff-${member.id}`}>
  {#if renaming}
    <form class="rename" onsubmit={submitName}>
      <input
        bind:value={nameDraft}
        minlength={nameLength.min}
        maxlength={nameLength.max}
        required
        aria-label={id.staff.renameLabel(member.name)}
      />
      <button type="submit" class="primary">{id.staff.saveName}</button>
      <button type="button" onclick={() => (renaming = false)}>{id.staff.cancel}</button>
    </form>
  {:else}
    <div class="name">
      <strong>{member.name}</strong>
      <button class="small" onclick={startRename}>{id.staff.rename}</button>
    </div>
  {/if}

  <span class="muted">
    {id.staff.roles[member.role]} · {id.staff.wage(formatRupiah(member.dailyWage))}
  </span>
  <span class="muted">{id.staff.speed(member.walkTilesPerTick)}</span>
  <span class="activity">{staffActivity(member.state, member.task)}</span>
  <label class="energy">
    <span class="muted">{id.staff.energy}</span>
    <meter
      min="0"
      max={energy.full}
      low={energy.breakBelow}
      high={energy.backAt}
      optimum={energy.full}
      value={member.energy}
    ></meter>
    <span class="number">{member.energy}</span>
  </label>

  <div class="fire">
    {#if confirmingFire}
      <button class="danger" onclick={fire}>{id.staff.confirmFire}</button>
      <button onclick={() => (confirmingFire = false)}>{id.staff.cancel}</button>
      {#if shopOpen}<span class="muted hint">{id.staff.fireHint}</span>{/if}
    {:else}
      <button onclick={() => (confirmingFire = true)}>{id.staff.fire}</button>
    {/if}
  </div>
</li>

<style>
  .row {
    display: grid;
    gap: var(--space-1);
    padding: var(--space-3);
    border-radius: var(--radius-small);
    background: var(--color-surface-muted);
  }

  .name,
  .rename,
  .fire {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .rename input {
    flex: 1;
    min-width: 0;
  }

  .small {
    padding: 2px var(--space-2);
    font-size: 0.8rem;
  }

  .activity {
    font-weight: 600;
  }

  .energy {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: var(--space-2);
    font-size: 0.85rem;
  }

  meter {
    width: 100%;
  }

  .danger {
    border-color: var(--color-negative);
    color: var(--color-negative);
  }

  .hint {
    flex-basis: 100%;
    font-size: 0.8rem;
  }
</style>
