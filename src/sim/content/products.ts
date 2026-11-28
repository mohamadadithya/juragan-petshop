import type { StageId } from './stages';

export interface ProductDefinition {
  id: string;
  costPrice: number;
  referencePrice: number;
  demandWeight: number;
  packSize: number;
  /** Stage that puts this product on sale; locked (not sold, not wished) before it. */
  stage: StageId;
}

// Products (PLAN section 6). Prices in integer Rupiah. Display names live in i18n.
export const products = [
  {
    id: 'cat-dry-food-1kg',
    costPrice: 38_000,
    referencePrice: 50_000,
    demandWeight: 30,
    packSize: 10,
    stage: 'kiosk',
  },
  {
    id: 'cat-litter-10l',
    costPrice: 45_000,
    referencePrice: 60_000,
    demandWeight: 25,
    packSize: 10,
    stage: 'kiosk',
  },
  {
    id: 'pet-snack',
    costPrice: 12_000,
    referencePrice: 18_000,
    demandWeight: 20,
    packSize: 20,
    stage: 'kiosk',
  },
  {
    id: 'dog-dry-food-1kg',
    costPrice: 35_000,
    referencePrice: 48_000,
    demandWeight: 15,
    packSize: 10,
    stage: 'kiosk',
  },
  {
    id: 'pet-toy',
    costPrice: 15_000,
    referencePrice: 25_000,
    demandWeight: 10,
    packSize: 10,
    stage: 'kiosk',
  },
  // Phase 5, opened with the shop stage.
  {
    id: 'wet-cat-food',
    costPrice: 5_000,
    referencePrice: 8_000,
    demandWeight: 20,
    packSize: 24,
    stage: 'shop',
  },
  {
    id: 'pet-shampoo',
    costPrice: 22_000,
    referencePrice: 35_000,
    demandWeight: 10,
    packSize: 10,
    stage: 'shop',
  },
  {
    id: 'pet-vitamins',
    costPrice: 30_000,
    referencePrice: 45_000,
    demandWeight: 8,
    packSize: 10,
    stage: 'shop',
  },
  {
    id: 'collar-leash',
    costPrice: 25_000,
    referencePrice: 40_000,
    demandWeight: 8,
    packSize: 10,
    stage: 'shop',
  },
] as const satisfies readonly ProductDefinition[];

export type ProductId = (typeof products)[number]['id'];
