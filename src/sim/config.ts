// Tuning numbers (PLAN section 6). Change only together with `pnpm balance`.
export const config = {
  startingCapital: 10_000_000,
  dailyRent: 150_000,
  dailyOperatingCost: 25_000,
  bankruptAfterNegativeDays: 3,

  openHour: 8,
  closeHour: 20,

  shelfCapacity: 20,
  supplierLeadDays: 1,
  maxPriceMultiplier: 10,

  startingReputation: 40,
  reputationBaseline: 0.6,
  reputationGainPerDay: 10,

  customers: {
    baseRatePerHour: 6,
    // One factor per open hour, 08:00 to 19:00; peaks at 11-13 and 17-19.
    hourCurve: [0.5, 0.7, 0.9, 1.4, 1.6, 1.4, 0.9, 0.8, 1.0, 1.4, 1.5, 1.2],
    weekendFactor: 1.3,
    wishlistSize: { min: 1, max: 3 },
    priceSensitivity: { min: 1.5, max: 3 },
    patienceMinutes: { min: 3, max: 8 },
    serviceMinutes: { min: 1, max: 2 },
    minBuyChance: 0.05,
  },

  // Per wished item; a customer who leaves angry scores 0.
  satisfaction: { bought: 1, tooExpensive: 0.5, emptyShelf: 0 },
} as const;
