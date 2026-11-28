import { expect } from 'vitest';
import { createGame, renderAgents, type GameState } from '@/sim';
import { isWalkable, tileIndex } from '@/sim/world/layout';

export function newGame(seed = 1): GameState {
  return createGame({ seed, ownerName: 'Budi Santoso', shopName: 'Toko Budi' });
}

export function fillShelves(state: GameState, quantity: number): void {
  for (const stock of state.inventory) stock.shelf = quantity;
}

/** PLAN section 10, invariant 4: every agent stands on, or walks between, walkable tiles. */
export function expectAgentsOnWalkableTiles(state: GameState) {
  for (const agent of renderAgents(state)) {
    // The owner stands behind the counter; a pet being groomed lies on its table.
    if (agent.kind === 'owner' || agent.kind === 'cat' || agent.kind === 'dog') continue;
    const corners = [
      [Math.floor(agent.x), Math.floor(agent.y)],
      [Math.ceil(agent.x), Math.ceil(agent.y)],
    ] as const;
    for (const [x, y] of corners) {
      expect(isWalkable(state.layout, tileIndex(state.layout, x, y))).toBe(true);
    }
  }
}
