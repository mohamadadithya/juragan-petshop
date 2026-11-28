import { describe, expect, it } from 'vitest';
import { applyCommands, createGame, createUiSnapshot, step, type GameState } from '@/sim';
import { config } from '@/sim/config';
import { intInRange } from '@/sim/core/rng';
import { TICKS_PER_DAY } from '@/sim/core/time';
import type { Employee, StaffRole } from '@/sim/core/types';
import { spawnCustomer } from '@/sim/systems/agents';
import { employeesOf } from '@/sim/systems/people';
import { standingAt } from '@/sim/systems/walking';
import { newGame } from './helpers';

function hire(state: GameState, role: StaffRole): Employee {
  const candidate = state.candidates.find((item) => item.role === role);
  if (!candidate) throw new Error(`No ${role} candidate`);
  expect(applyCommands(state, [{ type: 'HIRE_STAFF', candidateId: candidate.id }])).toEqual([]);
  const employee = employeesOf(state).find((item) => item.id === candidate.id);
  if (!employee) throw new Error('Hired employee missing');
  return employee;
}

const rejectionOf = (state: GameState, command: Parameters<typeof applyCommands>[1][number]) =>
  applyCommands(state, [command])[0];

/** Runs to the given minute of day 1 (the first step opens the shop). */
function runUntil(state: GameState, tick: number): void {
  while (state.tick < tick) step(state, []);
}

describe('hiring list', () => {
  it('starts with 3 named candidates per role, the same for the same seed', () => {
    const state = newGame(5);
    expect(state.candidates.map((candidate) => candidate.role)).toEqual([
      'cashier',
      'cashier',
      'cashier',
      'stocker',
      'stocker',
      'stocker',
    ]);
    expect(newGame(5).candidates).toEqual(state.candidates);
    expect(newGame(6).candidates.map((candidate) => candidate.name)).not.toEqual(
      state.candidates.map((candidate) => candidate.name),
    );
  });

  it('asks a wage that grows with walking speed, in whole thousands', () => {
    const { staff } = config;
    for (let seed = 1; seed <= 20; seed++) {
      for (const candidate of newGame(seed).candidates) {
        const base = staff.dailyWage[candidate.role];
        expect(candidate.walkTilesPerTick).toBeGreaterThanOrEqual(staff.walkTilesPerTick.min);
        expect(candidate.walkTilesPerTick).toBeLessThanOrEqual(staff.walkTilesPerTick.max);
        expect(candidate.dailyWage % staff.wageRounding).toBe(0);
        expect(candidate.dailyWage).toBeGreaterThanOrEqual(base);
        expect(candidate.dailyWage).toBeLessThanOrEqual(base * (1 + staff.maxSpeedPremium));
      }
    }
  });

  it('is drawn again every night', () => {
    const state = newGame();
    const first = state.candidates.map((candidate) => candidate.id);
    runUntil(state, TICKS_PER_DAY);
    expect(state.candidates).toHaveLength(first.length);
    expect(state.candidates.some((candidate) => first.includes(candidate.id))).toBe(false);
  });
});

describe('HIRE_STAFF and FIRE_STAFF', () => {
  it('turns a candidate into an idle employee with full energy', () => {
    const state = newGame();
    const candidate = state.candidates[3];
    const employee = hire(state, 'stocker');
    expect(employee).toMatchObject({
      ...candidate,
      hiredOnDay: 1,
      state: 'IDLE',
      energy: config.staff.energy.full,
      jobId: null,
      carrying: 0,
    });
    expect(employee.agentId).toBeLessThan(0);
    expect(state.candidates).not.toContainEqual(candidate);
  });

  it('rejects unknown candidates and more than 10 employees', () => {
    const state = newGame();
    expect(rejectionOf(state, { type: 'HIRE_STAFF', candidateId: 'person-999' })).toMatchObject({
      reason: 'UNKNOWN_CANDIDATE',
    });
    for (let day = 0; employeesOf(state).length < config.staff.maxStaff; day++) {
      const stockers = () => state.candidates.filter((candidate) => candidate.role === 'stocker');
      while (stockers().length > 0 && employeesOf(state).length < config.staff.maxStaff) {
        hire(state, 'stocker');
      }
      runUntil(state, (day + 1) * TICKS_PER_DAY);
    }
    const next = state.candidates.find((candidate) => candidate.role === 'stocker');
    expect(rejectionOf(state, { type: 'HIRE_STAFF', candidateId: next?.id ?? '' })).toMatchObject({
      reason: 'STAFF_FULL',
    });
  });

  it('hires one cashier per register desk; the owner has the first one', () => {
    const state = newGame();
    const desks = state.layout.registers.length - 1;
    for (let i = 0; i < desks; i++) hire(state, 'cashier');
    const cashier = state.candidates.find((candidate) => candidate.role === 'cashier');
    expect(
      rejectionOf(state, { type: 'HIRE_STAFF', candidateId: cashier?.id ?? '' }),
    ).toMatchObject({ reason: 'NO_FREE_REGISTER' });
    const cashierRejection = () =>
      createUiSnapshot(state).candidates.find((candidate) => candidate.role === 'cashier')
        ?.hireRejection;
    expect(cashierRejection()).toBe('NO_FREE_REGISTER');
    // A stocker can still be hired, and firing a cashier frees the desk again.
    hire(state, 'stocker');
    const [employed] = employeesOf(state).filter((employee) => employee.role === 'cashier');
    applyCommands(state, [{ type: 'FIRE_STAFF', personId: employed?.id ?? '' }]);
    expect(cashierRejection()).toBeNull();
    hire(state, 'cashier');
  });

  it('cannot fire the owner or someone unknown', () => {
    const state = newGame();
    expect(rejectionOf(state, { type: 'FIRE_STAFF', personId: 'person-1' })).toMatchObject({
      reason: 'CANNOT_FIRE_OWNER',
    });
    expect(rejectionOf(state, { type: 'FIRE_STAFF', personId: 'person-99' })).toMatchObject({
      reason: 'UNKNOWN_PERSON',
    });
  });

  it("pays the day's wage, named, when firing while the shop is open", () => {
    const state = newGame();
    const employee = hire(state, 'cashier');
    runUntil(state, 100);
    const money = state.money;
    applyCommands(state, [{ type: 'FIRE_STAFF', personId: employee.id }]);
    expect(employeesOf(state)).toEqual([]);
    expect(state.money).toBe(money - employee.dailyWage);
    expect(state.ledger.at(-1)).toEqual({
      tick: 100,
      kind: 'WAGE',
      amount: -employee.dailyWage,
      personName: employee.name,
    });
  });

  it('pays nothing when firing at night', () => {
    const state = newGame();
    const employee = hire(state, 'cashier');
    runUntil(state, TICKS_PER_DAY);
    const money = state.money;
    applyCommands(state, [{ type: 'FIRE_STAFF', personId: employee.id }]);
    expect(state.money).toBe(money);
  });

  it('puts units a fired stocker carried back into the warehouse', () => {
    const state = newGame();
    const stocker = hire(state, 'stocker');
    runUntil(state, 1);
    const [food] = state.inventory;
    if (!food) throw new Error('missing stock');
    food.shelf = 5;
    food.warehouse = 40;
    while (stocker.carrying === 0) step(state, []);
    const { carrying } = stocker;
    const warehouse = food.warehouse;
    applyCommands(state, [{ type: 'FIRE_STAFF', personId: stocker.id }]);
    expect(food.warehouse).toBe(warehouse + carrying);
    expect(state.jobs.every((job) => job.assignee === null)).toBe(true);
  });
});

describe('RENAME_PERSON', () => {
  it('renames anyone in the company, trimmed', () => {
    const state = newGame();
    const employee = hire(state, 'cashier');
    expect(
      applyCommands(state, [{ type: 'RENAME_PERSON', personId: employee.id, name: '  Rina  ' }]),
    ).toEqual([]);
    expect(employee.name).toBe('Rina');
    applyCommands(state, [{ type: 'RENAME_PERSON', personId: 'person-1', name: 'Pak Budi' }]);
    expect(createUiSnapshot(state).ownerName).toBe('Pak Budi');
  });

  it.each([
    { name: 'R', reason: 'INVALID_NAME' },
    { name: 'x'.repeat(25), reason: 'INVALID_NAME' },
    { name: ' budi santoso ', reason: 'NAME_TAKEN' },
  ])('rejects "$name" ($reason)', ({ name, reason }) => {
    const state = newGame();
    const employee = hire(state, 'cashier');
    expect(
      rejectionOf(state, { type: 'RENAME_PERSON', personId: employee.id, name }),
    ).toMatchObject({ reason });
  });

  it('rejects a name someone on the hiring list has, so hiring them later stays unique', () => {
    const state = newGame();
    const employee = hire(state, 'cashier');
    const name = state.candidates[0]?.name ?? '';
    expect(
      rejectionOf(state, { type: 'RENAME_PERSON', personId: employee.id, name }),
    ).toMatchObject({ reason: 'NAME_TAKEN' });
  });

  it('keeps a person their own name in another case', () => {
    const state = newGame();
    applyCommands(state, [{ type: 'RENAME_PERSON', personId: 'person-1', name: 'BUDI SANTOSO' }]);
    expect(state.people[0]?.name).toBe('BUDI SANTOSO');
  });
});

describe('wages', () => {
  it('pays every employee at the end of the day, named in the ledger and the report', () => {
    const state = newGame();
    const cashier = hire(state, 'cashier');
    const stocker = hire(state, 'stocker');
    const events = [];
    while (state.tick < TICKS_PER_DAY) events.push(...step(state, []));
    const report = events.find((event) => event.type === 'DAY_ENDED');
    if (report?.type !== 'DAY_ENDED') throw new Error('no report');
    const wages = cashier.dailyWage + stocker.dailyWage;
    expect(report.report.wages).toEqual([
      { personId: cashier.id, name: cashier.name, amount: cashier.dailyWage },
      { personId: stocker.id, name: stocker.name, amount: stocker.dailyWage },
    ]);
    expect(report.report.netProfit).toBe(
      report.report.revenue - report.report.costOfGoodsSold - report.report.operatingCosts - wages,
    );
    const wageEntries = state.ledger.filter((entry) => entry.kind === 'WAGE');
    expect(wageEntries.map((entry) => entry.personName)).toEqual([cashier.name, stocker.name]);
    expect(wageEntries.every((entry) => entry.tick === TICKS_PER_DAY - 1)).toBe(true);
  });
});

describe('restocking', () => {
  // PLAN Phase 4 DoD: a shelf below 30% is full again within 15 game minutes when the
  // warehouse has stock and a stocker is available, even the slowest one.
  it.each([0, 1, 2, 3, 4])('refills shelf %i within 15 minutes', (productIndex) => {
    const state = newGame();
    const stocker = hire(state, 'stocker');
    stocker.walkTilesPerTick = config.staff.walkTilesPerTick.min;
    Object.assign(stocker, standingAt(state.layout.warehouse, 'down'));
    runUntil(state, 1);
    const stock = state.inventory[productIndex];
    if (!stock) throw new Error('missing stock');
    stock.shelf = Math.ceil(config.shelfCapacity * config.staff.restockBelowShare) - 1;
    stock.warehouse = config.warehouseCapacity;
    const startedAt = state.tick;
    while (stock.shelf < config.shelfCapacity && state.tick - startedAt <= 15) step(state, []);
    // Customers may have bought from it meanwhile; it was topped up to the brim at least once.
    expect(state.tick - startedAt).toBeLessThanOrEqual(15);
    expect(stock.warehouse).toBeLessThan(config.warehouseCapacity);
  });

  it('works the oldest restock job first and leaves shelves without warehouse stock alone', () => {
    const state = newGame();
    hire(state, 'stocker');
    runUntil(state, 1);
    const [food, litter, snack] = state.inventory;
    if (!food || !litter || !snack) throw new Error('missing stock');
    for (const stock of state.inventory) stock.shelf = config.shelfCapacity;
    snack.shelf = 0;
    litter.shelf = 2;
    litter.warehouse = 30;
    step(state, []);
    food.shelf = 2;
    food.warehouse = 30;
    step(state, []);
    expect(state.jobs.map((job) => [job.target, job.assignee !== null])).toEqual([
      [1, true],
      [0, false],
    ]);
  });
});

describe('energy and breaks', () => {
  it('takes a break below 20 energy and comes back at 80', () => {
    const state = newGame();
    const stocker = hire(state, 'stocker');
    runUntil(state, 1);
    stocker.energy = config.staff.energy.breakBelow - 1;
    step(state, []);
    expect(stocker.state).toBe('BREAK');
    let ticks = 0;
    while (stocker.state === 'BREAK' && ticks++ < 200) step(state, []);
    expect(stocker.state).toBe('IDLE');
    expect(stocker.energy).toBeGreaterThanOrEqual(config.staff.energy.backAt);
  });

  it('starts every day with full energy and no jobs', () => {
    const state = newGame();
    const stocker = hire(state, 'stocker');
    runUntil(state, 10);
    stocker.energy = 30;
    runUntil(state, TICKS_PER_DAY);
    expect(stocker.energy).toBe(config.staff.energy.full);
    expect(state.jobs).toEqual([]);
  });
});

describe('cashiers', () => {
  /** Mean number of customers waiting in line per tick on a busy morning, agents mode, with
   *  service times from config like real customers. */
  function meanLine(withCashier: boolean): number {
    const state = createGame({ seed: 11, ownerName: 'Budi', shopName: 'Toko' });
    if (withCashier) hire(state, 'cashier');
    let waitingSum = 0;
    let ticks = 0;
    while (state.tick < 360) {
      for (const stock of state.inventory) stock.shelf = config.shelfCapacity;
      if (state.tick % 3 === 0) {
        spawnCustomer(state, {
          wishlist: [state.tick % 5],
          sensitivity: 1.5,
          patience: 8,
          serviceMinutes: intInRange(state.rng.customers, config.customers.serviceMinutes),
        });
      }
      step(state, []);
      if (state.tick < 60) continue;
      waitingSum += state.customers.filter(
        (customer) => customer.state === 'QUEUING' && customer.register < 0,
      ).length;
      ticks += 1;
    }
    return waitingSum / ticks;
  }

  // PLAN Phase 4 DoD: hiring a second cashier shortens the mean line by at least 40%.
  it('a hired cashier opens the second register and the line gets 40% shorter', () => {
    const alone = meanLine(false);
    const withCashier = meanLine(true);
    console.log(
      `mean line: owner alone ${alone.toFixed(2)}, with a cashier ${withCashier.toFixed(2)}`,
    );
    expect(alone).toBeGreaterThan(1);
    expect(withCashier).toBeLessThanOrEqual(alone * 0.6);
  });

  it('only one customer pays at a time while the owner serves alone', () => {
    const state = newGame();
    for (let tick = 0; tick < 200; tick++) {
      for (const stock of state.inventory) stock.shelf = config.shelfCapacity;
      if (tick % 2 === 0) {
        spawnCustomer(state, { wishlist: [0], sensitivity: 1.5, patience: 40, serviceMinutes: 2 });
      }
      step(state, []);
      const paying = state.customers.filter((customer) => customer.state === 'PAYING');
      expect(paying.every((customer) => customer.register === 0)).toBe(true);
      expect(paying.length).toBeLessThanOrEqual(1);
    }
  });

  it('the cashier serves at register 2 while there is a line', () => {
    const state = newGame();
    const cashier = hire(state, 'cashier');
    let servedAtSecond = false;
    for (let tick = 0; tick < 200; tick++) {
      for (const stock of state.inventory) stock.shelf = config.shelfCapacity;
      if (tick % 2 === 0) {
        spawnCustomer(state, { wishlist: [0], sensitivity: 1.5, patience: 40, serviceMinutes: 2 });
      }
      step(state, []);
      servedAtSecond ||= state.customers.some(
        (customer) => customer.state === 'PAYING' && customer.register === 1,
      );
    }
    expect(servedAtSecond).toBe(true);
    expect(cashier.energy).toBeLessThan(config.staff.energy.full);
  });
});
