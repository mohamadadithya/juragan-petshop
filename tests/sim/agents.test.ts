import { describe, expect, it } from 'vitest';
import { step, type GameState, type SimEvent } from '@/sim';
import { config } from '@/sim/config';
import { TICKS_PER_DAY } from '@/sim/core/time';
import { customerName } from '@/sim/content/names';
import { closeShop, renderAgents, spawnCustomer, updateCustomers } from '@/sim/systems/agents';
import { tileIndex, tileX, tileY } from '@/sim/world/layout';
import { expectAgentsOnWalkableTiles, fillShelves, newGame } from './helpers';

/** Moves only the agents one tick: no random arrivals, deliveries or closing. */
function tickAgents(state: GameState): SimEvent[] {
  const events: SimEvent[] = [];
  updateCustomers(state, events);
  state.tick += 1;
  return events;
}

function runAgents(state: GameState, ticks: number): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < ticks && state.customers.length > 0; i++) events.push(...tickAgents(state));
  return events;
}

describe('customerName', () => {
  it('is deterministic and starts with Pak, Bu or Kak', () => {
    expect(customerName(42, 7)).toBe(customerName(42, 7));
    expect(customerName(42, 7)).toMatch(/^(Pak|Bu|Kak) [A-Z][a-z]+$/);
    const names = new Set(Array.from({ length: 50 }, (_, id) => customerName(42, id)));
    expect(names.size).toBeGreaterThan(20);
  });
});

describe('customers as agents', () => {
  it('walk in, browse, queue, pay at the cashier and leave', () => {
    const state = newGame();
    fillShelves(state, 20);
    const customer = spawnCustomer(state, {
      wishlist: [0],
      sensitivity: 1.5,
      patience: 8,
      serviceMinutes: 2,
    });
    expect(state.customers).toHaveLength(1);

    const seen = new Set<string>();
    let events: SimEvent[] = [];
    for (let tick = 0; tick < 120 && state.customers.length > 0; tick++) {
      events = events.concat(tickAgents(state));
      for (const customer of state.customers) seen.add(customer.state);
      expectAgentsOnWalkableTiles(state);
    }
    expect([...seen]).toEqual(['ENTERING', 'BROWSING', 'QUEUING', 'PAYING', 'LEAVING']);
    expect(state.customers).toHaveLength(0);
    // The sale names its customer, so the world can show the income above their head.
    expect(events).toContainEqual({ type: 'SALE', amount: 50_000, customerId: customer.id });
    expect(state.inventory[0]?.shelf).toBe(19);
    expect(state.today.customersBought).toBe(1);
  });

  it('leave empty-handed and confused when the shelf is empty', () => {
    const state = newGame();
    spawnCustomer(state, { wishlist: [1], sensitivity: 1.5, patience: 8, serviceMinutes: 1 });
    let confused = false;
    for (let tick = 0; tick < 120 && state.customers.length > 0; tick++) {
      tickAgents(state);
      confused ||= renderAgents(state).some((agent) => agent.emote === 'confused');
      if (state.customers[0]?.state === 'LEAVING_EMPTY_HANDED') break;
    }
    expect(confused).toBe(true);
    expect(state.customers[0]?.state).toBe('LEAVING_EMPTY_HANDED');
    expect(state.today.stockedOut).toContain('cat-litter-10l');
  });

  it('leave angry and put items back when they queue longer than their patience', () => {
    const state = newGame();
    fillShelves(state, 5);
    state.checkoutFreeAtTick = state.checkoutFreeAtTick.map(() => 1_000_000);
    const customer = spawnCustomer(state, {
      wishlist: [2, 4],
      sensitivity: 1.5,
      patience: 3,
      serviceMinutes: 1,
    });
    const events = runAgents(state, 120);
    expect(events).toContainEqual({
      type: 'CUSTOMER_LEFT_ANGRY',
      customerId: customer.id,
      customerName: customerName(state.seed, customer.id),
    });
    expect(state.inventory[2]?.shelf).toBe(5);
    expect(state.inventory[4]?.shelf).toBe(5);
    expect(state.customers).toHaveLength(0);
  });

  it('serve one customer at a time; the rest wait in the queue slots', () => {
    const state = newGame();
    fillShelves(state, 20);
    for (let i = 0; i < 3; i++) {
      spawnCustomer(state, { wishlist: [0], sensitivity: 1.5, patience: 40, serviceMinutes: 2 });
    }
    let maxPaying = 0;
    for (let tick = 0; tick < 200 && state.customers.length > 0; tick++) {
      tickAgents(state);
      maxPaying = Math.max(
        maxPaying,
        state.customers.filter((customer) => customer.state === 'PAYING').length,
      );
    }
    expect(maxPaying).toBe(1);
    expect(state.today.customersBought).toBe(3);
  });

  it('are all resolved when the shop closes', () => {
    const state = newGame();
    fillShelves(state, 50);
    for (let tick = 0; tick < TICKS_PER_DAY - 3; tick++) step(state, []);
    for (let i = 0; i < 5; i++) {
      spawnCustomer(state, { wishlist: [0, 1], sensitivity: 1.5, patience: 8, serviceMinutes: 1 });
    }
    for (let tick = 0; tick < 3; tick++) step(state, []);
    expect(state.customers).toHaveLength(0);
  });

  it(
    'keep 10,000 customers moving: everyone leaves within 120 game minutes',
    { timeout: 60_000 },
    () => {
      const state = newGame();
      fillShelves(state, config.shelfCapacity);
      const enteredAt = new Map<number, number>();
      let spawned = 0;
      while (spawned < 10_000 || state.customers.length > 0) {
        if (spawned < 10_000 && state.tick % 3 === 0) {
          for (const stock of state.inventory) stock.shelf = config.shelfCapacity;
          const customer = spawnCustomer(state, {
            wishlist: [spawned % 5, (spawned + 2) % 5],
            sensitivity: 1.5 + (spawned % 4) * 0.5,
            patience: 3 + (spawned % 6),
            serviceMinutes: 1 + (spawned % 2),
          });
          enteredAt.set(customer.id, state.tick);
          spawned += 1;
        }
        tickAgents(state);
        for (const customer of state.customers) {
          expect(state.tick - (enteredAt.get(customer.id) ?? state.tick)).toBeLessThanOrEqual(120);
        }
        if (state.tick % 50 === 0) expectAgentsOnWalkableTiles(state);
      }
      expect(spawned).toBe(10_000);
    },
  );
});

describe('walking pace', () => {
  it('never moves a customer more than one step per tick, also when they get a register', () => {
    const state = newGame();
    const { walkTilesPerTick } = config.customers;
    const lastPosition = new Map<number, { x: number; y: number }>();
    for (let tick = 0; tick < 300; tick++) {
      fillShelves(state, config.shelfCapacity);
      if (tick % 3 === 0) {
        spawnCustomer(state, {
          wishlist: [tick % 5],
          sensitivity: 1.5,
          patience: 8,
          serviceMinutes: 2,
        });
      }
      tickAgents(state);
      for (const agent of renderAgents(state)) {
        const last = lastPosition.get(agent.id);
        if (last) {
          const moved = Math.abs(agent.x - last.x) + Math.abs(agent.y - last.y);
          expect(moved).toBeLessThanOrEqual(walkTilesPerTick + 1e-9);
        }
        lastPosition.set(agent.id, { x: agent.x, y: agent.y });
      }
    }
  });
});

describe('customer modes', () => {
  it('switches between agents and aggregate through a command', () => {
    const state = newGame();
    step(state, [{ type: 'SET_CUSTOMER_MODE', mode: 'aggregate' }]);
    expect(state.customerMode).toBe('aggregate');
    for (let tick = 0; tick < 200; tick++) step(state, []);
    expect(state.customers).toHaveLength(0);
    expect(state.today.customersArrived).toBeGreaterThan(0);
  });
});

describe('renderAgents', () => {
  it('always includes the owner at the cashier tile', () => {
    const state = newGame();
    const owner = renderAgents(state).find((agent) => agent.kind === 'owner');
    // The owner faces the queue, towards the viewer.
    expect(owner).toMatchObject({ id: 0, state: 'IDLE', facing: 'down' });
    expect(tileIndex(state.layout, owner?.x ?? -1, owner?.y ?? -1)).toBe(
      state.layout.registers[0]?.cashier,
    );
  });
});

describe('review fixes', () => {
  it('books closing-time sales on the closing day, keeping the ledger in tick order', () => {
    const state = newGame();
    fillShelves(state, 50);
    while (state.tick < TICKS_PER_DAY - 1) step(state, []);
    const customer = spawnCustomer(state, {
      wishlist: [0],
      sensitivity: 1.5,
      patience: 8,
      serviceMinutes: 1,
    });
    customer.basket = [0];
    customer.wishlist = [];
    customer.state = 'QUEUING';
    const events = step(state, []);
    const ticks = state.ledger.map((entry) => entry.tick);
    expect(ticks).toEqual([...ticks].sort((a, b) => a - b));
    const report = events.find((event) => event.type === 'DAY_ENDED');
    expect(report?.type === 'DAY_ENDED' && report.report.revenue).toBeGreaterThan(0);
    expect(
      state.ledger
        .filter((entry) => entry.kind === 'SALE')
        .every((entry) => entry.tick < TICKS_PER_DAY),
    ).toBe(true);
  });

  it('counts the satisfaction of customers sent home empty-handed at closing', () => {
    const state = newGame();
    const customer = spawnCustomer(state, {
      wishlist: [1, 2],
      sensitivity: 1.5,
      patience: 8,
      serviceMinutes: 1,
    });
    customer.wishlist = [2];
    customer.state = 'BROWSING';
    const before = state.today.satisfactionCount;
    closeShop(state, []);
    expect(state.today.satisfactionCount).toBe(before + 1);
    expect(state.customers).toHaveLength(0);
  });

  it('settles every agent at once when the tab is hidden, so the two models never share the cashier', () => {
    const state = newGame();
    fillShelves(state, 20);
    const queued = spawnCustomer(state, {
      wishlist: [0],
      sensitivity: 1.5,
      patience: 8,
      serviceMinutes: 1,
    });
    queued.basket = [0];
    queued.wishlist = [];
    queued.state = 'QUEUING';
    spawnCustomer(state, { wishlist: [1, 2], sensitivity: 1.5, patience: 8, serviceMinutes: 1 });

    const events = step(state, [{ type: 'SET_CUSTOMER_MODE', mode: 'aggregate' }]);
    expect(state.customers).toHaveLength(0);
    expect(events.some((event) => event.type === 'SALE')).toBe(true);
    expect(state.today.customersBought).toBeGreaterThanOrEqual(1);
  });

  it('keeps walking forward when patience runs out between two queue slots', () => {
    const state = newGame();
    fillShelves(state, 20);
    const { queue } = state.layout;
    const customer = spawnCustomer(state, {
      wishlist: [0],
      sensitivity: 1.5,
      patience: 3,
      serviceMinutes: 1,
    });
    customer.basket = [0];
    customer.wishlist = [];
    customer.state = 'QUEUING';
    customer.path = [queue[2] ?? -1, queue[1] ?? -1, queue[0] ?? -1];
    customer.step = 0;
    customer.progress = 0;
    state.tick = 200;
    customer.waitingSinceTick = 100;
    state.checkoutFreeAtTick = state.checkoutFreeAtTick.map(() => 1_000_000);

    tickAgents(state);
    expect(state.customers[0]?.state).toBe('LEAVING_ANGRY');
    const agent = renderAgents(state).find((item) => item.id === customer.id);
    const from = { x: tileX(state.layout, queue[2] ?? -1), y: tileY(state.layout, queue[2] ?? -1) };
    const to = { x: tileX(state.layout, queue[1] ?? -1), y: tileY(state.layout, queue[1] ?? -1) };
    expect(agent?.x).toBeCloseTo((from.x + to.x) / 2);
    expect(agent?.y).toBeCloseTo((from.y + to.y) / 2);
  });
});
