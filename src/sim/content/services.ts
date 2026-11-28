// Grooming services (PLAN section 6, Phase 5). Prices in integer Rupiah; names live in i18n.

export interface ServiceDefinition {
  id: string;
  referencePrice: number;
  /** Groomer time at the table. */
  minutes: number;
  /** How often grooming customers ask for it. */
  demandWeight: number;
}

export const services = [
  { id: 'bath', referencePrice: 60_000, minutes: 30, demandWeight: 60 },
  { id: 'haircut', referencePrice: 90_000, minutes: 45, demandWeight: 40 },
] as const satisfies readonly ServiceDefinition[];

export type ServiceId = (typeof services)[number]['id'];
