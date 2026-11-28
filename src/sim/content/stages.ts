// Progression stages (PLAN section 6). Opened in order: once the requirements are met, the
// player pays the renovation to open the next stage. Later Phase 5 PRs add the other stages.

export interface StageDefinition {
  id: string;
  requires: { cumulativeRevenue: number; reputation: number };
  /** Integer Rupiah, paid through the ledger. */
  renovationCost: number;
}

export const stages = [
  { id: 'kiosk', requires: { cumulativeRevenue: 0, reputation: 0 }, renovationCost: 0 },
  {
    id: 'shop',
    // Lowered from Rp 50 jt / 50 in Phase 5 so the fair bot opens the shop on day 8-14.
    requires: { cumulativeRevenue: 40_000_000, reputation: 45 },
    renovationCost: 5_000_000,
  },
  {
    id: 'grooming',
    requires: { cumulativeRevenue: 150_000_000, reputation: 0 },
    renovationCost: 10_000_000,
  },
] as const satisfies readonly StageDefinition[];

export type StageId = (typeof stages)[number]['id'];
