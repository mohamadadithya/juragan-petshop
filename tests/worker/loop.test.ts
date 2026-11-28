import { describe, expect, it } from 'vitest';
import { createGame, hashState } from '@/sim';
import { createSimLoop } from '@/worker/loop';
import type { MainToWorkerMessage, WorkerToMainMessage } from '@/worker/protocol';
import { decodeSave, encodeSave } from '@/worker/saveFile';

const FRAME_MS = 16;
const NEW_GAME: MainToWorkerMessage = {
  type: 'INIT',
  game: { kind: 'new', seed: 1, ownerName: 'Budi', shopName: 'Toko Budi' },
};

function setup({ measurePerf = false } = {}) {
  let time = 0;
  let frame = 0;
  const sent: WorkerToMainMessage[] = [];
  /** Frame number in which each message of `sent` was posted. */
  const sentInFrame: number[] = [];
  const loop = createSimLoop({
    post: (message) => {
      sent.push(message);
      sentInFrame.push(frame);
    },
    now: () => time,
    wallClock: () => 1_700_000_000_000,
    measurePerf,
  });
  return {
    sent,
    sentInFrame,
    send: (message: MainToWorkerMessage) => loop.handle(message),
    advance(ms: number) {
      for (let elapsed = 0; elapsed < ms; elapsed += FRAME_MS) {
        time += FRAME_MS;
        frame += 1;
        loop.runFrame();
      }
    },
    ofType<T extends WorkerToMainMessage['type']>(type: T) {
      return sent.filter(
        (message): message is Extract<WorkerToMainMessage, { type: T }> => message.type === type,
      );
    },
  };
}

function lastSnapshot(world: ReturnType<typeof setup>) {
  const snapshot = world.ofType('UI_SNAPSHOT').at(-1);
  if (!snapshot) throw new Error('no UI_SNAPSHOT sent');
  return snapshot;
}

/** Exact tick of the worker's state; UI snapshots may lag up to 250 ms behind. */
function currentTick(world: ReturnType<typeof setup>): number {
  world.send({ type: 'REQUEST_SAVE', slot: 'slot-1' });
  const save = world.ofType('SAVE_DATA').at(-1);
  if (!save) throw new Error('no SAVE_DATA sent');
  return decodeSave(save.file).tick;
}

describe('sim loop', () => {
  it('starts a new game paused and sends a snapshot right away', () => {
    const world = setup();
    world.send(NEW_GAME);
    expect(lastSnapshot(world)).toMatchObject({
      speed: 0,
      snapshot: { tick: 0, shopName: 'Toko Budi' },
    });
    world.advance(1000);
    expect(lastSnapshot(world).snapshot.tick).toBe(0);
  });

  it('rejects invalid names without starting a game', () => {
    const world = setup();
    world.send({ type: 'INIT', game: { kind: 'new', seed: 1, ownerName: 'B', shopName: 'Toko' } });
    expect(world.sent).toEqual([
      { type: 'INIT_REJECTED', violations: [{ field: 'ownerName', min: 2, max: 24 }] },
    ]);
  });

  it.each([
    [1, 10],
    [2, 20],
    [4, 40],
  ] as const)('runs %ix speed at %i ticks per real second', (speed, ticks) => {
    const world = setup();
    world.send(NEW_GAME);
    world.send({ type: 'SET_SPEED', speed });
    world.advance(1008);
    expect(currentTick(world)).toBe(ticks);
  });

  it('pauses at closing and sends the day report once', () => {
    const world = setup();
    world.send(NEW_GAME);
    world.send({ type: 'SET_SPEED', speed: 4 });
    world.advance(25_000);
    expect(world.ofType('DAY_REPORT')).toHaveLength(1);
    expect(world.ofType('DAY_REPORT')[0]?.report.day).toBe(1);
    expect(lastSnapshot(world)).toMatchObject({ speed: 0, snapshot: { tick: 720 } });
  });

  it('sends the next-day snapshot together with the day report', () => {
    const world = setup();
    world.send(NEW_GAME);
    world.send({ type: 'SET_SPEED', speed: 4 });
    world.advance(25_000);
    const reportIndex = world.sent.findIndex((message) => message.type === 'DAY_REPORT');
    const nextIndex = world.sent.findIndex(
      (message, index) => index > reportIndex && message.type === 'UI_SNAPSHOT',
    );
    expect(world.sent[nextIndex]).toMatchObject({ speed: 0, snapshot: { day: 2, tick: 720 } });
    expect(world.sentInFrame[nextIndex]).toBe(world.sentInFrame[reportIndex]);
  });

  it('applies commands immediately, even while paused', () => {
    const world = setup();
    world.send(NEW_GAME);
    world.send({ type: 'COMMAND', command: { type: 'BUY_STOCK', productId: 'pet-toy', packs: 1 } });
    world.send({ type: 'COMMAND', command: { type: 'SET_PRICE', productId: 'pet-toy', price: 0 } });
    world.advance(300);
    const toy = lastSnapshot(world).snapshot.products.find(
      (product) => product.productId === 'pet-toy',
    );
    expect(toy?.pending).toBe(10);
    expect(world.ofType('EVENTS').flatMap((message) => message.events)).toEqual([
      {
        type: 'COMMAND_REJECTED',
        command: { type: 'SET_PRICE', productId: 'pet-toy', price: 0 },
        reason: 'INVALID_PRICE',
      },
    ]);
  });

  it('sends at most 4 UI snapshots per second, and none while nothing changes', () => {
    const world = setup();
    world.send(NEW_GAME);
    world.send({ type: 'SET_SPEED', speed: 4 });
    world.advance(10_000);
    expect(world.ofType('UI_SNAPSHOT').length).toBeLessThanOrEqual(41);

    world.send({ type: 'SET_SPEED', speed: 0 });
    world.advance(500);
    const count = world.ofType('UI_SNAPSHOT').length;
    world.advance(5_000);
    expect(world.ofType('UI_SNAPSHOT')).toHaveLength(count);
  });

  it('answers REQUEST_SAVE with an encoded save file of the current state', () => {
    const world = setup();
    world.send(NEW_GAME);
    world.send({ type: 'SET_SPEED', speed: 4 });
    world.advance(2_000);
    world.send({ type: 'REQUEST_SAVE', slot: 'slot-1' });
    const [save] = world.ofType('SAVE_DATA');
    expect(save?.slot).toBe('slot-1');
    const file = decodeSave(save?.file ?? '');
    expect(file).toMatchObject({ savedAt: 1_700_000_000_000, tick: 80, summary: { day: 1 } });
    expect(save?.listing).toEqual({ savedAt: file.savedAt, ...file.summary });
    expect(file.state.tick).toBe(80);
  });

  it('continues a loaded game from its saved state', () => {
    const state = createGame({ seed: 9, ownerName: 'Sari', shopName: 'Toko Sari' });
    state.tick = 300;
    const hash = hashState(state);
    const world = setup();
    world.send({ type: 'INIT', game: { kind: 'load', file: encodeSave(state, 0).file } });
    expect(lastSnapshot(world).snapshot).toMatchObject({ tick: 300, ownerName: 'Sari' });
    expect(hashState(state)).toBe(hash);
  });

  it('rejects a save it cannot decode without starting a game', () => {
    const world = setup();
    world.send({ type: 'INIT', game: { kind: 'load', file: '{"broken":true}' } });
    expect(world.sent).toEqual([{ type: 'LOAD_REJECTED' }]);
  });

  it('reports tick timings once per second only when measuring', () => {
    const measured = setup({ measurePerf: true });
    measured.send(NEW_GAME);
    measured.send({ type: 'SET_SPEED', speed: 1 });
    measured.advance(3_000);
    expect(measured.ofType('PERF').length).toBeGreaterThanOrEqual(2);
    expect(measured.ofType('PERF')[0]?.stats.ticksPerSecond).toBeGreaterThan(0);

    const unmeasured = setup();
    unmeasured.send(NEW_GAME);
    unmeasured.advance(3_000);
    expect(unmeasured.ofType('PERF')).toHaveLength(0);
  });
});
