import {
  applyCommands,
  createGame,
  createUiSnapshot,
  step,
  validateNewGame,
  type GameState,
  type SimEvent,
} from '../sim';
import type { MainToWorkerMessage, PerfStats, Speed, WorkerToMainMessage } from './protocol';
import { decodeSave, encodeSave } from './saveFile';

// PLAN section 4: 1x = 10 ticks per real second; UI messages at most 4 Hz; PERF at 1 Hz.
const TICK_MS_AT_1X = 100;
const UI_INTERVAL_MS = 250;
const PERF_INTERVAL_MS = 1000;
// Backlog cap in 1x game time: at most 40 ticks are caught up at once (e.g. after the tab froze).
const MAX_BACKLOG_MS = 4000;

export interface SimLoopOptions {
  post: (message: WorkerToMainMessage) => void;
  /** Real clock in milliseconds; only the worker reads real time (PLAN section 2). */
  now: () => number;
  /** Wall-clock time for the save file's savedAt. */
  wallClock: () => number;
  measurePerf: boolean;
}

function percentile(sorted: readonly number[], share: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0;
}

function toPerfStats(tickDurations: number[], elapsedMs: number): PerfStats {
  const sorted = [...tickDurations].sort((a, b) => a - b);
  return {
    tickP50Ms: percentile(sorted, 0.5),
    tickP95Ms: percentile(sorted, 0.95),
    ticksPerSecond: (tickDurations.length * 1000) / elapsedMs,
    agents: 0,
  };
}

export function createSimLoop({ post, now, wallClock, measurePerf }: SimLoopOptions) {
  let state: GameState | null = null;
  let speed: Speed = 0;
  let accumulatorMs = 0;
  let lastFrameAt = now();
  let lastUiAt = Number.NEGATIVE_INFINITY;
  let lastPerfAt = now();
  let uiDirty = false;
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

  function start(game: GameState): void {
    state = game;
    speed = 0;
    accumulatorMs = 0;
    pendingEvents = [];
    uiDirty = true;
    lastUiAt = Number.NEGATIVE_INFINITY;
    flushUi(now());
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

  function runTicks(game: GameState, elapsedMs: number): void {
    accumulatorMs = Math.min(accumulatorMs + elapsedMs * speed, MAX_BACKLOG_MS);
    while (speed > 0 && game.status === 'running' && accumulatorMs >= TICK_MS_AT_1X) {
      accumulatorMs -= TICK_MS_AT_1X;
      const startedAt = measurePerf ? now() : 0;
      const events = step(game, []);
      if (measurePerf) tickDurations.push(now() - startedAt);
      uiDirty = true;
      for (const event of events) {
        if (event.type !== 'DAY_ENDED') {
          pendingEvents.push(event);
          continue;
        }
        // PLAN section 6: the shop closes and waits until the player closes the report.
        post({ type: 'DAY_REPORT', report: event.report });
        speed = 0;
        accumulatorMs = 0;
        // Skip the 4 Hz throttle once, so the report never shows next to the old day.
        lastUiAt = Number.NEGATIVE_INFINITY;
      }
    }
  }

  function reportPerf(at: number): void {
    if (!measurePerf || at - lastPerfAt < PERF_INTERVAL_MS) return;
    post({ type: 'PERF', stats: toPerfStats(tickDurations, at - lastPerfAt) });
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
        if (!state) return;
        pendingEvents.push(...applyCommands(state, [message.command]));
        uiDirty = true;
        return;
      case 'SET_SPEED':
        speed = message.speed;
        uiDirty = true;
        return;
      case 'REQUEST_SAVE':
        if (!state) return;
        post({ type: 'SAVE_DATA', slot: message.slot, ...encodeSave(state, wallClock()) });
        return;
    }
  }

  function runFrame(): void {
    const at = now();
    if (state && speed > 0) runTicks(state, at - lastFrameAt);
    lastFrameAt = at;
    flushUi(at);
    reportPerf(at);
  }

  return { handle, runFrame };
}
