<script lang="ts">
  import { onMount } from 'svelte';
  import { listSaves, readSave, writeSave, type SlotListing } from '../persistence/saves';
  import { SAVE_SLOTS, type SaveFile, type SaveSlot } from '../worker/protocol';
  import { listingOf, setMoney } from './saveEdits';

  // Dev-only save editor (opened with ?dev=save-editor): edit any slot's raw save file. The game
  // migrates and checks the file when it is loaded from the main menu.
  let slots = $state<SlotListing[]>([]);
  let sourceSlot = $state<SaveSlot>('autosave');
  let targetSlot = $state<SaveSlot>('slot-3');
  let file = $state<SaveFile | null>(null);
  let json = $state('');
  let message = $state('');

  const refreshSlots = async () => (slots = await listSaves());
  onMount(refreshSlots);

  function describe({ slot, listing }: SlotListing): string {
    if (!listing) return `${slot} (empty)`;
    return `${slot}: ${listing.shopName}, day ${listing.day}, Rp ${listing.money.toLocaleString('id-ID')}`;
  }

  function open(next: SaveFile, from: string): void {
    file = next;
    json = JSON.stringify(next, null, 2);
    message = `Loaded ${from} (schema ${next.schemaVersion}).`;
  }

  async function load(): Promise<void> {
    const text = await readSave(sourceSlot);
    if (!text) {
      message = `${sourceSlot} is empty.`;
      return;
    }
    open(JSON.parse(text) as SaveFile, sourceSlot);
  }

  /** Quick edits change `file`; the JSON view follows. */
  function edited(): void {
    if (file) json = JSON.stringify($state.snapshot(file), null, 2);
  }

  function applyJson(): void {
    try {
      file = JSON.parse(json) as SaveFile;
      message = 'JSON applied.';
    } catch (error) {
      message = `Invalid JSON: ${(error as Error).message}`;
    }
  }

  async function save(): Promise<void> {
    if (!file) return;
    const snapshot = $state.snapshot(file) as SaveFile;
    await writeSave(targetSlot, JSON.stringify(snapshot), listingOf(snapshot, Date.now()));
    await refreshSlots();
    message = `Saved to ${targetSlot}. Load it from the main menu.`;
  }

  function exportFile(): void {
    if (!file) return;
    const blob = new Blob([JSON.stringify($state.snapshot(file))], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `juragan-${file.summary.shopName}-day-${file.summary.day}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function importFile(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const picked = input.files?.[0];
    if (!picked) return;
    try {
      open(JSON.parse(await picked.text()) as SaveFile, picked.name);
    } catch (error) {
      message = `Invalid file: ${(error as Error).message}`;
    }
    input.value = '';
  }

  const asInteger = (event: Event) =>
    Math.max(0, Math.round(Number((event.currentTarget as HTMLInputElement).value)));
</script>

<main data-testid="save-editor">
  <header>
    <h1>Save editor</h1>
    <a href="./">Back to game</a>
  </header>
  <p class="hint">
    Edits the stored file directly. Close the game in other tabs first: its autosave can overwrite
    your changes. Uang keeps the ledger invariant by moving the starting capital.
  </p>

  <section class="row">
    <select bind:value={sourceSlot} aria-label="Source slot">
      {#each slots as slot (slot.slot)}
        <option value={slot.slot}>{describe(slot)}</option>
      {/each}
    </select>
    <button onclick={load}>Load</button>
    <label class="button">
      Import JSON
      <input type="file" accept="application/json,.json" onchange={importFile} hidden />
    </label>
  </section>

  {#if message}<p class="message" role="status">{message}</p>{/if}

  {#if file}
    <section class="grid">
      <label>
        Uang
        <input
          type="number"
          value={file.state.money}
          onchange={(event) => {
            if (file) setMoney(file, asInteger(event));
            edited();
          }}
        />
      </label>
      <label>
        Reputasi (0-100)
        <input
          type="number"
          min="0"
          max="100"
          value={file.state.reputation}
          onchange={(event) => {
            if (file) file.state.reputation = Math.min(100, asInteger(event));
            edited();
          }}
        />
      </label>
      <label>
        Omzet kumulatif
        <input
          type="number"
          value={file.state.cumulativeRevenue}
          onchange={(event) => {
            if (file) file.state.cumulativeRevenue = asInteger(event);
            edited();
          }}
        />
      </label>
    </section>

    <table>
      <thead>
        <tr><th>Product</th><th>Price</th><th>Shelf</th><th>Warehouse</th></tr>
      </thead>
      <tbody>
        {#each file.state.inventory as stock (stock.productId)}
          <tr>
            <td>{stock.productId}</td>
            {#each ['price', 'shelf', 'warehouse'] as const as field (field)}
              <td>
                <input
                  type="number"
                  min="0"
                  value={stock[field]}
                  aria-label={`${stock.productId} ${field}`}
                  onchange={(event) => {
                    stock[field] = asInteger(event);
                    edited();
                  }}
                />
              </td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>

    <label class="json">
      Raw JSON (whole save file)
      <textarea bind:value={json} spellcheck="false"></textarea>
    </label>

    <section class="row">
      <button onclick={applyJson}>Apply JSON</button>
      <span class="spacer"></span>
      <select bind:value={targetSlot} aria-label="Target slot">
        {#each SAVE_SLOTS as slot (slot)}
          <option value={slot}>{slot}</option>
        {/each}
      </select>
      <button class="primary" onclick={save}>Save to slot</button>
      <button onclick={exportFile}>Export JSON</button>
    </section>
  {/if}
</main>

<style>
  main {
    max-width: 960px;
    margin: 0 auto;
    padding: 16px;
    display: grid;
    gap: 12px;
    font-family: system-ui, sans-serif;
    font-size: 14px;
  }

  header,
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  header {
    justify-content: space-between;
  }

  h1 {
    margin: 0;
    font-size: 20px;
  }

  .hint,
  .message {
    margin: 0;
    color: #6b5a48;
  }

  .message {
    font-weight: 600;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 8px;
  }

  label {
    display: grid;
    gap: 4px;
  }

  .button {
    display: inline-block;
    padding: 4px 10px;
    border: 1px solid #b9a78f;
    border-radius: 6px;
    cursor: pointer;
  }

  table {
    border-collapse: collapse;
    width: 100%;
  }

  th,
  td {
    padding: 2px 6px;
    text-align: left;
  }

  td input {
    width: 100%;
    max-width: 120px;
  }

  .json textarea {
    min-height: 320px;
    font-family: ui-monospace, monospace;
    font-size: 12px;
  }

  .spacer {
    flex: 1;
  }
</style>
