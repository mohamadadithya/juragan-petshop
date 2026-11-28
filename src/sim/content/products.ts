export interface ProductDefinition {
  id: string;
  costPrice: number;
  referencePrice: number;
  demandWeight: number;
  packSize: number;
}

// MVP products (PLAN section 6). Prices in integer Rupiah. Display names live in i18n.
export const products = [
  {
    id: 'cat-dry-food-1kg',
    costPrice: 38_000,
    referencePrice: 50_000,
    demandWeight: 30,
    packSize: 10,
  },
  {
    id: 'cat-litter-10l',
    costPrice: 45_000,
    referencePrice: 60_000,
    demandWeight: 25,
    packSize: 10,
  },
  { id: 'pet-snack', costPrice: 12_000, referencePrice: 18_000, demandWeight: 20, packSize: 20 },
  {
    id: 'dog-dry-food-1kg',
    costPrice: 35_000,
    referencePrice: 48_000,
    demandWeight: 15,
    packSize: 10,
  },
  { id: 'pet-toy', costPrice: 15_000, referencePrice: 25_000, demandWeight: 10, packSize: 10 },
] as const satisfies readonly ProductDefinition[];

export type ProductId = (typeof products)[number]['id'];
