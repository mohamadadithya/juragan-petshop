import { describe, expect, it } from 'vitest';
import { step, type GameState, type SimEvent } from '@/sim';
import { config } from '@/sim/config';
import { TICKS_PER_DAY } from '@/sim/core/time';
import { customerName } from '@/sim/content/names';
import { renderAgents, spawnCustomer, updateCustomers } from '@/sim/systems/agents';
import { tileIndex } from '@/sim/world/layout';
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
    spawnCustomer(state, { wishlist: [0], sensitivity: 1.5, patience: 8, serviceMinutes: 2 });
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
    expect(events).toContainEqual({ type: 'SALE', amount: 50_000 });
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
    state.cashierFreeAtTick = 1_000_000;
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
    expect(owner).toMatchObject({ id: 0, state: 'IDLE' });
    expect(tileIndex(state.layout, owner?.x ?? -1, owner?.y ?? -1)).toBe(state.layout.cashier);
  });
});
