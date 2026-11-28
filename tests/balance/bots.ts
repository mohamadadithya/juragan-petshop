import type { Command, GameState } from '@/sim';
import { config } from '@/sim/config';
import { products } from '@/sim/content/products';
import { itemAt } from '@/sim/core/array';
import { onHand, packsThatFit } from '@/sim/systems/inventory';

/** Called at the start of every open hour; returns the commands to send. */
export type Bot = (state: GameState) => Command[];

const RESTOCK_BELOW_SHARE = 0.3;

function setPrices(priceMultiplier: number): Bot {
  return (state) =>
    products.flatMap((product, index): Command[] => {
      const price = Math.round(product.referencePrice * priceMultiplier);
      if (itemAt(state.inventory, index).price === price) return [];
      return [{ type: 'SET_PRICE', productId: product.id, price }];
    });
}

/** Orders back up to one shelf's worth: bots keep no warehouse stock and hire nobody, so the
 *  owner's morning fill does all their restocking, as before the warehouse existed. */
function restock(state: GameState): Command[] {
  return products.flatMap((product): Command[] => {
    const units = onHand(state, product.id);
    if (units >= config.shelfCapacity * RESTOCK_BELOW_SHARE) return [];
    const shelfPacks = Math.floor((config.shelfCapacity - units) / product.packSize);
    const packs = Math.min(packsThatFit(state, product), shelfPacks);
    return packs > 0 ? [{ type: 'BUY_STOCK', productId: product.id, packs }] : [];
  });
}

function restockingAt(priceMultiplier: number): Bot {
  const pricing = setPrices(priceMultiplier);
  return (state) => [...pricing(state), ...restock(state)];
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
