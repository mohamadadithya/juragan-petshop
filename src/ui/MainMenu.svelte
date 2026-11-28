<script lang="ts">
  import { onMount } from 'svelte';
  import { game } from '../bridge/game.svelte';
  import { id } from '../i18n/id';
  import type { NameField } from '../sim';
  import { formatRupiah } from './format';

  const DEVLOG_URL = 'https://github.com/mohamadadithya/juragan-petshop/blob/main/docs/devlog.md';
  const NAME_FIELDS = Object.keys(id.nameFields) as NameField[];

  const names = $state<Record<NameField, string>>({ ownerName: '', shopName: '' });

  const errorFor = (field: NameField) => {
    const violation = game.violations.find((item) => item.field === field);
    if (!violation) return null;
    return id.nameRule(id.nameFields[field], violation.min, violation.max);
  };

  onMount(() => {
    void game.refreshSlots();
  });

  function submit(event: SubmitEvent) {
    event.preventDefault();
    game.startNewGame(names.ownerName, names.shopName);
  }
</script>

<main class="menu">
  <header>
    <h1>{id.appTitle}</h1>
    <p class="muted">{id.tagline}</p>
  </header>

  <form class="card" onsubmit={submit} novalidate>
    <h2>{id.menu.newGame}</h2>
    {#each NAME_FIELDS as field (field)}
      {@const error = errorFor(field)}
      <label>
        <span>{id.nameFields[field]}</span>
        <input
          name={field}
          bind:value={names[field]}
          autocomplete="off"
          aria-invalid={error !== null}
        />
        {#if error}<span class="negative" role="alert">{error}</span>{/if}
      </label>
    {/each}
    <button class="primary" type="submit">{id.menu.start}</button>
  </form>

  <section class="card">
    <h2>{id.menu.continueTitle}</h2>
    <ul>
      {#each game.slots as entry (entry.slot)}
        <li>
          <div>
            <strong>{id.slots[entry.slot]}</strong>
            {#if 'summary' in entry}
              <span class="muted">
                {entry.summary.shopName} · {id.menu.slotDetail(
                  entry.summary.day,
                  formatRupiah(entry.summary.money),
                )}
              </span>
            {:else}
              <span class="muted">{id.menu.emptySlot}</span>
            {/if}
          </div>
          <button disabled={!('summary' in entry)} onclick={() => game.loadGame(entry.slot)}>
            {id.menu.load}
          </button>
        </li>
      {/each}
    </ul>
  </section>

  <a class="devlog" href={DEVLOG_URL} target="_blank" rel="noreferrer">{id.devlog}</a>
</main>

<style>
  .menu {
    max-width: 480px;
    margin: 0 auto;
    padding: var(--space-6) var(--space-4);
    display: grid;
    gap: var(--space-4);
  }

  header h1 {
    font-size: 2rem;
    color: var(--color-primary-strong);
  }

  form,
  section {
    display: grid;
    gap: var(--space-3);
  }

  label {
    display: grid;
    gap: var(--space-1);
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }

  li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-3);
  }

  li div {
    display: grid;
  }

  .devlog {
    justify-self: center;
    color: var(--color-primary-strong);
  }
</style>
