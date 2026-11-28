// Shared message types for main thread <-> simulation worker (PLAN section 4).
import type {
  Command,
  DayReport,
  GameState,
  NameRuleViolation,
  SimEvent,
  UiSnapshot,
} from '../sim';

export const SPEEDS = [0, 1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];

export const SAVE_SLOTS = ['autosave', 'slot-1', 'slot-2', 'slot-3'] as const;
export type SaveSlot = (typeof SAVE_SLOTS)[number];

// PLAN section 4: SaveFile as JSON in IndexedDB. Bump SCHEMA_VERSION and add a migration
// in src/worker/saveFile.ts whenever GameState changes shape.
export const SCHEMA_VERSION = 2;

export interface SaveSummary {
  shopName: string;
  ownerName: string;
  day: number;
  money: number;
}

/** What the menu lists for a slot, stored next to the file so listing never parses whole saves. */
export interface SaveListing extends SaveSummary {
  savedAt: number;
}

export interface SaveFile {
  schemaVersion: number;
  savedAt: number;
  seed: number;
  tick: number;
  summary: SaveSummary;
  state: GameState;
}

export type NewGame = { kind: 'new'; seed: number; ownerName: string; shopName: string };
/** `file` is the stored SaveFile JSON; the worker decodes and migrates it. */
export type LoadedGame = { kind: 'load'; file: string };

export type MainToWorkerMessage =
  | { type: 'INIT'; game: NewGame | LoadedGame }
  | { type: 'COMMAND'; command: Command }
  | { type: 'SET_SPEED'; speed: Speed }
  | { type: 'REQUEST_SAVE'; slot: SaveSlot };

export interface PerfStats {
  tickP50Ms: number;
  tickP95Ms: number;
  ticksPerSecond: number;
  agents: number;
}

export type WorkerToMainMessage =
  | { type: 'INIT_REJECTED'; violations: NameRuleViolation[] }
  | { type: 'LOAD_REJECTED' }
  | { type: 'UI_SNAPSHOT'; snapshot: UiSnapshot; speed: Speed }
  | { type: 'EVENTS'; events: SimEvent[] }
  | { type: 'DAY_REPORT'; report: DayReport }
  /** `file` is a SaveFile already encoded as JSON in the worker, keeping the main thread free. */
  | { type: 'SAVE_DATA'; slot: SaveSlot; file: string; listing: SaveListing }
  | { type: 'PERF'; stats: PerfStats };
