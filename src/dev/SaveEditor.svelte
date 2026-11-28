<script lang="ts">
  import { onMount } from 'svelte';
  import { listSaves, readSave, writeSave, type SlotListing } from '../persistence/saves';
  import {
    SAVE_SLOTS,
    SCHEMA_VERSION,
    type SaveFile,
    type SaveListing,
    type SaveSlot,
  } from '../worker/protocol';
  import { saveProblem, syncDerivedFields } from './saveEdits';

  // Dev-only save editor (opened with ?dev=save-editor): edit any slot's raw save file. The game
  // migrates old files when loading but checks only their shape, not the invariants.
  let slots = $state<SlotListing[]>([]);
  let sourceSlot = $state<SaveSlot>('autosave');
  let targetSlot = $state<SaveSlot>('slot-3');
  let file = $state<SaveFile | null>(null);
  let json = $state('');
  /** The JSON box has edits that `file` does not have yet. */
  let jsonDirty = $state(false);
  /** Edits not yet saved or exported, including unapplied JSON. */
  let unsaved = $state(false);
  let message = $state('');
  // Quick edits target the current shape; the game would migrate an older file over them.
  const outdated = $derived(file !== null && file.schemaVersion < SCHEMA_VERSION);

  const refreshSlots = async () => (slots = await listSaves());
  onMount(refreshSlots);

  function describe({ slot, listing }: SlotListing): string {
    if (!listing) return `${slot} (empty)`;
    return `${slot}: ${listing.shopName}, day ${listing.day}, Rp ${listing.money.toLocaleString('id-ID')}`;
  }

  function parse(text: string): SaveFile | null {
    try {
      const value: unknown = JSON.parse(text);
      const problem = saveProblem(value);
      if (!problem) return value as SaveFile;
      message = problem;
    } catch (error) {
      message = `Invalid JSON: ${(error as Error).message}`;
    }
    return null;
  }

  /** Runs `task`, showing its error instead of failing silently. */
  async function reporting(task: () => Promise<void> | void): Promise<void> {
    try {
      await task();
    } catch (error) {
      message = `Failed: ${(error as Error).message}`;
    }
  }

  function open(text: string, from: string): void {
    const parsed = parse(text);
    if (!parsed) return;
    file = parsed;
    showJson();
    unsaved = false;
    message = `Loaded ${from} (schema ${parsed.schemaVersion}).`;
  }

  function showJson(): void {
    if (file) json = JSON.stringify($state.snapshot(file), null, 2);
    jsonDirty = false;
  }

  /** Takes unapplied JSON edits into `file`; false when the text is not a valid save. */
  function applyJson(): boolean {
    if (!jsonDirty) return true;
    const parsed = parse(json);
    if (!parsed) return false;
    file = parsed;
    jsonDirty = false;
    message = 'JSON applied.';
    return true;
  }

  const load = () =>
    reporting(async () => {
      if (unsaved && !confirm('Discard the unsaved edits?')) return;
      const text = await readSave(sourceSlot);
      if (text) open(text, sourceSlot);
      else message = `${sourceSlot} is empty.`;
    });

  /**
   * A quick edit from a number input. An empty field, or JSON edits that cannot be applied, leave
   * the file alone; either way the input then shows the value `stored` reads from the file.
   */
  function quickEdit(
    event: Event,
    edit: (file: SaveFile, value: number) => void,
    stored: (file: SaveFile) => number | undefined,
  ): void {
    const input = event.currentTarget as HTMLInputElement;
    const value = Math.round(Number(input.value));
    // Infinity or a huge number would be saved as null.
    const valid = input.value !== '' && Number.isSafeInteger(value) && value >= 0;
    if (file && applyJson() && valid) {
      edit(file, value);
      showJson();
      unsaved = true;
    }
    input.value = String((file && stored(file)) ?? '');
  }

  const stockInFile = (file: SaveFile, productId: string) =>
    file.state.inventory.find((stock) => stock.productId === productId);

  /** The file as it will be stored: unapplied JSON taken in, derived fields synced. */
  function finished(): { ready: SaveFile; listing: SaveListing } | null {
    if (!file || !applyJson()) return null;
    const listing = syncDerivedFields(file, Date.now());
    showJson();
    return { ready: $state.snapshot(file) as SaveFile, listing };
  }

  const save = () =>
    reporting(async () => {
      const result = finished();
      if (!result) return;
      await writeSave(targetSlot, JSON.stringify(result.ready), result.listing);
      unsaved = false;
      await refreshSlots();
      message = `Saved to ${targetSlot}. Load it from the main menu.`;
    });

  const exportFile = () =>
    reporting(() => {
      const result = finished();
      if (!result) return;
      const { ready } = result;
      const blob = new Blob([JSON.stringify(ready)], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `juragan-${ready.summary.shopName}-day-${ready.summary.day}.json`;
      link.click();
      // Some browsers read the blob after click() returns.
      setTimeout(() => URL.revokeObjectURL(link.href));
    });

  async function importFile(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const picked = input.files?.[0];
    input.value = '';
    if (picked) await reporting(async () => open(await picked.text(), picked.name));
  }
</script>

<main data-testid="save-editor">
  <header>
    <h1>Save editor</h1>
    <a href="./">Back to game</a>
  </header>
  <p class="hint">
    Edits the stored file directly. Close the game in other tabs first: its autosave can overwrite
    your changes. On save, the starting capital absorbs money edits so the ledger invariant holds.
    Nothing else is checked: prices outside the allowed range, stock above capacity and so on. The
    day shown in the menu does not follow tick edits.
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

  {#if file && outdated}
    <p class="message">
      Schema {file.schemaVersion} is older than {SCHEMA_VERSION}: quick edits are off because the
      game migrates the file on load. Load it in the game and save again first, or edit the JSON.
    </p>
  {/if}

  {#if file}
    <fieldset disabled={outdated}>
      <section class="grid">
        <label>
          Uang
          <input
            type="number"
            value={file.state.money}
            onchange={(event) =>
              quickEdit(
                event,
                (edited, value) => (edited.state.money = value),
                (edited) => edited.state.money,
              )}
          />
        </label>
        <label>
          Reputasi (0-100)
          <input
            type="number"
            min="0"
            max="100"
            value={file.state.reputation}
            onchange={(event) =>
              quickEdit(
                event,
                (edited, value) => (edited.state.reputation = Math.min(100, value)),
                (edited) => edited.state.reputation,
              )}
          />
        </label>
        <label>
          Omzet kumulatif
          <input
            type="number"
            value={file.state.cumulativeRevenue}
            onchange={(event) =>
              quickEdit(
                event,
                (edited, value) => (edited.state.cumulativeRevenue = value),
                (edited) => edited.state.cumulativeRevenue,
              )}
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
                    onchange={(event) =>
                      quickEdit(
                        event,
                        (edited, value) => {
                          const target = stockInFile(edited, stock.productId);
                          if (target) target[field] = value;
                        },
                        (edited) => stockInFile(edited, stock.productId)?.[field],
                      )}
                  />
                </td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </fieldset>

    <label class="json">
      Raw JSON (whole save file)
      <textarea bind:value={json} oninput={() => (jsonDirty = unsaved = true)} spellcheck="false"
      ></textarea>
    </label>

    <section class="row">
      <button onclick={() => applyJson() && showJson()} disabled={!jsonDirty}>Apply JSON</button>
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

  fieldset {
    display: grid;
    gap: 12px;
    margin: 0;
    padding: 0;
    border: 0;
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
