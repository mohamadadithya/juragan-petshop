import type { RejectionReason } from '../commands';
import { GROOMING_ROOM, SHOP_MAP, type MapDefinition, type MapPatch } from '../content/maps';
import { products } from '../content/products';
import { stages, type StageDefinition, type StageId } from '../content/stages';
import { itemAt } from '../core/array';
import { record } from '../core/ledger';
import { isClosed } from '../core/time';
import type { GameState, Layout, SimEvent } from '../core/types';
import { isFullyConnected, isWalkable, moveShelf, parseLayout, patchLayout } from '../world/layout';
import { addCandidates, employeesOf } from './people';
import { currentTile, standingAt } from './walking';

// Progression (PLAN section 6): stages open in order once their requirements are met and the
// renovation is paid; renovations and layout edits happen only while the shop is closed.

/** The map the shop stage renovates to: before it the player cannot move shelves yet. */
const STAGE_MAPS: Partial<Record<StageId, MapDefinition>> = { shop: SHOP_MAP };
/** Later stages add rooms on top of the current layout, keeping the player's shelves. */
const STAGE_PATCHES: Partial<Record<StageId, MapPatch>> = { grooming: GROOMING_ROOM };
/** From this stage on the player may move shelves. */
const LAYOUT_EDIT_STAGE: StageId = 'shop';

const stageIndex = (id: StageId) => stages.findIndex((stage) => stage.id === id);

export const isStageOpen = (state: GameState, id: StageId) => state.stage >= stageIndex(id);

export const isProductUnlocked = (state: GameState, productIndex: number) =>
  stageIndex(itemAt(products, productIndex).stage) <= state.stage;

export const canEditLayout = (state: GameState) => state.stage >= stageIndex(LAYOUT_EDIT_STAGE);

export const nextStage = (state: GameState): StageDefinition | undefined => stages[state.stage + 1];

export function requirementsMet(state: GameState, stage: StageDefinition): boolean {
  return (
    state.cumulativeRevenue >= stage.requires.cumulativeRevenue &&
    state.reputation >= stage.requires.reputation
  );
}

/** End of day: tells the player once that the next stage can be opened. */
export function announceNextStage(state: GameState, events: SimEvent[]): void {
  const next = nextStage(state);
  if (!next || state.announcedStage > state.stage || !requirementsMet(state, next)) return;
  state.announcedStage = state.stage + 1;
  events.push({ type: 'STAGE_AVAILABLE', stage: next.id as StageId });
}

/** Switches to a new layout at night: registers reset, staff off the tiles that are gone. */
function useLayout(state: GameState, layout: Layout): void {
  state.layout = layout;
  state.checkoutFreeAtTick = layout.registers.map(() => state.tick);
  state.tableFreeAtTick = layout.groomingTables.map(() => state.tick);
  const spot = layout.breakSpots[0] ?? layout.door;
  for (const employee of employeesOf(state)) {
    if (isWalkable(layout, currentTile(employee))) continue;
    Object.assign(employee, standingAt(spot, employee.facing));
  }
}

function renovatedLayout(state: GameState, id: StageId): Layout | null {
  const map = STAGE_MAPS[id];
  if (map) return parseLayout(map, state.layout.version + 1);
  const patch = STAGE_PATCHES[id];
  return patch ? patchLayout(state.layout, patch) : null;
}

export function buyUpgrade(state: GameState, events: SimEvent[]): RejectionReason | null {
  const next = nextStage(state);
  if (!next) return 'MAX_STAGE';
  if (!requirementsMet(state, next)) return 'REQUIREMENTS_NOT_MET';
  if (state.money < next.renovationCost) return 'INSUFFICIENT_FUNDS';
  if (!isClosed(state.tick)) return 'SHOP_OPEN';
  const id = next.id as StageId;
  const layout = renovatedLayout(state, id);
  // A shelf the player moved must not cut the new room off.
  if (layout && !isFullyConnected(layout)) return 'PATH_BLOCKED';

  record(state, { tick: state.tick, kind: 'RENOVATION', amount: -next.renovationCost });
  state.stage += 1;
  if (layout) useLayout(state, layout);
  // A new staff role opens with the stage: its candidates join the hiring list at once.
  if (id === 'grooming') addCandidates(state, 'groomer');
  events.push({ type: 'STAGE_UNLOCKED', stage: id });
  return null;
}

export function placeFurniture(
  state: GameState,
  productId: string,
  tile: number,
): RejectionReason | null {
  if (!canEditLayout(state)) return 'LAYOUT_LOCKED';
  if (!isClosed(state.tick)) return 'SHOP_OPEN';
  if (!state.layout.shelves.some((shelf) => shelf.productId === productId)) {
    return 'UNKNOWN_PRODUCT';
  }
  const moved = moveShelf(state.layout, productId, tile);
  if (typeof moved === 'string') return moved;
  useLayout(state, moved);
  return null;
}
