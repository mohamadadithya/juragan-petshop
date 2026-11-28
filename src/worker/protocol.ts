// Shared message types for main thread <-> simulation worker (PLAN section 4).
import type {
  Command,
  DayReport,
  GameState,
  Gender,
  NameRuleViolation,
  RenderAgent,
  ProductId,
  SimEvent,
  StaffRole,
  StaffState,
  StaffTask,
  TileKind,
  UiSnapshot,
} from '../sim';

export const SPEEDS = [0, 1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];

export const SAVE_SLOTS = ['autosave', 'slot-1', 'slot-2', 'slot-3'] as const;
export type SaveSlot = (typeof SAVE_SLOTS)[number];

// PLAN section 4: SaveFile as JSON in IndexedDB. Bump SCHEMA_VERSION and add a migration
// in src/worker/saveFile.ts whenever GameState changes shape.
export const SCHEMA_VERSION = 7;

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

export type NewGame = {
  kind: 'new';
  seed: number;
  ownerName: string;
  shopName: string;
  ownerGender: Gender;
};
/** `file` is the stored SaveFile JSON; the worker decodes and migrates it. */
export type LoadedGame = { kind: 'load'; file: string };

export type MainToWorkerMessage =
  | { type: 'INIT'; game: NewGame | LoadedGame }
  | { type: 'COMMAND'; command: Command }
  | { type: 'SET_SPEED'; speed: Speed }
  | { type: 'REQUEST_SAVE'; slot: SaveSlot }
  /** Hidden tab: aggregate model and no render frames (PLAN section 7). */
  | { type: 'VISIBILITY'; visible: boolean }
  | { type: 'REQUEST_AGENT_INFO'; agentId: number }
  /** Dev builds only: keep this many customers in the shop, for performance measurements. */
  | { type: 'DEV_KEEP_AGENTS'; count: number }
  /** Dev builds only: hire until this many employees work in the shop. */
  | { type: 'DEV_HIRE_STAFF'; count: number };

/** The tile map as the renderer needs it: tile names instead of sim codes. */
export interface WorldView {
  width: number;
  height: number;
  tiles: TileKind[];
  shelves: { productId: ProductId; tile: number }[];
}

export type AgentInfo =
  | {
      name: string;
      kind: 'owner' | 'customer';
      state: RenderAgent['state'];
      items: number;
    }
  | { name: string; kind: StaffRole; state: StaffState; task: StaffTask | null };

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
  | { type: 'PERF'; stats: PerfStats }
  | { type: 'WORLD_LAYOUT'; world: WorldView }
  /** Float32Array buffer from encodeRenderFrame, sent as a transferable at most 20 Hz. */
  | { type: 'RENDER_FRAME'; buffer: ArrayBuffer }
  | { type: 'AGENT_INFO'; agentId: number; info: AgentInfo | null };

// RENDER_FRAME layout (PLAN section 4): [tick, then per agent: id, x, y, kind, state, facing].
// The state slot also carries the emote: stateCode + emoteCode * EMOTE_STRIDE, and the kind slot
// the gender: kindCode + genderCode * KIND_STRIDE.
const AGENT_KINDS = [
  'customer',
  'owner',
  'cashier',
  'stocker',
  'groomer',
  'cat',
  'dog',
] as const satisfies readonly RenderAgent['kind'][];
const AGENT_STATES = [
  'IDLE',
  'WORKING',
  'ENTERING',
  'BROWSING',
  'QUEUING',
  'PAYING',
  'LEAVING',
  'LEAVING_EMPTY_HANDED',
  'LEAVING_ANGRY',
  'MOVING',
  'BREAK',
] as const satisfies readonly RenderAgent['state'][];
const FACINGS = ['down', 'right', 'left', 'up'] as const satisfies readonly RenderAgent['facing'][];
const EMOTES = [
  'none',
  'happy',
  'confused',
  'angry',
] as const satisfies readonly RenderAgent['emote'][];
const EMOTE_STRIDE = 16;
// Like the other code lists here, written out so the main thread does not bundle the sim's
// name data; `satisfies` keeps it in line with the Gender type.
const GENDER_CODES = ['male', 'female'] as const satisfies readonly RenderAgent['gender'][];
const KIND_STRIDE = 8;
const HEADER_FLOATS = 1;
const FLOATS_PER_AGENT = 6;
export const RENDER_BYTES_PER_AGENT = FLOATS_PER_AGENT * Float32Array.BYTES_PER_ELEMENT;

function codeOf<T>(codes: readonly T[], value: T): number {
  const code = codes.indexOf(value);
  if (code < 0) throw new Error(`No render code for ${String(value)}`);
  return code;
}

function valueOf<T>(codes: readonly T[], code: number): T {
  const value = codes[code];
  if (value === undefined) throw new Error(`Unknown render code ${code}`);
  return value;
}

export function encodeRenderFrame(
  tick: number,
  agents: readonly RenderAgent[],
): Float32Array<ArrayBuffer> {
  const frame = new Float32Array(HEADER_FLOATS + agents.length * FLOATS_PER_AGENT);
  frame[0] = tick;
  agents.forEach((agent, index) => {
    const offset = HEADER_FLOATS + index * FLOATS_PER_AGENT;
    frame[offset] = agent.id;
    frame[offset + 1] = agent.x;
    frame[offset + 2] = agent.y;
    frame[offset + 3] =
      codeOf(AGENT_KINDS, agent.kind) + codeOf(GENDER_CODES, agent.gender) * KIND_STRIDE;
    frame[offset + 4] =
      codeOf(AGENT_STATES, agent.state) + codeOf(EMOTES, agent.emote) * EMOTE_STRIDE;
    frame[offset + 5] = codeOf(FACINGS, agent.facing);
  });
  return frame;
}

export function decodeRenderFrame(buffer: ArrayBuffer): { tick: number; agents: RenderAgent[] } {
  const frame = new Float32Array(buffer);
  const agents: RenderAgent[] = [];
  for (let offset = HEADER_FLOATS; offset < frame.length; offset += FLOATS_PER_AGENT) {
    const stateAndEmote = frame[offset + 4] ?? 0;
    const kindAndGender = frame[offset + 3] ?? 0;
    agents.push({
      id: frame[offset] ?? 0,
      x: frame[offset + 1] ?? 0,
      y: frame[offset + 2] ?? 0,
      kind: valueOf(AGENT_KINDS, kindAndGender % KIND_STRIDE),
      gender: valueOf(GENDER_CODES, Math.floor(kindAndGender / KIND_STRIDE)),
      state: valueOf(AGENT_STATES, stateAndEmote % EMOTE_STRIDE),
      emote: valueOf(EMOTES, Math.floor(stateAndEmote / EMOTE_STRIDE)),
      facing: valueOf(FACINGS, frame[offset + 5] ?? 0),
    });
  }
  return { tick: frame[0] ?? 0, agents };
}
