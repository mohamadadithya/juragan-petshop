import type {
  Command,
  DayReport,
  Gender,
  NameRuleViolation,
  ProductId,
  SimEvent,
  StageId,
  UiSnapshot,
} from '../sim';
import { listSaves, readSave, writeSave, type SlotListing } from '../persistence/saves';
import {
  createWorldRenderer,
  type Insets,
  type ShelfStock,
  type WorldRenderer,
} from '../render/world';
import {
  SAVE_SLOTS,
  type AgentInfo,
  type PerfStats,
  type SaveSlot,
  type Speed,
  type WorkerToMainMessage,
  type WorldView,
} from '../worker/protocol';
import { id } from '../i18n/id';
import { formatRupiah } from '../ui/format';
import { createSimWorker, type SimWorker } from './worker';

export type PlaySpeed = Exclude<Speed, 0>;

export type Notice =
  | Extract<SimEvent, { type: 'STOCK_OUT' | 'COMMAND_REJECTED' | 'BANKRUPT' | 'STAGE_AVAILABLE' }>
  | { type: 'CUSTOMERS_LEFT_ANGRY'; names: string[] }
  | { type: 'GAME_SAVED'; slot: SaveSlot }
  | { type: 'SAVE_FAILED' }
  | { type: 'LOAD_FAILED' }
  | { type: 'SIMULATION_FAILED' }
  | { type: 'WORLD_FAILED' };

const NOTICE_MS = 4000;
/** How often the tooltip refreshes while the cursor rests on the same agent. */
const HOVER_REFRESH_MS = 500;
const MAX_NOTICES = 4;
/** Longest an autosave write waits for the browser to be idle. */
const AUTOSAVE_IDLE_TIMEOUT_MS = 2000;

/** Runs `task` once the browser is idle, so it does not share a frame with the UI update. */
function whenIdle(task: () => void, timeoutMs: number): void {
  if ('requestIdleCallback' in window) requestIdleCallback(task, { timeout: timeoutMs });
  else setTimeout(task, 0);
}

/** Worker messages and applied UI snapshots, read by the dev overlay (PLAN section 8). */
export const counters = { workerMessages: 0, uiUpdates: 0 };

function shelfStockOf(snapshot: UiSnapshot): ShelfStock[] {
  return snapshot.products.map((product) => ({
    productId: product.productId,
    units: product.shelf,
    capacity: snapshot.shelfCapacity,
  }));
}

function noticesFrom(events: readonly SimEvent[]): Notice[] {
  const notices: Notice[] = [];
  const leftAngry: string[] = [];
  for (const event of events) {
    if (event.type === 'CUSTOMER_LEFT_ANGRY') leftAngry.push(event.customerName);
    if (
      event.type === 'STOCK_OUT' ||
      event.type === 'COMMAND_REJECTED' ||
      event.type === 'BANKRUPT' ||
      event.type === 'STAGE_AVAILABLE'
    ) {
      notices.push(event);
    }
  }
  if (leftAngry.length > 0) notices.push({ type: 'CUSTOMERS_LEFT_ANGRY', names: leftAngry });
  return notices;
}

class GameStore {
  screen = $state<'menu' | 'game'>('menu');
  snapshot = $state.raw<UiSnapshot | null>(null);
  speed = $state<Speed>(0);
  playSpeed = $state<PlaySpeed>(1);
  report = $state.raw<DayReport | null>(null);
  violations = $state.raw<NameRuleViolation[]>([]);
  notices = $state<{ id: number; notice: Notice }[]>([]);
  slots = $state.raw<SlotListing[]>([]);
  perf = $state.raw<PerfStats | null>(null);
  /** Product art from the world renderer for the stock panel; empty until it is ready. */
  productIcons = $state.raw<Partial<Record<ProductId, string>>>({});
  /** The stage just opened, shown as a milestone card until the player closes it. */
  milestone = $state<StageId | null>(null);
  /** Moving shelves while the shop is closed; `selected` is the shelf picked to move. */
  layoutEdit = $state.raw<{ selected: ProductId | null } | null>(null);
  /** Agent under the cursor, with the screen position for its tooltip. */
  hovered = $state.raw<{ info: AgentInfo; x: number; y: number } | null>(null);

  #worker: SimWorker | null = null;
  /** True between INIT and its first snapshot; only then may a snapshot open the game screen. */
  #starting = false;
  #nextNoticeId = 1;
  #renderer: WorldRenderer | null = null;
  #world: WorldView | null = null;
  #lastFrame: ArrayBuffer | null = null;
  #worldInsets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  #hoverRequest: { agentId: number; x: number; y: number; requestedAt: number } | null = null;
  /** The end-of-day autosave, until it is written (see SAVE_DATA). */
  #pendingAutosave: Extract<WorkerToMainMessage, { type: 'SAVE_DATA' }> | null = null;

  #send: SimWorker['send'] = (message) => {
    if (!this.#worker) {
      this.#worker = createSimWorker();
      this.#worker.onMessage(this.#receive);
      this.#worker.onError(this.#workerFailed);
      // PLAN section 7: a hidden tab switches the worker to the aggregate model.
      document.addEventListener('visibilitychange', () => {
        const visible = document.visibilityState === 'visible';
        // The tab may be closing: do not leave the end-of-day autosave unwritten.
        if (!visible) this.#flushAutosave();
        this.#send({ type: 'VISIBILITY', visible });
      });
    }
    this.#worker.send(message);
  };

  #receive = (message: WorkerToMainMessage) => {
    counters.workerMessages += 1;
    switch (message.type) {
      case 'LOAD_REJECTED':
        this.#starting = false;
        this.#notify({ type: 'LOAD_FAILED' });
        return;
      case 'INIT_REJECTED':
        this.#starting = false;
        this.violations = message.violations;
        return;
      case 'UI_SNAPSHOT':
        // A snapshot still in flight after "Menu" must not pull the player back into the game.
        if (this.screen === 'menu' && !this.#starting) return;
        counters.uiUpdates += 1;
        this.snapshot = message.snapshot;
        this.#renderer?.setShelfStock(shelfStockOf(message.snapshot));
        // Shelves can only move while the shop is closed.
        if (
          this.layoutEdit &&
          (message.snapshot.phase === 'open' || !message.snapshot.canEditLayout)
        ) {
          this.stopLayoutEdit();
        }
        // The bridge owns the speed: snapshots already in flight must not undo a click.
        // The worker only changes it itself when the shop closes (DAY_REPORT, below).
        if (this.#starting) this.speed = message.speed;
        this.violations = [];
        this.screen = 'game';
        this.#starting = false;
        return;
      case 'EVENTS':
        for (const notice of noticesFrom(message.events)) this.#notify(notice);
        for (const event of message.events) {
          if (event.type === 'STAGE_UNLOCKED') this.milestone = event.stage;
          if (event.type !== 'SALE') continue;
          this.#renderer?.showFloatingText(
            event.customerId,
            id.world.income(formatRupiah(event.amount)),
          );
        }
        return;
      case 'DAY_REPORT':
        this.report = message.report;
        this.speed = 0;
        this.#send({ type: 'REQUEST_SAVE', slot: 'autosave' });
        return;
      case 'SAVE_DATA':
        // The end-of-day autosave arrives with the daily report: the worker already froze its
        // contents, so writing it can wait until the report is on screen.
        if (message.slot === 'autosave') {
          this.#pendingAutosave = message;
          whenIdle(this.#flushAutosave, AUTOSAVE_IDLE_TIMEOUT_MS);
          return;
        }
        this.#store(message);
        return;
      case 'PERF':
        this.perf = message.stats;
        return;
      case 'WORLD_LAYOUT':
        this.#world = message.world;
        this.#renderer?.setWorld(message.world);
        this.#showLayoutEdit();
        return;
      case 'RENDER_FRAME':
        this.#lastFrame = message.buffer;
        this.#renderer?.pushFrame(message.buffer);
        return;
      case 'AGENT_INFO': {
        const request = this.#hoverRequest;
        if (request?.agentId !== message.agentId) return;
        this.hovered = message.info ? { info: message.info, x: request.x, y: request.y } : null;
        return;
      }
    }
  };

  /** Writes the end-of-day autosave if it is still waiting for idle time. */
  #flushAutosave = () => {
    const pending = this.#pendingAutosave;
    if (!pending) return;
    this.#pendingAutosave = null;
    this.#store(pending);
  };

  #store({ slot, file, listing }: Extract<WorkerToMainMessage, { type: 'SAVE_DATA' }>) {
    writeSave(slot, file, listing)
      .then(() => {
        // The menu may have listed the slots before this (deferred) write finished.
        if (this.screen === 'menu') void this.refreshSlots();
        if (slot !== 'autosave') this.#notify({ type: 'GAME_SAVED', slot });
      })
      .catch(() => this.#notify({ type: 'SAVE_FAILED' }));
  }

  #workerFailed = () => {
    this.#notify({ type: this.#starting ? 'LOAD_FAILED' : 'SIMULATION_FAILED' });
    this.#starting = false;
  };

  #notify(notice: Notice) {
    const id = this.#nextNoticeId++;
    this.notices = [...this.notices, { id, notice }].slice(-MAX_NOTICES);
    setTimeout(() => this.dismiss(id), NOTICE_MS);
  }

  /** Draws the world into `host`; returns the cleanup for when the host leaves the page. */
  attachWorld = (host: HTMLElement) => {
    let detached = false;
    createWorldRenderer(host)
      .then((renderer) => {
        if (detached) {
          renderer.destroy();
          return;
        }
        this.#renderer = renderer;
        renderer.setInsets(this.#worldInsets);
        if (this.#world) renderer.setWorld(this.#world);
        if (this.snapshot) renderer.setShelfStock(shelfStockOf(this.snapshot));
        if (this.#lastFrame) renderer.pushFrame(this.#lastFrame);
        renderer.onHover(this.#hover);
        // Read back once per session: extracting every texture is a main-thread burst.
        if (Object.keys(this.productIcons).length === 0) {
          renderer
            .productIcons()
            .then((icons) => (this.productIcons = icons))
            // Icons are decoration: the stock panel works without them.
            .catch(() => {});
        }
        renderer.onTileClick(this.#clickTile);
        this.#showLayoutEdit();
      })
      // e.g. WebGL unavailable: the rest of the game keeps working without the world view.
      .catch(() => this.#notify({ type: 'WORLD_FAILED' }));
    return () => {
      detached = true;
      this.#renderer?.destroy();
      this.#renderer = null;
      this.hovered = null;
    };
  };

  /** Tells the renderer which parts of the world the floating UI covers. */
  setWorldInsets = (insets: Insets) => {
    this.#worldInsets = insets;
    this.#renderer?.setInsets(insets);
  };

  #hover = (agentId: number | null, x: number, y: number) => {
    if (agentId === null) {
      this.#hoverRequest = null;
      this.hovered = null;
      return;
    }
    const previous = this.#hoverRequest;
    const now = performance.now();
    const stale = previous?.agentId !== agentId || now - previous.requestedAt >= HOVER_REFRESH_MS;
    this.#hoverRequest = { agentId, x, y, requestedAt: stale ? now : previous.requestedAt };
    if (stale) this.#send({ type: 'REQUEST_AGENT_INFO', agentId });
    if (this.hovered) this.hovered = { ...this.hovered, x, y };
  };

  startLayoutEdit = () => {
    this.layoutEdit = { selected: null };
    this.#showLayoutEdit();
  };

  stopLayoutEdit = () => {
    this.layoutEdit = null;
    this.#showLayoutEdit();
  };

  dismissMilestone = () => (this.milestone = null);

  #showLayoutEdit() {
    const selected = this.layoutEdit?.selected;
    const tile = this.#world?.shelves.find((shelf) => shelf.productId === selected)?.tile ?? null;
    this.#renderer?.setLayoutEdit(this.layoutEdit ? { selectedTile: tile } : null);
  }

  /** Click a shelf to pick it, then a floor tile to move it there; the sim validates the move. */
  #clickTile = (tile: number) => {
    if (!this.layoutEdit) return;
    const shelf = this.#world?.shelves.find((item) => item.tile === tile);
    if (shelf) {
      this.layoutEdit = { selected: shelf.productId };
    } else if (this.layoutEdit.selected) {
      this.sendCommand({ type: 'PLACE_FURNITURE', productId: this.layoutEdit.selected, tile });
      this.layoutEdit = { selected: null };
    }
    this.#showLayoutEdit();
  };

  /** Dev builds only (the worker ignores it otherwise): keep a fixed crowd for measurements. */
  devKeepAgents = (count: number) => this.#send({ type: 'DEV_KEEP_AGENTS', count });

  /** Dev builds only (the worker ignores it otherwise): hire this many staff for measurements. */
  devHireStaff = (count: number) => this.#send({ type: 'DEV_HIRE_STAFF', count });

  dismiss = (id: number) => {
    this.notices = this.notices.filter((item) => item.id !== id);
  };

  refreshSlots = async () => {
    try {
      this.slots = await listSaves();
    } catch {
      this.slots = SAVE_SLOTS.map((slot) => ({ slot }));
    }
  };

  startNewGame = (ownerName: string, shopName: string, ownerGender: Gender) => {
    const [seed = 0] = crypto.getRandomValues(new Uint32Array(1));
    this.report = null;
    this.#starting = true;
    this.#send({ type: 'INIT', game: { kind: 'new', seed, ownerName, shopName, ownerGender } });
  };

  loadGame = async (slot: SaveSlot) => {
    try {
      const file = await readSave(slot);
      if (file === null) return;
      this.report = null;
      this.#starting = true;
      this.#send({ type: 'INIT', game: { kind: 'load', file } });
    } catch {
      this.#notify({ type: 'LOAD_FAILED' });
    }
  };

  saveGame = (slot: SaveSlot) => this.#send({ type: 'REQUEST_SAVE', slot });

  sendCommand = (command: Command) => this.#send({ type: 'COMMAND', command });

  setSpeed = (speed: Speed) => {
    if (speed > 0) this.playSpeed = speed as PlaySpeed;
    // Shown at once; the worker confirms it with the next snapshot.
    this.speed = speed;
    this.#send({ type: 'SET_SPEED', speed });
  };

  /**
   * The shop is closed (preparing for day 1, or the night between days) and the player has
   * not opened it yet. Orders placed now are on the shelves at opening (PLAN section 6).
   * The phase comes from the sim; the speed is updated here at once when the player opens.
   */
  get closed(): boolean {
    return this.snapshot !== null && this.snapshot.phase !== 'open' && this.speed === 0;
  }

  /** Closes the daily report (if any) and opens the shop at the chosen speed (PLAN section 6). */
  openShop = () => {
    this.report = null;
    this.setSpeed(this.playSpeed);
  };

  quitToMenu = () => {
    this.layoutEdit = null;
    this.milestone = null;
    // The menu lists and loads saves: the autosave must be written first.
    this.#flushAutosave();
    this.#send({ type: 'SET_SPEED', speed: 0 });
    this.screen = 'menu';
    this.report = null;
    this.snapshot = null;
    void this.refreshSlots();
  };
}

export const game = new GameStore();
