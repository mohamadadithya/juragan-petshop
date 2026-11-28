import type { Command, DayReport, NameRuleViolation, SimEvent, UiSnapshot } from '../sim';
import { listSaves, readSave, writeSave, type SlotListing } from '../persistence/saves';
import {
  SAVE_SLOTS,
  type PerfStats,
  type SaveSlot,
  type Speed,
  type WorkerToMainMessage,
} from '../worker/protocol';
import { createSimWorker, type SimWorker } from './worker';

export type PlaySpeed = Exclude<Speed, 0>;

export type Notice =
  | Extract<SimEvent, { type: 'STOCK_OUT' | 'COMMAND_REJECTED' | 'BANKRUPT' }>
  | { type: 'CUSTOMERS_LEFT_ANGRY'; count: number }
  | { type: 'GAME_SAVED'; slot: SaveSlot }
  | { type: 'SAVE_FAILED' }
  | { type: 'LOAD_FAILED' }
  | { type: 'SIMULATION_FAILED' };

const NOTICE_MS = 4000;
const MAX_NOTICES = 4;

/** Worker messages and applied UI snapshots, read by the dev overlay (PLAN section 8). */
export const counters = { workerMessages: 0, uiUpdates: 0 };

function noticesFrom(events: readonly SimEvent[]): Notice[] {
  const notices: Notice[] = [];
  let leftAngry = 0;
  for (const event of events) {
    if (event.type === 'CUSTOMER_LEFT_ANGRY') leftAngry += 1;
    if (
      event.type === 'STOCK_OUT' ||
      event.type === 'COMMAND_REJECTED' ||
      event.type === 'BANKRUPT'
    ) {
      notices.push(event);
    }
  }
  if (leftAngry > 0) notices.push({ type: 'CUSTOMERS_LEFT_ANGRY', count: leftAngry });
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

  #worker: SimWorker | null = null;
  /** True between INIT and its first snapshot; only then may a snapshot open the game screen. */
  #starting = false;
  #nextNoticeId = 1;

  #send: SimWorker['send'] = (message) => {
    if (!this.#worker) {
      this.#worker = createSimWorker();
      this.#worker.onMessage(this.#receive);
      this.#worker.onError(this.#workerFailed);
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
        this.speed = message.speed;
        this.violations = [];
        this.screen = 'game';
        this.#starting = false;
        return;
      case 'EVENTS':
        for (const notice of noticesFrom(message.events)) this.#notify(notice);
        return;
      case 'DAY_REPORT':
        this.report = message.report;
        this.#send({ type: 'REQUEST_SAVE', slot: 'autosave' });
        return;
      case 'SAVE_DATA':
        writeSave(message.slot, message.file, message.listing)
          .then(() => {
            if (message.slot !== 'autosave')
              this.#notify({ type: 'GAME_SAVED', slot: message.slot });
          })
          .catch(() => this.#notify({ type: 'SAVE_FAILED' }));
        return;
      case 'PERF':
        this.perf = message.stats;
        return;
    }
  };

  #workerFailed = () => {
    this.#notify({ type: this.#starting ? 'LOAD_FAILED' : 'SIMULATION_FAILED' });
    this.#starting = false;
  };

  #notify(notice: Notice) {
    const id = this.#nextNoticeId++;
    this.notices = [...this.notices, { id, notice }].slice(-MAX_NOTICES);
    setTimeout(() => this.dismiss(id), NOTICE_MS);
  }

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

  startNewGame = (ownerName: string, shopName: string) => {
    const [seed = 0] = crypto.getRandomValues(new Uint32Array(1));
    this.report = null;
    this.#starting = true;
    this.#send({ type: 'INIT', game: { kind: 'new', seed, ownerName, shopName } });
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
    this.#send({ type: 'SET_SPEED', speed });
  };

  /** Closes the daily report and opens the shop for the next day (PLAN section 6). */
  openNextDay = () => {
    this.report = null;
    this.setSpeed(this.playSpeed);
  };

  quitToMenu = () => {
    this.#send({ type: 'SET_SPEED', speed: 0 });
    this.screen = 'menu';
    this.report = null;
    this.snapshot = null;
    void this.refreshSlots();
  };
}

export const game = new GameStore();
