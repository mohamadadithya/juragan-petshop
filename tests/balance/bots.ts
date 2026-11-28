import type { Command, GameState, StaffRole } from '@/sim';
import { config } from '@/sim/config';
import { products } from '@/sim/content/products';
import { itemAt } from '@/sim/core/array';
import { isClosed } from '@/sim/core/time';
import { onHand, packsThatFit } from '@/sim/systems/inventory';
import { employeesOf } from '@/sim/systems/people';
import {
  isStageOpen,
  isProductUnlocked,
  nextStage,
  requirementsMet,
} from '@/sim/systems/progression';

/** Called at the start of every open hour; returns the commands to send. */
export type Bot = (state: GameState) => Command[];

const RESTOCK_BELOW_SHARE = 0.3;
/** Cash the fair bot keeps after paying a renovation: about a week of rent and stock. */
const RENOVATION_RESERVE = 2_000_000;

/** Products on sale, with their index into `products` and the inventory. */
const onSale = (state: GameState) =>
  products.flatMap((product, index) => (isProductUnlocked(state, index) ? [product] : []));

function setPrices(priceMultiplier: number): Bot {
  return (state) =>
    onSale(state).flatMap((product): Command[] => {
      const price = Math.round(product.referencePrice * priceMultiplier);
      const index = products.indexOf(product);
      if (itemAt(state.inventory, index).price === price) return [];
      return [{ type: 'SET_PRICE', productId: product.id, price }];
    });
}

/** Orders back up to one shelf's worth: bots keep no warehouse stock, so the owner's morning
 *  fill does their restocking; a hired cashier (after the shop opens) only serves. */
function restock(state: GameState): Command[] {
  return onSale(state).flatMap((product): Command[] => {
    const units = onHand(state, product.id);
    if (units >= config.shelfCapacity * RESTOCK_BELOW_SHARE) return [];
    const shelfPacks = Math.floor((config.shelfCapacity - units) / product.packSize);
    const packs = Math.min(packsThatFit(state, product), shelfPacks);
    return packs > 0 ? [{ type: 'BUY_STOCK', productId: product.id, packs }] : [];
  });
}

/** Opens the next stage once it is ready and the renovation leaves a cash reserve. */
function renovate(state: GameState): Command[] {
  const next = nextStage(state);
  if (!next || !isClosed(state.tick) || !requirementsMet(state, next)) return [];
  return state.money >= next.renovationCost + RENOVATION_RESERVE ? [{ type: 'BUY_UPGRADE' }] : [];
}

/** Hires the cheapest candidate of `role` while nobody has that role yet. */
function hireFirst(state: GameState, role: StaffRole): Command[] {
  if (employeesOf(state).some((employee) => employee.role === role)) return [];
  const [cheapest] = state.candidates
    .filter((candidate) => candidate.role === role)
    .sort((a, b) => a.dailyWage - b.dailyWage);
  return cheapest ? [{ type: 'HIRE_STAFF', candidateId: cheapest.id }] : [];
}

/** PLAN section 10: a cashier for the second register once the shop is open, and a groomer once
 *  grooming is open. */
function hireStaff(state: GameState): Command[] {
  return [
    ...(isStageOpen(state, 'shop') ? hireFirst(state, 'cashier') : []),
    ...(isStageOpen(state, 'grooming') ? hireFirst(state, 'groomer') : []),
  ];
}

function restockingAt(priceMultiplier: number): Bot {
  const pricing = setPrices(priceMultiplier);
  return (state) => [...renovate(state), ...hireStaff(state), ...pricing(state), ...restock(state)];
}

// PLAN section 10 names: Pasif, Wajar, Serakah, Murah.
export const bots = {
  passive: setPrices(1),
  fair: restockingAt(1),
  greedy: restockingAt(2),
  cheap: restockingAt(0.8),
} satisfies Record<string, Bot>;

export type BotName = keyof typeof bots;

export function isBotName(name: string): name is BotName {
  return Object.hasOwn(bots, name);
}
