import { createGame, type GameState } from '@/sim';

export function newGame(seed = 1): GameState {
  return createGame({ seed, ownerName: 'Budi Santoso', shopName: 'Toko Budi' });
}

export function fillShelves(state: GameState, quantity: number): void {
  for (const stock of state.inventory) stock.shelf = quantity;
}
