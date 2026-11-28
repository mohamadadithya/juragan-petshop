import { describe, expect, it } from 'vitest';
import { createGame, hashState } from '@/sim';
import { TICKS_PER_DAY } from '@/sim/core/time';
import { createSimLoop, TICK_MS_AT_1X } from '@/worker/loop';
import { decodeSave, encodeSave } from '@/worker/saveFile';
import {
  decodeRenderFrame,
  type MainToWorkerMessage,
  type WorkerToMainMessage,
} from '@/worker/protocol';

const FRAME_MS = 16;
/** Real time for one whole open day at 4x, plus a margin. */
const DAY_AT_4X_MS = (TICKS_PER_DAY * TICK_MS_AT_1X) / 4 + 2_000;
const NEW_GAME: MainToWorkerMessage = {
  type: 'INIT',
  game: { kind: 'new', seed: 1, ownerName: 'Budi', shopName: 'Toko Budi', ownerGender: 'male' },
};

function setup({ devTools = false } = {}) {
  let time = 0;
  let frame = 0;
  const sent: WorkerToMainMessage[] = [];
  const transferred: Transferable[] = [];
  /** Frame number in which each message of `sent` was posted. */
  const sentInFrame: number[] = [];
  const loop = createSimLoop({
    post: (message, transfer = []) => {
      sent.push(message);
      sentInFrame.push(frame);
      transferred.push(...transfer);
    },
    now: () => time,
    wallClock: () => 1_700_000_000_000,
    devTools,
  });
  return {
    sent,
    sentInFrame,
    transferred,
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
    world.send({
      type: 'INIT',
      game: { kind: 'new', seed: 1, ownerName: 'B', shopName: 'Toko', ownerGender: 'male' },
    });
    expect(world.sent).toEqual([
      { type: 'INIT_REJECTED', violations: [{ field: 'ownerName', min: 2, max: 24 }] },
    ]);
  });

  it.each([
    [1, 4],
    [2, 8],
    [4, 16],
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
    world.advance(DAY_AT_4X_MS);
    expect(world.ofType('DAY_REPORT')).toHaveLength(1);
    expect(world.ofType('DAY_REPORT')[0]?.report.day).toBe(1);
    expect(lastSnapshot(world)).toMatchObject({ speed: 0, snapshot: { tick: 720 } });
  });

  it('keeps at most 4 UI snapshots per second across closing time', () => {
    const world = setup();
    world.send(NEW_GAME);
    world.send({ type: 'SET_SPEED', speed: 4 });
    world.advance(DAY_AT_4X_MS);
    const snapshotFrames = world.sentInFrame.filter(
      (_, index) => world.sent[index]?.type === 'UI_SNAPSHOT',
    );
    const framesPerSecond = 1000 / FRAME_MS;
    for (const [index, frame] of snapshotFrames.entries()) {
      const inNextSecond = snapshotFrames
        .slice(index)
        .filter((other) => other < frame + framesPerSecond);
      expect(inNextSecond.length).toBeLessThanOrEqual(4);
    }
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
    const ticks = (2_000 * 4) / TICK_MS_AT_1X;
    expect(file).toMatchObject({ savedAt: 1_700_000_000_000, tick: ticks, summary: { day: 1 } });
    expect(save?.listing).toEqual({ savedAt: file.savedAt, ...file.summary });
    expect(file.state.tick).toBe(ticks);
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

  it('sends the world layout when a game starts', () => {
    const world = setup();
    world.send(NEW_GAME);
    const [layout] = world.ofType('WORLD_LAYOUT');
    expect(layout?.world).toMatchObject({ width: 24, height: 16 });
    expect(layout?.world.tiles).toHaveLength(24 * 16);
    expect(layout?.world.tiles.filter((tile) => tile === 'SHELF')).toHaveLength(5);
    expect(layout?.world.shelves).toHaveLength(5);
  });

  it('sends the world again after a renovation changes the map', () => {
    const state = createGame({ seed: 9, ownerName: 'Sari', shopName: 'Toko Sari' });
    state.cumulativeRevenue = 50_000_000;
    state.reputation = 70;
    state.money = 10_000_000;
    const world = setup();
    world.send({ type: 'INIT', game: { kind: 'load', file: encodeSave(state, 0).file } });
    world.send({ type: 'COMMAND', command: { type: 'BUY_UPGRADE' } });
    const layouts = world.ofType('WORLD_LAYOUT');
    expect(layouts).toHaveLength(2);
    expect(layouts[0]?.world.shelves).toHaveLength(5);
    expect(layouts[1]?.world.shelves).toHaveLength(9);
  });

  it('sends render frames at most 20 times per second, as transferable buffers', () => {
    const world = setup();
    world.send(NEW_GAME);
    world.send({ type: 'SET_SPEED', speed: 4 });
    world.advance(10_000);
    const frames = world.ofType('RENDER_FRAME');
    // At most one frame per tick (16 per second at 4x), and never more than 20 per second.
    expect(frames.length).toBeGreaterThan(100);
    expect(frames.length).toBeLessThanOrEqual(Math.min(201, (10_000 * 4) / TICK_MS_AT_1X + 1));
    const last = decodeRenderFrame(frames.at(-1)?.buffer ?? new ArrayBuffer(0));
    expect(last.agents[0]).toMatchObject({ id: 0, kind: 'owner' });
    expect(world.transferred).toContain(frames.at(-1)?.buffer);
  });

  it('switches to the aggregate model and stops frames while the tab is hidden', () => {
    const world = setup();
    world.send(NEW_GAME);
    world.send({ type: 'SET_SPEED', speed: 4 });
    world.send({ type: 'VISIBILITY', visible: false });
    world.advance(1_000);
    const framesWhileHidden = world.ofType('RENDER_FRAME').length;
    world.advance(3_000);
    expect(world.ofType('RENDER_FRAME')).toHaveLength(framesWhileHidden);
    world.send({ type: 'REQUEST_SAVE', slot: 'slot-1' });
    expect(decodeSave(world.ofType('SAVE_DATA')[0]?.file ?? '').state.customerMode).toBe(
      'aggregate',
    );

    world.send({ type: 'VISIBILITY', visible: true });
    world.advance(500);
    expect(world.ofType('RENDER_FRAME').length).toBeGreaterThan(framesWhileHidden);
  });

  it('answers AGENT_INFO with the name of the agent under the cursor', () => {
    const world = setup();
    world.send(NEW_GAME);
    world.send({ type: 'REQUEST_AGENT_INFO', agentId: 0 });
    world.send({ type: 'REQUEST_AGENT_INFO', agentId: 999 });
    expect(world.ofType('AGENT_INFO')).toEqual([
      {
        type: 'AGENT_INFO',
        agentId: 0,
        info: { name: 'Budi', kind: 'owner', state: 'IDLE', items: 0 },
      },
      { type: 'AGENT_INFO', agentId: 999, info: null },
    ]);
  });

  it('keeps a fixed number of customers in dev builds only', () => {
    const countAgents = (world: ReturnType<typeof setup>) =>
      decodeRenderFrame(world.ofType('RENDER_FRAME').at(-1)?.buffer ?? new ArrayBuffer(4)).agents
        .length - 1;
    const dev = setup({ devTools: true });
    dev.send(NEW_GAME);
    dev.send({ type: 'DEV_KEEP_AGENTS', count: 50 });
    dev.send({ type: 'SET_SPEED', speed: 1 });
    dev.advance(2_000);
    expect(countAgents(dev)).toBeGreaterThanOrEqual(50);

    const release = setup();
    release.send(NEW_GAME);
    release.send({ type: 'DEV_KEEP_AGENTS', count: 50 });
    release.send({ type: 'SET_SPEED', speed: 1 });
    release.advance(2_000);
    expect(countAgents(release)).toBeLessThan(50);
  });

  it('hires staff for measurements in dev builds only', () => {
    const dev = setup({ devTools: true });
    dev.send(NEW_GAME);
    dev.send({ type: 'DEV_HIRE_STAFF', count: 10 });
    dev.send({ type: 'REQUEST_SAVE', slot: 'slot-1' });
    const devState = decodeSave(dev.ofType('SAVE_DATA')[0]?.file ?? '').state;
    expect(devState.people.filter((person) => person.role !== 'owner')).toHaveLength(10);

    const release = setup();
    release.send(NEW_GAME);
    release.send({ type: 'DEV_HIRE_STAFF', count: 10 });
    release.send({ type: 'REQUEST_SAVE', slot: 'slot-1' });
    const releaseState = decodeSave(release.ofType('SAVE_DATA')[0]?.file ?? '').state;
    expect(releaseState.people).toHaveLength(1);
  });

  it('hires 10 staff for measurements: one cashier per free desk, the rest stockers', () => {
    const dev = setup({ devTools: true });
    dev.send(NEW_GAME);
    dev.send({ type: 'DEV_HIRE_STAFF', count: 10 });
    dev.send({ type: 'REQUEST_SAVE', slot: 'slot-1' });
    const { state } = decodeSave(dev.ofType('SAVE_DATA')[0]?.file ?? '');
    const roles = state.people.flatMap((person) => (person.role === 'owner' ? [] : [person.role]));
    expect(roles.filter((role) => role === 'cashier')).toHaveLength(1);
    expect(roles).toHaveLength(10);
  });

  it('stops hiring for measurements at the staff limit', () => {
    const dev = setup({ devTools: true });
    dev.send(NEW_GAME);
    dev.send({ type: 'DEV_HIRE_STAFF', count: 20 });
    dev.send({ type: 'REQUEST_SAVE', slot: 'slot-1' });
    const { state } = decodeSave(dev.ofType('SAVE_DATA')[0]?.file ?? '');
    expect(state.people.filter((person) => person.role !== 'owner')).toHaveLength(10);
  });

  it('describes hovered staff with their role and task', () => {
    const world = setup({ devTools: true });
    world.send(NEW_GAME);
    world.send({ type: 'DEV_HIRE_STAFF', count: 1 });
    world.send({ type: 'SET_SPEED', speed: 1 });
    world.advance(300);
    const frame = decodeRenderFrame(
      world.ofType('RENDER_FRAME').at(-1)?.buffer ?? new ArrayBuffer(4),
    );
    const staff = frame.agents.find((agent) => agent.kind === 'cashier');
    world.send({ type: 'REQUEST_AGENT_INFO', agentId: staff?.id ?? 0 });
    expect(world.ofType('AGENT_INFO').at(-1)?.info).toMatchObject({
      kind: 'cashier',
      state: expect.any(String),
      task: null,
    });
  });

  it('switches tabs on a bankrupt game without rejected-command notices', () => {
    const state = createGame({ seed: 3, ownerName: 'Sari', shopName: 'Toko Sari' });
    state.status = 'bankrupt';
    const world = setup();
    world.send({ type: 'INIT', game: { kind: 'load', file: encodeSave(state, 0).file } });
    expect(lastSnapshot(world).snapshot.status).toBe('bankrupt');
    world.send({ type: 'VISIBILITY', visible: false });
    world.send({ type: 'VISIBILITY', visible: true });
    world.advance(1_000);
    const events = world.ofType('EVENTS').flatMap((message) => message.events);
    expect(events.filter((event) => event.type === 'COMMAND_REJECTED')).toEqual([]);
  });

  it('rejects a save it cannot decode without starting a game', () => {
    const world = setup();
    world.send({ type: 'INIT', game: { kind: 'load', file: '{"broken":true}' } });
    expect(world.sent).toEqual([{ type: 'LOAD_REJECTED' }]);
  });

  it('reports tick timings once per second only when measuring', () => {
    const measured = setup({ devTools: true });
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
