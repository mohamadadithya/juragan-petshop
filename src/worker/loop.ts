import {
  applyCommands,
  createGame,
  createUiSnapshot,
  customerName,
  drawCandidates,
  drawProfile,
  employeesOf,
  renderAgents,
  spawnCustomer,
  step,
  tileKinds,
  validateNewGame,
  type Command,
  type GameState,
  type SimEvent,
} from '../sim';
import {
  encodeRenderFrame,
  type AgentInfo,
  type MainToWorkerMessage,
  type PerfStats,
  type Speed,
  type WorkerToMainMessage,
} from './protocol';
import { decodeSave, encodeSave } from './saveFile';

// PLAN section 4: 1x = 4 ticks per real second; UI messages at most 4 Hz,
// render frames at most 20 Hz, PERF at 1 Hz.
export const TICK_MS_AT_1X = 250;
const UI_INTERVAL_MS = 250;
const RENDER_INTERVAL_MS = 50;
const PERF_INTERVAL_MS = 1000;
// Backlog cap in 1x game time: at most 40 ticks are caught up at once (e.g. after the tab froze).
const MAX_BACKLOG_MS = 40 * TICK_MS_AT_1X;

export interface SimLoopOptions {
  post: (message: WorkerToMainMessage, transfer?: Transferable[]) => void;
  /** Real clock in milliseconds; only the worker reads real time (PLAN section 2). */
  now: () => number;
  /** Wall-clock time for the save file's savedAt. */
  wallClock: () => number;
  /** Dev builds: PERF messages, DEV_KEEP_AGENTS and DEV_HIRE_STAFF. */
  devTools: boolean;
}

function percentile(sorted: readonly number[], share: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0;
}

function toPerfStats(tickDurations: number[], elapsedMs: number, agents: number): PerfStats {
  const sorted = [...tickDurations].sort((a, b) => a - b);
  return {
    tickP50Ms: percentile(sorted, 0.5),
    tickP95Ms: percentile(sorted, 0.95),
    ticksPerSecond: (tickDurations.length * 1000) / elapsedMs,
    agents,
  };
}

function agentInfo(state: GameState, agentId: number): AgentInfo | null {
  const agent = renderAgents(state).find((item) => item.id === agentId);
  if (!agent) return null;
  if (agent.kind === 'owner') {
    return { name: createUiSnapshot(state).ownerName, kind: 'owner', state: agent.state, items: 0 };
  }
  if (agent.kind === 'customer') {
    const customer = state.customers.find((item) => item.id === agentId);
    return {
      name: customerName(state.seed, agentId),
      kind: 'customer',
      state: agent.state,
      items: customer?.basket.length ?? 0,
    };
  }
  const employee = state.people.find(
    (person) => person.role !== 'owner' && person.agentId === agentId,
  );
  const staff = createUiSnapshot(state).staff.find((item) => item.id === employee?.id);
  if (!staff) return null;
  return { name: staff.name, kind: staff.role, state: staff.state, task: staff.task };
}

export function createSimLoop({ post, now, wallClock, devTools }: SimLoopOptions) {
  let state: GameState | null = null;
  let speed: Speed = 0;
  let visible = true;
  let keepAgents = 0;
  let accumulatorMs = 0;
  let lastFrameAt = now();
  let lastUiAt = Number.NEGATIVE_INFINITY;
  let lastRenderAt = Number.NEGATIVE_INFINITY;
  let lastPerfAt = now();
  let uiDirty = false;
  let renderDirty = false;
  let pendingEvents: SimEvent[] = [];
  let tickDurations: number[] = [];

  function flushUi(at: number): void {
    if (!state || at - lastUiAt < UI_INTERVAL_MS) return;
    if (!uiDirty && pendingEvents.length === 0) return;
    if (pendingEvents.length > 0) {
      post({ type: 'EVENTS', events: pendingEvents });
      pendingEvents = [];
    }
    if (uiDirty) {
      post({ type: 'UI_SNAPSHOT', snapshot: createUiSnapshot(state), speed });
      uiDirty = false;
    }
    lastUiAt = at;
  }

  function flushRender(at: number): void {
    if (!state || !visible || !renderDirty || at - lastRenderAt < RENDER_INTERVAL_MS) return;
    const { buffer } = encodeRenderFrame(state.tick, renderAgents(state));
    post({ type: 'RENDER_FRAME', buffer }, [buffer]);
    renderDirty = false;
    lastRenderAt = at;
  }

  /** Layout version the renderer last got; renovations and shelf moves raise it. */
  let postedLayoutVersion = -1;

  function postWorld(game: GameState): void {
    const { width, height, shelves, version } = game.layout;
    post({
      type: 'WORLD_LAYOUT',
      world: {
        width,
        height,
        tiles: tileKinds(game.layout),
        shelves: shelves.map(({ productId, tile }) => ({ productId, tile })),
      },
    });
    postedLayoutVersion = version;
  }

  function apply(game: GameState, command: Command): void {
    pendingEvents.push(...applyCommands(game, [command]));
    if (game.layout.version !== postedLayoutVersion) postWorld(game);
    uiDirty = true;
    renderDirty = true;
  }

  /** A mode switch changes the simulation, so it goes through a command (PLAN section 7). */
  function applyVisibility(game: GameState): void {
    // A finished game no longer simulates customers, and would reject the command.
    if (game.status !== 'running') return;
    apply(game, { type: 'SET_CUSTOMER_MODE', mode: visible ? 'agents' : 'aggregate' });
  }

  function start(game: GameState): void {
    state = game;
    speed = 0;
    accumulatorMs = 0;
    pendingEvents = [];
    postWorld(game);
    applyVisibility(game);
    uiDirty = true;
    renderDirty = true;
    lastUiAt = Number.NEGATIVE_INFINITY;
    lastRenderAt = Number.NEGATIVE_INFINITY;
    flushUi(now());
    flushRender(now());
  }

  function loadGame(file: string): void {
    let loaded: GameState;
    try {
      loaded = decodeSave(file).state;
    } catch {
      post({ type: 'LOAD_REJECTED' });
      return;
    }
    start(loaded);
  }

  /** Hires through the normal command, drawing extra hiring lists when one runs out. */
  function hireStaffForDev(game: GameState, count: number): void {
    while (game.status === 'running' && employeesOf(game).length < count) {
      if (game.candidates.length === 0) drawCandidates(game);
      const [candidate] = game.candidates;
      if (!candidate) return;
      apply(game, { type: 'HIRE_STAFF', candidateId: candidate.id });
      // A rejected hire (e.g. the staff limit) leaves the candidate first in line: stop there.
      if (game.candidates[0] === candidate) return;
    }
  }

  function keepCustomers(game: GameState): void {
    while (game.customers.length < keepAgents) {
      spawnCustomer(game, drawProfile(game));
    }
  }

  function runTicks(game: GameState, elapsedMs: number): void {
    accumulatorMs = Math.min(accumulatorMs + elapsedMs * speed, MAX_BACKLOG_MS);
    while (speed > 0 && game.status === 'running' && accumulatorMs >= TICK_MS_AT_1X) {
      accumulatorMs -= TICK_MS_AT_1X;
      keepCustomers(game);
      const startedAt = devTools ? now() : 0;
      const events = step(game, []);
      if (devTools) tickDurations.push(now() - startedAt);
      uiDirty = true;
      renderDirty = true;
      for (const event of events) {
        if (event.type !== 'DAY_ENDED') {
          pendingEvents.push(event);
          continue;
        }
        // PLAN section 6: the shop closes and waits until the player closes the report.
        post({ type: 'DAY_REPORT', report: event.report });
        speed = 0;
        accumulatorMs = 0;
      }
    }
  }

  function reportPerf(at: number): void {
    if (!devTools || at - lastPerfAt < PERF_INTERVAL_MS) return;
    // Everyone who walks: customers and staff (the owner stays at the register).
    const agents = state ? state.customers.length + employeesOf(state).length : 0;
    post({ type: 'PERF', stats: toPerfStats(tickDurations, at - lastPerfAt, agents) });
    tickDurations = [];
    lastPerfAt = at;
  }

  function handle(message: MainToWorkerMessage): void {
    switch (message.type) {
      case 'INIT': {
        const { game } = message;
        if (game.kind === 'load') {
          loadGame(game.file);
          return;
        }
        const violations = validateNewGame(game);
        if (violations.length > 0) {
          post({ type: 'INIT_REJECTED', violations });
          return;
        }
        start(createGame(game));
        return;
      }
      case 'COMMAND':
        if (state) apply(state, message.command);
        return;
      case 'SET_SPEED':
        speed = message.speed;
        uiDirty = true;
        return;
      case 'REQUEST_SAVE':
        if (!state) return;
        post({ type: 'SAVE_DATA', slot: message.slot, ...encodeSave(state, wallClock()) });
        return;
      case 'VISIBILITY':
        visible = message.visible;
        if (state) applyVisibility(state);
        return;
      case 'REQUEST_AGENT_INFO':
        if (!state) return;
        post({
          type: 'AGENT_INFO',
          agentId: message.agentId,
          info: agentInfo(state, message.agentId),
        });
        return;
      case 'DEV_KEEP_AGENTS':
        if (devTools) keepAgents = message.count;
        return;
      case 'DEV_HIRE_STAFF':
        if (devTools && state) hireStaffForDev(state, message.count);
        return;
    }
  }

  function runFrame(): void {
    const at = now();
    if (state && speed > 0) runTicks(state, at - lastFrameAt);
    lastFrameAt = at;
    flushUi(at);
    flushRender(at);
    reportPerf(at);
  }

  return { handle, runFrame };
}
